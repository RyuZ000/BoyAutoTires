// Cloudflare Worker: serves the static site (wrangler.jsonc "assets"), translates admin
// text Thai -> English (POST /api/translate, Workers AI, logged-in staff only), serves
// Supabase photos and videos through Cloudflare's cache (/img/...), gives each blog article
// (/blog?a=<id>) and product (/tires?p=<id>, ...) its own canonical URL, title and
// description, lists them all in /sitemap.xml, and once a day pings Supabase so the
// free project sees activity and never gets auto-paused.
const SUPABASE_URL = "https://bseywzhzmeiqwpdpdfei.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_bqtnkrjt0Do78-7k06NY5Q_NPiaJ8Em";

import { DurableObject } from 'cloudflare:workers';

// Pages worker.js changes nothing on except the security header (withNonce). Same list as
// run_worker_first in wrangler.jsonc: a new page must be added in both places.
const PLAIN_PAGES = ['/', '/admin', '/quote', '/about', '/contact', '/privacy', '/service-tires', '/service-wheels', '/service-brakes', '/service-alignment', '/service-suspension'];

async function route(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === '/api/translate') return translate(request, env);
  if (url.pathname === '/api/online') return online(request, env, url);
  if (url.pathname.startsWith('/img/') && SMALL_RE.test(url.pathname)) return smallImage(request, env, url, ctx);
  if (url.pathname.startsWith('/img/')) return cachedImage(request, url, ctx);
  if (url.pathname === '/blog') return url.searchParams.get('a') ? blogArticle(request, env, url) : blogList(request, env, url);
  if (CATEGORY_BY_PATH[url.pathname]) return url.searchParams.get('p') ? productPage(request, env, url) : productList(request, env, url);
  if (url.pathname === '/portfolio') return portfolioPage(request, env, url);
  if (url.pathname === '/promotions') return promoPage(request, env, url);
  if (url.pathname === '/sitemap.xml') return sitemap(request, env, url);
  if (PLAIN_PAGES.includes(url.pathname)) return pageFor(request, env, url);
  return env.ASSETS.fetch(request);
}

// The security rule in _headers lets no code inside a page run. Cloudflare inserts its own bot
// check into every page; it reads this one-time code from the header and puts it on that script.
function withNonce(res) {
  const csp = res.headers.get('Content-Security-Policy');
  if (!csp || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const out = new Response(res.body, res);
  out.headers.set('Content-Security-Policy', csp.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`));
  return out;
}

export default {
  // pages and files are answered by the assets layer first; anything else (e.g. a
  // missing page) falls through to here and gets the assets' normal 404.
  // /img/*, /blog, the product pages and /sitemap.xml come here first (wrangler.jsonc "run_worker_first").
  async fetch(request, env, ctx) {
    return withNonce(await route(request, env, ctx));
  },

  async scheduled(event, env, ctx) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/products?select=id&limit=1`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    });
    console.log(`keepalive: Supabase answered ${r.status}`);
  },
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

// Body: { texts: ["ไทย...", ...] } -> { texts: ["English...", ...] }
// Only staff signed in to the admin page may call it (their Supabase token is checked),
// so strangers can't use up the free Workers AI quota.
async function translate(request, env) {
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
  const auth = request.headers.get('Authorization') || '';
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth },
  });
  if (!who.ok) return json({ error: 'Please log in again' }, 401);

  let texts;
  try { ({ texts } = await request.json()); } catch { return json({ error: 'Bad request' }, 400); }
  if (!Array.isArray(texts) || texts.length > 10 || texts.some(t => typeof t !== 'string' || t.length > 6000)) {
    return json({ error: 'Bad request' }, 400);
  }

  const out = [];
  for (const text of texts) {
    if (!text.trim()) { out.push(''); continue; }
    out.push(await translateOne(text, env));
  }
  return json({ texts: out });
}

// One Thai text -> English. The text goes inside <thai> tags and the model is told it is
// only translating: titles are often questions ("ควรเปลี่ยนตอนไหน?") and must not be answered.
// If the reply is far longer than the original (the model answered or added notes),
// fall back to the plain translation model m2m100, which can only translate.
async function translateOne(text, env) {
  try {
    const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      max_tokens: Math.min(4096, 200 + text.length * 2),
      temperature: 0.2,
      messages: [
        { role: 'system', content:
          'You are a translator for a car tire, wheel and suspension shop website. ' +
          'Translate the Thai text inside <thai></thai> into natural, simple English. ' +
          'The text may be a title or a question: translate it, NEVER answer it or add information. ' +
          'Keep every line break, blank line, list mark (•, 1), 2)...), number, price, brand and model ' +
          'name exactly as in the original. Reply with the English translation only: no tags, notes or quotes.' },
        { role: 'user', content: `<thai>${text}</thai>` },
      ],
    });
    const en = String(r.response || '').replace(/<\/?(thai|english)>/g, '').trim();
    if (en && en.length <= text.length * 3 + 40) return en;
  } catch (err) {
    console.log('translate (llama) failed:', err.message);
  }
  const lines = await Promise.all(text.split(/\r?\n/).map(async line => {
    if (!line.trim()) return line;
    const r = await env.AI.run('@cf/meta/m2m100-1.2b', { text: line, source_lang: 'th', target_lang: 'en' });
    return r.translated_text || line;
  }));
  return lines.join(String.fromCharCode(10));
}

// ---------- blog articles for search engines ----------
// Without this, every /blog?a=<id> carried blog.html's canonical "/blog", so Google
// treated each article as a duplicate of the list page and did not index it.

// Reads public rows; Cloudflare keeps each answer for 10 minutes, so search engine
// crawls don't turn into many Supabase reads (an admin edit shows up within 10 minutes).
async function supabaseRows(query) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  return r.ok ? r.json() : [];
}

const ORIGIN = 'https://boyautotires.com';

// ---------- page content for bots that don't run JavaScript ----------
// Products and articles are drawn by js/products.js and js/posts.js. Google runs that code, but
// ChatGPT and most other AI crawlers don't: they saw empty pages. So the same content is also
// written into the HTML here (in Thai, same markup and classes as the JS), and the JS replaces it
// once it has loaded the fresh rows. If you change a card in the JS, change it here too.
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bySortOrder = (a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity) || 0;
const newestFirst = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));
const thaiDate = v => new Date(v).toLocaleDateString('th-TH',
  { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
// "/img/..." address of an uploaded photo, and of its small copy (same rules as js/supabase-config.js)
const sitePhoto = u => (u && u.startsWith(STORAGE_PREFIX) ? '/img/' + u.slice(STORAGE_PREFIX.length) : u || '');
const siteThumb = u => (/Photo( |%20)Somza\/shop-banner\.jpg$/.test(u || '') ? '/Photo%20Somza/shop-banner-900.webp' : u && u.startsWith(STORAGE_PREFIX) ? sitePhoto(u).replace(/\.(jpe?g|png|webp)$/i, '.small.$1') : u || '');
const photosOf = p => (p.image_urls && p.image_urls.length ? p.image_urls : [p.image_url]).filter(Boolean);

// The static page without its cache tag: the tag stays the same when only the products or
// articles change, so browsers and crawlers would keep an old copy.
async function pageFor(request, env, url) {
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const page = await env.ASSETS.fetch(new Request(new URL(url.pathname, url), { method: request.method, headers }));
  const out = new Response(page.body, page);
  out.headers.delete('ETag');
  out.headers.delete('Last-Modified');
  return out;
}

// Rows for a page; an empty list when Supabase can't be reached (the JS then shows its own message)
const rowsOrNone = query => supabaseRows(query).catch(() => []);
const oneLine = (text, max) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
};

// /blog?a=<id>: blog.html with the article's canonical URL, <title>, description and
// share image, BlogPosting data and the article text (js/posts.js draws it again with its buttons).
async function blogArticle(request, env, url) {
  const page = await pageFor(request, env, url);
  const id = url.searchParams.get('a');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return page;
  const [post] = await rowsOrNone(
    `posts?select=id,title,body,image_urls,created_at&type=eq.blog&id=eq.${id}`);
  if (!post) return page;

  const link = `${ORIGIN}/blog?a=${post.id}`;
  const title = `${post.title} - BoyAutoTires`;
  const desc = oneLine(post.body, 155) || post.title;
  const image = (post.image_urls || [])[0];
  const ld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'BlogPosting',
    headline: post.title, description: desc, url: link,
    datePublished: post.created_at, ...(image ? { image } : {}),
    author: { '@type': 'Organization', name: 'BoyAutoTires', url: ORIGIN },
    publisher: { '@type': 'Organization', name: 'BoyAutoTires', url: ORIGIN },
  }).replace(/</g, '\\u003c'); // keep a </script> in a title from closing the tag

  return new HTMLRewriter()
    .on('link[rel="canonical"]', { element: e => e.setAttribute('href', link) })
    .on('meta[property="og:url"]', { element: e => e.setAttribute('content', link) })
    .on('meta[property="og:type"]', { element: e => e.setAttribute('content', 'article') })
    .on('meta[property="og:title"]', { element: e => e.setAttribute('content', title) })
    .on('meta[name="description"]', { element: e => e.setAttribute('content', desc) })
    .on('meta[property="og:description"]', { element: e => e.setAttribute('content', desc) })
    .on('meta[property="og:image"]', { element: e => { if (image) e.setAttribute('content', image); } })
    .on('title', { element: e => e.setInnerContent(title) })
    .on('head', { element: e => e.append(`<script type="application/ld+json">${ld}</script>`, { html: true }) })
    .on('.page-hero', { element: e => e.setAttribute('hidden', '') })
    .on('#posts-empty h2, #posts-empty p', { element: e => e.setInnerContent('') })
    .on('#posts-list', { element: e => {
      e.setAttribute('class', 'blog-article-wrap');
      e.setInnerContent(`
        <a class="blog-back" href="/blog">← บทความทั้งหมด</a>
        <article class="blog-article">
          ${image ? `<div class="post-cover"><img src="${esc(sitePhoto(image))}" alt="${esc(post.title)}"></div>` : ''}
          <div class="post-content">
            <div class="post-meta"><time>${thaiDate(post.created_at)}</time></div>
            <h1>${esc(post.title)}</h1>
            ${post.body ? `<p class="post-text">${esc(post.body)}</p>` : ''}
          </div>
        </article>`, { html: true });
    } })
    .transform(page);
}

// /blog: the list of articles, each with its full text (CSS cuts it to a short teaser)
async function blogList(request, env, url) {
  const [page, rows] = await Promise.all([
    pageFor(request, env, url),
    rowsOrNone('posts?select=id,title,body,image_urls,created_at,ends_on,sort_order&type=eq.blog'),
  ]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const posts = rows.filter(p => !p.ends_on || p.ends_on >= today).sort((a, b) => bySortOrder(a, b) || newestFirst(a, b));
  if (!posts.length) return page;
  const cards = posts.map((p, i) => {
    const cover = (p.image_urls || [])[0];
    return `
      <a class="blog-card" href="/blog?a=${p.id}">
        <div class="blog-card-img">${cover ? `<img src="${esc(siteThumb(cover))}" alt="" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>` : ''}</div>
        <div class="blog-card-body">
          <time>${thaiDate(p.created_at)}</time>
          <h2>${esc(p.title)}</h2>
          ${p.body ? `<p>${esc(p.body)}</p>` : ''}
          <span class="blog-card-more">อ่านต่อ →</span>
        </div>
      </a>`;
  }).join('');
  return new HTMLRewriter()
    .on('#posts-empty h2, #posts-empty p', { element: e => e.setInnerContent('') })
    .on('#posts-list', { element: e => { e.setAttribute('class', 'blog-grid'); e.setInnerContent(cards, { html: true }); } })
    .transform(page);
}

// /portfolio: one card per car, same grouping and order as js/portfolio.js
const CAMERA_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>';
const VIDEO_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.87a.5.5 0 0 0-.75-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';
async function portfolioPage(request, env, url) {
  const [page, rows] = await Promise.all([
    pageFor(request, env, url),
    rowsOrNone('portfolio_items?select=*&order=created_at.desc'),
  ]);
  if (!rows.length) return page;
  const albums = new Map();
  for (const item of rows) {
    const key = (item.car_name || '').toLowerCase().replace(/[\s\-_./]+/g, '');
    if (!albums.has(key)) albums.set(key, { name: (item.car_name || '').trim(), items: [] });
    albums.get(key).items.push(item);
  }
  const list = [...albums.values()].map(a => {
    const orders = a.items.map(i => i.album_order).filter(n => n != null);
    a.items.sort((x, y) => (x.sort_order || 0) - (y.sort_order || 0) || String(x.created_at || '').localeCompare(String(y.created_at || '')));
    return { ...a, order: orders.length ? Math.min(...orders) : Infinity };
  }).sort((x, y) => (x.order === y.order ? 0 : x.order - y.order));
  const cards = list.map((a, n) => {
    const cover = a.items[0];
    const photos = a.items.filter(i => i.media_type === 'photo').length;
    const videos = a.items.length - photos;
    const srcAttr = n < 4 ? (n < 2 ? 'fetchpriority="high" ' : '') + 'src' : 'data-src';
    return `<figure class="pf-card">
      <button type="button" class="pf-photo" aria-label="${esc(a.name)}">
        ${cover.media_type === 'video'
          ? `<video src="${esc(sitePhoto(cover.url))}#t=0.1" muted playsinline preload="metadata"></video><span class="pf-play">▶︎</span>`
          : `<img ${srcAttr}="${esc(siteThumb(cover.url))}" alt="${esc(a.name)}">`}
        <span class="pf-badges">${photos ? `<span>${CAMERA_ICON}${photos}</span>` : ''}${videos ? `<span>${VIDEO_ICON}${videos}</span>` : ''}</span>
      </button>
      <figcaption class="pf-caption">${esc(a.name)}</figcaption>
    </figure>`;
  }).join('');
  return new HTMLRewriter()
    .on('#pf-grid', { element: e => e.setInnerContent(cards, { html: true }) })
    .transform(page);
}

// /promotions: the running promotions in full, or the "nothing yet" box straight away
async function promoPage(request, env, url) {
  const [page, rows] = await Promise.all([
    pageFor(request, env, url),
    supabaseRows('posts?select=id,title,body,image_urls,created_at,ends_on,sort_order&type=eq.promo').catch(() => null),
  ]);
  if (!rows) return page;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const posts = rows.filter(p => !p.ends_on || p.ends_on >= today).sort((a, b) => bySortOrder(a, b) || newestFirst(a, b));
  const cards = posts.map((p, i) => {
    const cover = (p.image_urls || [])[0];
    return `
      <article class="post-card">
        ${cover ? `<button type="button" class="post-cover"><img src="${esc(sitePhoto(cover))}" alt="${esc(p.title)}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}></button>` : ''}
        <div class="post-content">
          <div class="post-meta"><time>${thaiDate(p.created_at)}</time></div>
          <h2>${esc(p.title)}</h2>
          ${p.body ? `<p class="post-text">${esc(p.body)}</p>` : ''}
        </div>
      </article>`;
  }).join('');
  const out = new HTMLRewriter();
  if (posts.length) out.on('#posts-list', { element: e => e.setInnerContent(cards, { html: true }) });
  else out.on('#posts-empty', { element: e => e.removeAttribute('hidden') });
  return out.transform(page);
}

// /sitemap.xml: the static sitemap plus one entry per blog article and per product
async function sitemap(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  const xml = await res.text();
  const [posts, products] = await Promise.all([
    supabaseRows('posts?select=id,created_at&type=eq.blog&order=created_at.desc'),
    supabaseRows('products?select=id,category,created_at&order=created_at.desc'),
  ]);
  const productEntries = products.filter(p => PATH_BY_CATEGORY[p.category]).map(p =>
    `  <url><loc>${ORIGIN}${PATH_BY_CATEGORY[p.category]}?p=${p.id}</loc><lastmod>${String(p.created_at).slice(0, 10)}</lastmod></url>\n`).join('');
  const entries = productEntries + posts.map(p =>
    `  <url><loc>${ORIGIN}/blog?a=${p.id}</loc><lastmod>${String(p.created_at).slice(0, 10)}</lastmod></url>
`).join('');
  return new Response(xml.replace('</urlset>', entries + '</urlset>'), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

// ---------- photos and videos through Cloudflare's cache ----------
// /img/<bucket>/<file> = Supabase public storage file. Upload names are never reused
// (admin gives every upload a new name), so a copy can be kept for a year.
// Videos are asked for in pieces (Range: bytes=...) so people can seek; the whole file
// is cached once and each piece is cut from that copy (portfolio videos are <= 20 MB).
const MEDIA_RE = /^[\w.\-\/%]+\.(jpe?g|png|webp|gif|avif|mp4|webm|mov|m4v)$/i;

// /img/<bucket>/<name>.small.<ext>: the copy for cards and lists. Older photos have one made by hand
// in photo-small/<bucket>/<name>.webp; anything else gets the .thumb copy made at upload.
const SMALL_RE = /\.small(\.(?:jpe?g|png|webp))$/i;
async function smallImage(request, env, url, ctx) {
  const path = url.pathname.slice('/img/'.length);
  if ((request.method === 'GET' || request.method === 'HEAD') && MEDIA_RE.test(path) && !path.includes('..')) {
    const small = await env.ASSETS.fetch(new Request(`${url.origin}/photo-small/${path.replace(SMALL_RE, '.webp')}`, { method: request.method }));
    if (small.ok) {
      const out = new Response(small.body, small);
      out.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return out;
    }
  }
  const thumb = new URL(url.pathname.replace(SMALL_RE, '.thumb$1'), url);
  const res = await cachedImage(new Request(thumb, { method: request.method }), thumb, ctx);
  if (!res.ok) return res;
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'public, max-age=604800'); // a week, in case a small copy is added later
  return out;
}

async function cachedImage(request, url, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('GET only', { status: 405 });
  const path = url.pathname.slice('/img/'.length);
  if (!MEDIA_RE.test(path) || path.includes('..')) return new Response('Not found', { status: 404 });

  const cache = caches.default;
  const key = new Request(`${ORIGIN}/img/${path}`);
  let full = await cache.match(key);
  if (!full) {
    const upstream = await fetch(`${SUPABASE_URL}/storage/v1/object/public/${path}`);
    // photos uploaded before small copies existed have no "<name>.thumb.<ext>": send the
    // full photo instead, kept only a day so a small copy added later shows up
    const fullPath = path.replace(/\.thumb(\.\w+)$/, '$1');
    if ((upstream.status === 400 || upstream.status === 404) && fullPath !== path) { // Supabase answers 400 for a missing file
      const fullUrl = new URL(`${ORIGIN}/img/${fullPath}`);
      const res = await cachedImage(new Request(fullUrl, { method: request.method }), fullUrl, ctx);
      if (!res.ok) return res;
      const out = new Response(res.body, res);
      out.headers.set('Cache-Control', 'public, max-age=86400');
      return out;
    }
    if (!upstream.ok) return new Response('Not found', { status: upstream.status === 404 ? 404 : 502 });
    full = new Response(upstream.body, upstream);
    full.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    full.headers.set('Accept-Ranges', 'bytes');
    full.headers.delete('Set-Cookie');
    ctx.waitUntil(cache.put(key, full.clone()));
  }

  const range = request.headers.get('Range');
  if (!range) return request.method === 'HEAD' ? new Response(null, full) : full;

  // serve just the asked-for piece of the cached copy
  const body = await full.arrayBuffer();
  const size = body.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start, end;
  if (m && m[1] !== '') { start = Number(m[1]); end = m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1; }
  else if (m && m[2] !== '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  if (start === undefined || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const headers = new Headers(full.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(request.method === 'HEAD' ? null : body.slice(start, end + 1), { status: 206, headers });
}

// ---------- product pages for search engines ----------
const CATEGORY_BY_PATH = { '/tires': 'tires', '/alloywheel': 'wheels', '/shock': 'shock', '/brake': 'brake', '/other': 'other' };
const PATH_BY_CATEGORY = Object.fromEntries(Object.entries(CATEGORY_BY_PATH).map(([path, cat]) => [cat, path]));
const CATEGORY_TH = { tires: 'ยางรถยนต์', wheels: 'ล้อแม็ก', shock: 'โช้คอัพ', brake: 'เบรก', other: 'อุปกรณ์รถยนต์' };
const STORAGE_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/`;
const imgUrl = u => (u && u.startsWith(STORAGE_PREFIX) ? `${ORIGIN}/img/${u.slice(STORAGE_PREFIX.length)}` : u);

// /tires?p=<id>: the category page with the product's canonical URL, title,
// description, share image and Product data (name, photo, price, stock).
async function productPage(request, env, url) {
  const page = await pageFor(request, env, url);
  const id = url.searchParams.get('p');
  const category = CATEGORY_BY_PATH[url.pathname];
  if (!/^[0-9a-f-]{36}$/i.test(id)) return page;
  const [p] = await rowsOrNone(
    `products?select=id,category,name,series,model,size,color,description,price,in_stock,image_url,image_urls,vehicle_type&id=eq.${id}`);
  if (!p || p.category !== category) return page;

  const link = `${ORIGIN}${url.pathname}?p=${p.id}`;
  const name = [p.name, p.series, p.model, p.size, p.color].filter(Boolean).join(' ');
  const title = `${name} - ${CATEGORY_TH[category]} บางใหญ่ | BoyAutoTires`;
  const priceText = p.price != null ? `ราคา ${Number(p.price).toLocaleString('en-US')} บาท` : 'สอบถามราคา';
  const desc = oneLine(`${name} ${priceText} ${p.description || ''} ที่ร้าน BoyAutoTires ถ.กาญจนาภิเษก บางใหญ่ นนทบุรี`, 155);
  const images = photosOf(p).map(imgUrl);
  const ld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product',
    name, url: link, ...(images.length ? { image: images } : {}),
    ...(p.description ? { description: oneLine(p.description, 500) } : {}),
    brand: { '@type': 'Brand', name: p.name.split(' ')[0] },
    category: CATEGORY_TH[category],
    ...(p.price != null ? { offers: {
      '@type': 'Offer', url: link, priceCurrency: 'THB', price: Number(p.price),
      availability: p.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: 'BoyAutoTires' },
    } } : {}),
  }).replace(/</g, '\\u003c');

  return new HTMLRewriter()
    .on('link[rel="canonical"]', { element: e => e.setAttribute('href', link) })
    .on('meta[property="og:url"]', { element: e => e.setAttribute('content', link) })
    .on('meta[property="og:type"]', { element: e => e.setAttribute('content', 'product') })
    .on('meta[property="og:title"]', { element: e => e.setAttribute('content', title) })
    .on('meta[name="description"]', { element: e => e.setAttribute('content', desc) })
    .on('meta[property="og:description"]', { element: e => e.setAttribute('content', desc) })
    .on('meta[property="og:image"]', { element: e => { if (images[0]) e.setAttribute('content', images[0]); } })
    .on('title', { element: e => e.setInnerContent(title) })
    // Google rejects Product data without offers/review/rating, so price-on-request items get none.
    .on('head', { element: e => { if (p.price != null) e.append(`<script type="application/ld+json">${ld}</script>`, { html: true }); } })
    .on('.page-hero', { element: e => e.setAttribute('hidden', '') })
    .on('main.shop', { element: e => {
      e.setAttribute('class', `${e.getAttribute('class')} showing-product`);
      e.append(productDetailHtml(p, url.pathname, name), { html: true });
    } })
    .transform(page);
}

// ---------- product HTML (same markup as js/products.js) ----------
const CHAT_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/></svg>';
const NAV_TH = { tires: 'ยาง', wheels: 'ล้อแม็ก', shock: 'โช้คอัพ', brake: 'เบรก', other: 'สินค้าอื่นๆ' };
const priceHtml = p => (p.price != null ? `฿${Number(p.price).toLocaleString('en-US')}` : '');
const stockHtml = p => `<span class="product-stock ${p.in_stock ? '' : 'stock-out'}">${p.in_stock ? 'มีสินค้า' : 'สินค้าหมด'}</span>`;
const productFacts = (p, heading) => {
  const line = [p.series, p.model].filter(Boolean).join(' · ');
  return `
        ${p.size ? `<span class="product-size-badge">${esc(p.size).replace(/\//g, '/<wbr>')}</span>` : ''}
        ${p.category === 'tires' && p.vehicle_type === 'ev' ? '<span class="product-ev-badge">ใส่ EV ได้</span>' : ''}
        <${heading}>${esc(p.name)}</${heading}>
        ${line ? `<p class="product-model">${esc(line)}</p>` : ''}
        ${p.color ? `<p class="product-color">สีล้อ: ${esc(p.color)}</p>` : ''}`;
};

function productDetailHtml(p, path, name) {
  const photo = photosOf(p)[0];
  return `
      <div id="product-detail" class="blog-article-wrap product-detail">
      <a class="blog-back" href="${path}">← กลับไปหน้า ${NAV_TH[p.category]}</a>
      <article class="blog-article">
        ${photo ? `<div class="post-cover"><img src="${esc(sitePhoto(photo))}" alt="${esc(name)}"></div>` : ''}
        <div class="post-content">${productFacts(p, 'h1')}
          <div class="product-footer product-detail-price">
            <span class="product-price ${p.price != null ? '' : 'ask'}">${priceHtml(p) || 'สอบถามราคา'}</span>
            ${stockHtml(p)}
          </div>
          ${p.description ? `<p class="post-text">${esc(p.description)}</p>` : ''}
        </div>
      </article>
      </div>`;
}

// search and filters a shared list link can carry (js/products.js puts them in the address)
const LIST_FILTERS = ['q', 'type', 'rim', 'width', 'et', 'pcd', 'ev', 'min', 'max'];

// /tires, /alloywheel, ...: every product of the category as a card, in the order the JS uses.
async function productList(request, env, url) {
  const category = CATEGORY_BY_PATH[url.pathname];
  if (LIST_FILTERS.some(k => url.searchParams.get(k))) return pageFor(request, env, url); // a search: the JS shows only the matches
  const [page, rows] = await Promise.all([
    pageFor(request, env, url),
    rowsOrNone(`products?select=id,category,name,series,model,size,color,description,price,in_stock,image_url,image_urls,vehicle_type,sort_order,created_at&category=eq.${category}`),
  ]);
  if (!rows.length) return page;
  const bySize = (a, b) => (a.size || '').localeCompare(b.size || '', undefined, { numeric: true, sensitivity: 'base' });
  const products = rows.sort(newestFirst).sort((a, b) => {
    const placed = a.sort_order != null || b.sort_order != null;
    return (placed && bySortOrder(a, b)) || (placed ? 0 : category === 'tires' ? bySize(a, b) : 0);
  });
  // the other pages have a top photo that should win, so only the wheels page (no top photo) rushes its cards
  // only the first 4 photos load with the page; js/products.js fetches the rest (data-src) near
  // the screen, same rule as photoSrc there
  const cards = products.map((p, i) => {
    const srcAttr = (i < 2 && url.pathname === '/alloywheel' ? 'fetchpriority="high" ' : '') + (i < 4 ? 'src' : 'data-src');
    const photos = photosOf(p);
    return `
    <article id="product-${p.id}" class="product-card ${p.in_stock ? '' : 'out-of-stock'}">
      <a class="product-card-link" href="${url.pathname}?p=${p.id}" aria-label="${esc(p.name)}"></a>
      ${photos.length ? `<div class="product-img-btn"><img ${srcAttr}="${esc(siteThumb(photos[0]))}" alt="${esc(p.name)}"></div>` : '<div class="product-noimg">ไม่มีรูป</div>'}
      <div class="product-body">${productFacts(p, 'h3')}
        ${p.description ? `<p class="product-desc">${esc(p.description)}</p>` : ''}
        <div class="product-footer">
          ${p.price != null ? `<span class="product-price">${priceHtml(p)}</span>` : ''}
          ${stockHtml(p)}
        </div>
        <a class="product-ask" href="https://m.me/BOYAUTOTIRES" target="_blank" rel="noopener">${CHAT_ICON}<span class="lg">ถามราคาใน Messenger</span><span class="sm">ถามราคา</span></a>
      </div>
    </article>`;
  }).join('');
  return new HTMLRewriter()
    .on('#shop-count', { element: e => e.setInnerContent(`${products.length} รายการ`) })
    .on('#products-grid', { element: e => e.setInnerContent(cards, { html: true }) })
    .transform(page);
}

// ---------- people on the site now (shown in the admin page) ----------
// js/layout.js on the public pages sends POST /api/online every 45 s while the page is on
// screen, with a random id that lasts only as long as the browser tab. No name, IP address or
// page is stored. GET returns { count } to signed-in staff. Staff are not counted: signed-in
// browsers don't send, and /admin and /quote don't load layout.js.
const ONLINE_MS = 100 * 1000; // no signal for this long = gone (one missed signal is allowed)

async function online(request, env, url) {
  const counter = env.ONLINE.get(env.ONLINE.idFromName('site'));
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'Forbidden' }, 403);
    const id = (await request.text()).slice(0, 100);
    if (!/^[0-9a-f]{32}$/.test(id)) return json({ error: 'Bad request' }, 400);
    await counter.seen(id);
    return new Response(null, { status: 204 });
  }
  if (request.method !== 'GET') return json({ error: 'GET or POST only' }, 405);
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: request.headers.get('Authorization') || '' },
  });
  if (!who.ok) return json({ error: 'Please log in again' }, 401);
  const res = json({ count: await counter.count() });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// Kept in the object's storage, not in memory: Cloudflare unloads it after a few idle seconds.
export class OnlineCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID');
  }
  seen(id) {
    this.sql.exec('DELETE FROM seen WHERE at < ?', Date.now() - ONLINE_MS);
    this.sql.exec('INSERT INTO seen (id, at) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET at = ?2', id, Date.now());
  }
  count() {
    return this.sql.exec('SELECT COUNT(*) AS n FROM seen WHERE at >= ?', Date.now() - ONLINE_MS).one().n;
  }
}

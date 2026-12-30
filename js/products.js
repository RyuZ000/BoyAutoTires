/* ============================================================
   Loads and renders products for a given category on the
   public-facing pages (tires.html, alloywheel.html, ...)
   Requires supabase-config.js to be loaded first (defines `sb`)
   ============================================================ */

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// wheels: "Series · Model" under the brand name (either may be empty)
function wheelLine(p) {
  return [p.series, p.model].filter(Boolean).join(' · ');
}

// older rows only have image_url; newer rows have image_urls
function getProductImages(p) {
  if (p.image_urls && p.image_urls.length) return p.image_urls;
  return p.image_url ? [p.image_url] : [];
}

// English description on the English site; Thai when there is none
const productDesc = p => (getLang() === 'en' && p.description_en) || p.description;

// Everything a customer might search a product by: its own fields plus the
// category and vehicle type names in both languages ("รถไฟฟ้า", "EV", "เบรก", "brake")
function productSearchText(p) {
  const labels = key => key ? ['th', 'en'].map(l => (translations[l] && translations[l][key]) || '') : [];
  const nav = SITE_NAV.find(n => n.page === p.category);
  return [
    p.name, p.size, p.model, p.series, p.color, p.description, p.description_en, p.price,
    ...labels(nav && nav.key),
    ...labels(p.vehicle_type && `vehicle_${p.vehicle_type}`),
  ].filter(v => v != null && v !== '').join(' \n ');
}

// query is already trimmed + lowercased. Every word has to appear somewhere in the
// product ("toyo 18" finds a TOYO tire in size 18). A query of only digits, spaces,
// "/", "-" or "r" (e.g. "2656018", "265 60 18", "265/60r18") is also matched against
// the size's digits, so "2656018" finds "265/60R18" and "265/60/R18".
function productMatches(p, query) {
  if (!query) return true;
  const text = productSearchText(p);
  // textMatches (js/search.js) also ignores spaces: "bfgoodrich" finds "BF Goodrich"
  if (textMatches(text, query)) return true;
  if (query.split(/\s+/).every(word => textMatches(text, word))) return true;
  if (!/^[\d\s\/\-r.]+$/.test(query)) return false;
  const digits = query.replace(/\D/g, '');
  return digits !== '' && (p.size || '').replace(/\D/g, '').includes(digits);
}

// While the customer types only digits, shows them as a tire size:
// "2656018" -> "265/60/R18". Anything with letters (a product name) is left alone.
// Separators are only added once the next digit is typed, so backspace still works.
// isActive (optional) turns the mask off, e.g. when another category is selected.
function attachTireSizeMask(input, isActive = () => true) {
  if (!input) return;
  input.addEventListener('input', () => {
    if (!isActive()) return;
    if (input.selectionStart !== input.value.length) return; // editing mid-text: don't move the caret
    if (!/^[\d\s\/r]*$/i.test(input.value)) return;
    const d = input.value.replace(/\D/g, '').slice(0, 7);
    let out = d.slice(0, 3);
    if (d.length > 3) out += '/' + d.slice(3, 5);
    if (d.length > 5) out += '/R' + d.slice(5, 7);
    if (out !== input.value) input.value = out;
  });
}

// product id -> { name, images }, filled on render, read by the lightbox
const galleryData = {};

// The browser's own loading="lazy" fetched about 18 photos at once on a phone, which held up
// the first ones. Cards after the first 4 (and every card in a grid lower down the page) keep their address in data-src until they are
// within 500px of the screen.
function photoSrc(url, index) {
  return index < 4 ? `src="${escapeHtml(url)}"${index < 2 ? ' fetchpriority="high"' : ''}` : `data-src="${escapeHtml(url)}"`;
}
const photoObserver = new IntersectionObserver(entries => {
  entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    photoObserver.unobserve(target);
    target.src = target.dataset.src;
    target.removeAttribute('data-src');
  });
}, { rootMargin: '500px 0px' });
// New cards into a list, reusing the photos already on screen, so they don't blink or load twice
// when the fresh rows arrive (worker.js put the same cards in the page).
function setCards(el, html) {
  const shown = new Map([...el.querySelectorAll('img[src]')].map(img => [img.getAttribute('src'), img]));
  el.innerHTML = html;
  if (!shown.size) return;
  el.querySelectorAll('img').forEach(img => {
    const old = shown.get(img.getAttribute('src') || img.dataset.src);
    if (!old) return;
    shown.delete(old.getAttribute('src'));
    old.alt = img.alt;
    img.replaceWith(old);
  });
}
function loadPhotosNearScreen(root) {
  root.querySelectorAll('img[data-src]').forEach(img => photoObserver.observe(img));
}

/* ---------------- Back to the same place in a list ---------------- */
// Opening a product or article remembers which card it was, where it sat on the screen, and the
// search and filters. The "← back" link (or the browser's back button) then returns to that spot.
const LIST_SPOT = 'list_spot', LIST_BACK = 'list_back';
const spotStore = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } },
  remove(key) { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } },
};
let listFilters = () => null; // set by initFilteredProductPage
const listSpot = (() => {
  const params = new URLSearchParams(location.search);
  const nav = performance.getEntriesByType('navigation')[0];
  const isBack = !!nav && nav.type === 'back_forward';
  if (params.has('p') || params.has('a')) {
    // opened from somewhere else (home page, a shared link): an older spot no longer applies
    const from = document.referrer ? new URL(document.referrer) : null;
    const sameList = from && from.origin === location.origin && from.pathname === location.pathname;
    if (!sameList && (!nav || nav.type === 'navigate')) spotStore.remove(LIST_SPOT);
    return null;
  }
  const spot = spotStore.get(LIST_SPOT);
  const wanted = spotStore.get(LIST_BACK) || isBack;
  spotStore.remove(LIST_BACK);
  return wanted && spot && spot.path === location.pathname ? spot : null;
})();
let spotDone = !listSpot;
if (listSpot) {
  // the visitor started scrolling: leave the page where they put it
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(type =>
    addEventListener(type, () => { spotDone = true; }, { once: true, passive: true }));
}
function returnToSpot() {
  if (spotDone) return;
  const go = () => {
    if (spotDone) return;
    const card = [...document.querySelectorAll('.product-card-link, a.blog-card')].find(a => a.getAttribute('href') === listSpot.href);
    if (card) window.scrollBy({ top: card.getBoundingClientRect().top - listSpot.top, behavior: 'instant' });
  };
  go();
  if (document.fonts) document.fonts.ready.then(go); // text can change height once the fonts are in
}
document.addEventListener('click', e => {
  const card = e.target.closest('#products-grid .product-card-link, #posts-list a.blog-card');
  if (card) {
    const search = document.getElementById('shop-search');
    spotStore.set(LIST_SPOT, {
      path: location.pathname, href: card.getAttribute('href'), top: card.getBoundingClientRect().top,
      query: search ? search.value : '', filters: listFilters(),
    });
  } else if (e.target.closest('a.blog-back') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    spotStore.set(LIST_BACK, true);
  }
});

// options.link: the whole card links to the product on its category page
// (/shock?p=<id>) instead of opening the photo viewer - used on the home page
function renderProductCards(data, gridId, options = {}) {
  const grid = document.getElementById(gridId);
  if (!grid) return;

  if (!data || data.length === 0) {
    grid.innerHTML = `<p class="products-status">${t('products_empty')}</p>`;
    return;
  }

  setCards(grid, data.map((p, i) => {
    const images = getProductImages(p);
    const hasPrice = p.price !== null && p.price !== undefined && p.price !== '';
    galleryData[p.id] = { name: p.name, images };
    // SITE_NAV comes from js/layout.js; its page names match products.category
    const page = options.link && SITE_NAV.find(n => n.page === p.category);
    // 2026-12-16: the card is an <article> with a full-card link underneath (.product-card-link),
    // so the "ask price on Messenger" button can sit on top of it (no link inside a link)
    const href = page ? `${page.href}?p=${encodeURIComponent(p.id)}` : '';
    const imgInner = images.length
      ? `<img ${photoSrc(cdnThumb(images[0]), gridId === 'products-grid' ? i : 99)} alt="${escapeHtml(p.name)}">
         ${images.length > 1 ? `<span class="product-img-count">${icon('camera')}${images.length}</span>` : ''}`
      : '';
    return `
    <article id="product-${p.id}" class="product-card ${p.in_stock ? '' : 'out-of-stock'}">
      ${page ? `<a class="product-card-link" href="${href}" aria-label="${escapeHtml(p.name)}"></a>` : ''}
      ${!images.length
        ? `<div class="product-noimg"><span>${icon('camera')}</span>${escapeHtml(t('no_image'))}</div>`
        : page
          ? `<div class="product-img-btn">${imgInner}</div>`
          : `<button type="button" class="product-img-btn" data-on-click="openLightbox" data-arg="${p.id}">${imgInner}</button>`}
      <div class="product-body">
        ${p.size ? `<span class="product-size-badge">${sizeBadgeHtml(p.size)}</span>` : ''}
        ${evBadgeHtml(p)}
        <h3>${escapeHtml(p.name)}</h3>
        ${wheelLine(p) ? `<p class="product-model">${escapeHtml(wheelLine(p))}</p>` : ''}
        ${p.color ? `<p class="product-color">${escapeHtml(t('field_color'))}: ${escapeHtml(p.color)}</p>` : ''}
        ${productDesc(p) ? `<p class="product-desc">${escapeHtml(productDesc(p))}</p>` : ''}
        ${page ? '' : `<button type="button" class="product-more" hidden data-on-click="toggleProductMore">${t('read_more')}</button>`}
        <div class="product-footer">
          ${hasPrice
            ? `<span class="product-price">฿${Number(p.price).toLocaleString()}</span>`
            : ''}
          <span class="product-stock ${p.in_stock ? '' : 'stock-out'}">${p.in_stock ? t('in_stock') : t('out_of_stock')}</span>
        </div>
        <a class="product-ask" href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener">${ICON_CHAT}<span class="lg">${t('ask_price_msg')}</span><span class="sm">${t('ask_price_short')}</span></a>
      </div>
    </article>
  `;
  }).join(''));
  loadPhotosNearScreen(grid);
  markCutOffCards(grid);
}

// Shows "Read more" only on cards whose name or description doesn't fit
// (cut off with "...", or the description hidden on phones)
function markCutOffCards(grid) {
  if (!grid) return;
  grid.querySelectorAll('.product-card').forEach(card => {
    const btn = card.querySelector('.product-more');
    if (!btn || card.classList.contains('expanded')) return;
    const h3 = card.querySelector('h3');
    const desc = card.querySelector('.product-desc');
    const cut = el => el && (el.offsetParent === null || el.scrollHeight > el.clientHeight + 1);
    btn.hidden = !(cut(h3) || cut(desc));
  });
}

function toggleProductMore(btn) {
  const card = btn.closest('.product-card');
  const open = card.classList.toggle('expanded');
  btn.textContent = t(open ? 'read_less' : 'read_more');
}

// a wider / narrower screen changes what fits
let cutOffTimer;
window.addEventListener('resize', () => {
  clearTimeout(cutOffTimer);
  cutOffTimer = setTimeout(() => document.querySelectorAll('.products-grid').forEach(markCutOffCards), 200);
});

/* ---------------- Category page: chips + search + sort ---------------- */

// Wires up a category page (tires / wheels / shock / brake / other). The page needs
// #cat-chips, #shop-search, #shop-count and #products-grid.
// Products follow the order staff set by dragging in admin (products.sort_order);
// defaultSort ('newest', 'size_asc', ...) only orders products without one.
// options.filter(p)       extra filter on top of search (e.g. the shock sidebar)
// options.onLoad(products) called once products are fetched
// Returns { render } so the page can re-render when its own filters change.
function initProductPage(category, defaultSort, options = {}) {
  const searchEl = document.getElementById('shop-search');
  let allProducts = [];
  let loaded = false;

  function renderChips() {
    // SITE_NAV comes from js/layout.js
    document.getElementById('cat-chips').innerHTML = SITE_NAV
      .filter(n => n.product)
      .map(n => `<a href="${n.href}" class="cat-chip ${n.page === document.body.dataset.page ? 'active' : ''}">${t(n.key)}</a>`)
      .join('');
  }

  function compare(a, b, field, dir) {
    const ao = a.sort_order ?? null;
    const bo = b.sort_order ?? null;
    if (ao !== null || bo !== null) {
      if (ao === null) return 1;
      if (bo === null) return -1;
      if (ao !== bo) return ao - bo;
    }
    if (field === 'newest') {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    }
    if (field === 'price') {
      // products with no price set are always pushed to the end
      const ap = a.price;
      const bp = b.price;
      if (ap == null && bp == null) return 0;
      if (ap == null) return 1;
      if (bp == null) return -1;
      return (ap - bp) * dir;
    }
    const av = (field === 'size' ? a.size : a.name) || '';
    const bv = (field === 'size' ? b.size : b.name) || '';
    return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * dir;
  }

  // keep the search and filters in the address bar (/alloywheel?q=5114&rim=18), so the copied
  // link opens the same results. Every change goes through render(), which calls this.
  let urlTimer;
  function listToUrl() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => { // Safari limits how often the address may change
      const url = new URL(location.href);
      const values = { q: searchEl.value.trim(), ...(options.urlFilters ? options.urlFilters() : {}) };
      for (const [key, value] of Object.entries(values)) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    }, 250);
  }

  function render() {
    if (!loaded) return;
    listToUrl();
    const query = searchEl.value.trim().toLowerCase();
    const [field, dirName] = defaultSort.split('_');
    const dir = dirName === 'desc' ? -1 : 1;

    const list = allProducts
      .filter(p => productMatches(p, query) && (!options.filter || options.filter(p)))
      .sort((a, b) => compare(a, b, field, dir));

    document.getElementById('shop-count').textContent = `${list.length} ${t('list_count_suffix')}`;

    if ((query || options.filter) && list.length === 0 && allProducts.length) {
      document.getElementById('products-grid').innerHTML = `<p class="products-status">${t('search_no_results')}</p>`;
      return;
    }
    renderProductCards(list, 'products-grid', { link: true });
    returnToSpot();
  }

  // /tires?p=<id> (cards here and on the home page link like this): show that one
  // product on its own page instead of the list. worker.js gives the page the product's
  // title, description and canonical URL for search engines.
  const productId = new URLSearchParams(location.search).get('p');
  let detailProduct = null;

  async function fetchProducts() {
    const grid = document.getElementById('products-grid');
    // worker.js already put the products in the page, in Thai: keep them on screen while the
    // fresh list loads. In English, go back to the loading text instead of flashing Thai.
    const isEnglish = getLang() === 'en';
    const dropServerProduct = () => {
      const detail = document.getElementById('product-detail');
      if (!detail) return;
      detail.remove();
      document.querySelector('main.shop').classList.remove('showing-product');
      document.querySelector('.page-hero').hidden = false;
    };
    if (!isEnglish && listSpot && !listSpot.query && !listSpot.filters) returnToSpot(); // worker.js's cards are already here
    loadPhotosNearScreen(document); // photos of the cards worker.js put in the page
    if (isEnglish) dropServerProduct();
    if (isEnglish || !grid.children.length) {
      grid.innerHTML = `<p class="products-status">${t('products_loading')}</p>`;
    }

    const { data, error } = await sbLoad(() => sb
      .from('products')
      .select('*')
      .eq('category', category)
      .order('created_at', { ascending: false }));

    if (error) {
      grid.innerHTML = loadErrorHtml(error, () => location.reload()); // a product page keeps worker.js's copy
      console.error('initProductPage error:', error);
      return;
    }

    allProducts = data || [];
    loaded = true;
    if (options.onLoad) options.onLoad(allProducts);
    detailProduct = productId ? allProducts.find(p => String(p.id) === productId) : null;
    if (detailProduct) renderProductDetail(detailProduct, allProducts);
    else { dropServerProduct(); render(); } // e.g. the product was deleted a moment ago
  }

  // must run before render so the search sees the formatted size
  if (category === 'tires') attachTireSizeMask(searchEl);
  searchEl.addEventListener('input', render);

  // search box on the home page links here as /tires?q=...
  const initialQuery = new URLSearchParams(location.search).get('q');
  if (initialQuery) searchEl.value = initialQuery;
  else if (listSpot && listSpot.query) searchEl.value = listSpot.query;

  window.onLanguageChange = () => {
    renderChips();
    if (options.onLanguageChange) options.onLanguageChange();
    if (detailProduct) renderProductDetail(detailProduct, allProducts);
    else render();
  };

  renderChips();
  fetchProducts();
  return { render };
}

// size text for the badge: may break after "/" (long wheel PCD lists) instead of overflowing the card
// tires that fit electric cars (admin switch "ใส่รถ EV ได้", saved as vehicle_type = 'ev')
function evBadgeHtml(p) {
  return p.category === 'tires' && p.vehicle_type === 'ev'
    ? `<span class="product-ev-badge">${icon('zap')}${escapeHtml(t('tire_ev_badge'))}</span>` : '';
}

function sizeBadgeHtml(size) {
  return escapeHtml(size).replace(/\//g, '/<wbr>');
}

/* ---------------- Product page (/tires?p=<id>) ---------------- */
// Same layout as a blog article: back link, big photo (with a "tap to enlarge · N photos" hint
// on it; the viewer shows the rest), details,
// call / LINE buttons, then a few other products from the same category.
function renderProductDetail(p, all) {
  const nav = SITE_NAV.find(n => n.page === p.category);
  const images = getProductImages(p);
  const hasPrice = p.price !== null && p.price !== undefined && p.price !== '';
  galleryData[p.id] = { name: p.name, images };
  const title = [p.name, wheelLine(p), p.size].filter(Boolean).join(' ');
  document.title = `${title} - BoyAutoTires`;

  // the list page parts (hero, chips, filters, grid) make way for the product
  document.querySelector('.page-hero').hidden = true;
  const main = document.querySelector('main.shop');
  main.classList.add('showing-product'); // css/site.css hides everything but #product-detail
  let wrap = document.getElementById('product-detail');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'product-detail';
    wrap.className = 'blog-article-wrap product-detail';
    main.appendChild(wrap);
  }

  const others = all.filter(o => o.id !== p.id)
    .sort((a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity)).slice(0, 4);
  wrap.innerHTML = `
      <a class="blog-back" href="${nav ? nav.href : '/'}">← ${t('product_back')} ${nav ? t(nav.key) : ''}</a>
      <article class="blog-article">
        ${images.length ? `
        <button type="button" class="post-cover" data-on-click="openLightbox" data-arg="${p.id}">
          <img src="${escapeHtml(cdnMedia(images[0]))}" alt="${escapeHtml(title)}">
          ${coverHintHtml(images.length)}
        </button>` : `<div class="product-noimg"><span>${icon('camera')}</span>${escapeHtml(t('no_image'))}</div>`}
        <div class="post-content">
          ${p.size ? `<span class="product-size-badge">${sizeBadgeHtml(p.size)}</span>` : ''}
          ${evBadgeHtml(p)}
          <h1>${escapeHtml(p.name)}</h1>
          ${wheelLine(p) ? `<p class="product-model">${escapeHtml(wheelLine(p))}</p>` : ''}
          ${p.color ? `<p class="product-color">${escapeHtml(t('field_color'))}: ${escapeHtml(p.color)}</p>` : ''}
          <div class="product-footer product-detail-price">
            ${hasPrice
              ? `<span class="product-price">฿${Number(p.price).toLocaleString()}</span>`
              : `<span class="product-price ask">${t('price_ask')}</span>`}
            <span class="product-stock ${p.in_stock ? '' : 'stock-out'}">${p.in_stock ? t('in_stock') : t('out_of_stock')}</span>
          </div>
          ${productDesc(p) ? `<p class="post-text">${escapeHtml(productDesc(p))}</p>` : ''}
        </div>
      </article>
      <div class="blog-cta">
        <div>
          <h2>${t('cta_band_title')}</h2>
          <p>${t('cta_band_sub')}</p>
        </div>
        <div class="blog-cta-btns">
          <a class="blog-cta-call" href="tel:${SITE_CONTACT.phoneTel}">${ICON_PHONE}<span>${t('cta_call')}</span></a>
          <a class="blog-cta-line" href="${SITE_CONTACT.line}" target="_blank" rel="noopener">${ICON_LINE}<span>${t('cta_line')}</span></a>
          <a class="blog-cta-messenger" href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener">${ICON_CHAT}<span>${t('cta_messenger')}</span></a>
        </div>
      </div>
      ${others.length ? `
      <h2 class="product-more-title">${t('product_more')}</h2>
      <div class="products-grid product-more-grid" id="product-more-grid"></div>` : ''}`;
  if (others.length) renderProductCards(others, 'product-more-grid', { link: true });
  window.scrollTo(0, 0);
}

/* ---------------- Category page with a filter sidebar (shock, wheels) ---------------- */

// The page needs the sidebar markup: #filter-options, #price-min, #price-max,
// #filter-clear, #filter-toggle, #shop-filters (see shock.html).
// getOptions(products) -> [{ value, label, count }]; matches(product, value) -> bool
// groups (optional): more radio lists under the first one, in #filter-groups, e.g. the wheel
// rim / width / ET / PCD. Each is { id, titleKey, values: p => [value], label?: v => text, sort?: (a, b) => n }.
// Only values some product really has are listed; a product must match every chosen value.
function initFilteredProductPage(category, defaultSort, { getOptions, matches, groups = [] }) {
  const optionsEl = document.getElementById('filter-options');
  const groupsEl = document.getElementById('filter-groups');
  const priceMin = document.getElementById('price-min');
  const priceMax = document.getElementById('price-max');
  let selected = '';
  let products = [];
  const chosen = {}; // group id -> value ('' = all)

  function filter(p) {
    if (selected && !matches(p, selected)) return false;
    for (const g of groups) {
      if (chosen[g.id] && !g.values(p).includes(chosen[g.id])) return false;
    }
    const min = priceMin.value === '' ? null : Number(priceMin.value);
    const max = priceMax.value === '' ? null : Number(priceMax.value);
    if (min === null && max === null) return true;
    if (p.price == null) return false; // "ask for price" items can't match a price range
    return (min === null || p.price >= min) && (max === null || p.price <= max);
  }

  const radio = (name, o, isOn) => `<label class="filter-option">
        <input type="radio" name="${name}" value="${escapeHtml(o.value)}" ${isOn ? 'checked' : ''}>
        <span>${escapeHtml(o.label)}</span><span class="filter-count">${o.count}</span>
      </label>`;

  function renderOptions() {
    const options = [{ value: '', label: t('filter_all'), count: products.length }, ...getOptions(products)];
    if (!options.some(o => o.value === selected)) selected = '';
    optionsEl.innerHTML = options.map(o => radio('filter-option', o, o.value === selected)).join('');
    if (!groupsEl) return;
    groupsEl.innerHTML = groups.map(g => {
      const counts = new Map();
      for (const p of products) for (const v of new Set(g.values(p))) counts.set(v, (counts.get(v) || 0) + 1);
      const values = [...counts.keys()].sort(g.sort || ((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })));
      if (!values.includes(chosen[g.id])) chosen[g.id] = '';
      if (!values.length) return '';
      const opts = [{ value: '', label: t('filter_all'), count: products.length },
        ...values.map(v => ({ value: v, label: g.label ? g.label(v) : v, count: counts.get(v) }))];
      return `<div class="filter-group"><h3>${escapeHtml(t(g.titleKey))}</h3>
        ${opts.map(o => radio('fg-' + g.id, o, o.value === chosen[g.id])).join('')}</div>`;
    }).join('');
  }

  // null when nothing is chosen
  listFilters = () => (selected || Object.values(chosen).some(Boolean) || priceMin.value || priceMax.value
    ? { selected, chosen, min: priceMin.value, max: priceMax.value } : null);

  // filters in a shared link: type = first list, min / max = price, the rest by group id (rim, pcd, ...).
  // worker.js (LIST_FILTERS) knows these names too. Values no product has are dropped by renderOptions.
  const params = new URLSearchParams(location.search);
  const linkFilters = {
    selected: params.get('type') || '',
    chosen: Object.fromEntries(groups.map(g => [g.id, params.get(g.id) || ''])),
    min: params.get('min') || '',
    max: params.get('max') || '',
  };

  const page = initProductPage(category, defaultSort, {
    filter,
    urlFilters: () => ({
      type: selected, ...Object.fromEntries(groups.map(g => [g.id, chosen[g.id]])),
      min: priceMin.value, max: priceMax.value,
    }),
    onLoad: list => {
      products = list;
      // first load only: coming back from a product = same filters as before, else the link's filters
      const f = (listSpot && listSpot.filters) || linkFilters;
      if (f) {
        selected = f.selected;
        Object.assign(chosen, f.chosen);
        priceMin.value = f.min;
        priceMax.value = f.max;
      }
      renderOptions();
    },
    onLanguageChange: renderOptions,
  });

  optionsEl.addEventListener('change', e => { selected = e.target.value; page.render(); });
  if (groupsEl) groupsEl.addEventListener('change', e => {
    chosen[e.target.name.slice(3)] = e.target.value; // name is "fg-<id>"
    page.render();
  });
  priceMin.addEventListener('input', () => page.render());
  priceMax.addEventListener('input', () => page.render());
  document.getElementById('filter-clear').onclick = () => {
    selected = '';
    for (const id in chosen) chosen[id] = '';
    priceMin.value = '';
    priceMax.value = '';
    renderOptions();
    page.render();
  };
  // phones: the sidebar is hidden behind the "filter" button
  const toggle = document.getElementById('filter-toggle');
  toggle.onclick = () => {
    const open = document.getElementById('shop-filters').classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
  };
  renderOptions();
}

// "Click or tap to enlarge · N photos" label in the middle of a big photo (.post-cover).
// Used on product pages, blog articles and promotion cards instead of a thumbnail strip.
// where = 'bottom' puts it near the bottom edge (promotion flyers often have the price in the middle)
function coverHintHtml(count, where) {
  const more = count > 1 ? ` · ${count} ${t('photos_unit')}` : '';
  const cls = where === 'bottom' ? 'post-cover-hint post-cover-hint-bottom' : 'post-cover-hint';
  return `<span class="${cls}">${icon('camera')}<span>${t('cover_hint')}${more}</span></span>`;
}

/* ---------------- Lightbox (full-screen viewer) ---------------- */
// A horizontal strip of slides that people swipe (or trackpad-scroll) through.
// No arrow buttons: a "swipe" hint and dots show there is more to the right.
// galleryData[id] = { name, images: [url], names?: [caption], types?: ['photo'|'video'] }

let lbItems = [];   // { url, type, name }
let lbIndex = 0;
let lbWheelLock = false;

function ensureLightbox() {
  let lb = document.getElementById('lightbox');
  if (lb) return lb;

  lb = document.createElement('div');
  lb.id = 'lightbox';
  lb.className = 'lightbox';
  lb.innerHTML = `
    <button type="button" class="lb-btn lb-close" data-on-click="closeLightbox">×</button>
    <div class="lb-track"></div>
    <div class="lb-hint"><span class="lb-hint-text"></span> <span class="lb-hint-arrow">›››</span></div>
    <div class="lb-footer">
      <div class="lb-caption"></div>
      <div class="lb-dots"></div>
    </div>
  `;
  const track = lb.querySelector('.lb-track');
  // clicking the dark area around a photo closes the viewer
  track.addEventListener('click', e => { if (e.target.classList.contains('lb-slide')) closeLightbox(); });
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== lbIndex) {
      lbIndex = i;
      lb.classList.add('swiped'); // they found it, hide the hint
      updateLightboxInfo();
    }
  }, { passive: true });
  // a normal mouse wheel scrolls vertically; turn it into next / previous
  track.addEventListener('wheel', e => {
    if (lbItems.length < 2 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // trackpads scroll sideways natively
    e.preventDefault();
    if (lbWheelLock) return;
    lbWheelLock = true;
    setTimeout(() => { lbWheelLock = false; }, 450);
    stepLightbox(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  document.body.appendChild(lb);
  return lb;
}

function openLightbox(productId, start = 0) {
  const product = galleryData[productId];
  if (!product || !product.images.length) return;
  lbItems = product.images.map((url, i) => ({
    url: cdnMedia(url),
    type: (product.types && product.types[i]) || 'photo',
    name: product.names ? product.names[i] || '' : product.name || '',
  }));
  lbIndex = start;

  const lb = ensureLightbox();
  lb.querySelector('.lb-close').setAttribute('aria-label', t('lb_close'));
  // phones/tablets swipe; computers use the mouse wheel or arrow keys
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  lb.querySelector('.lb-hint-text').textContent = t(touch ? 'lb_swipe_hint' : 'lb_desktop_hint');
  lb.querySelector('.lb-track').innerHTML = lbItems.map(item => `
    <div class="lb-slide">
      ${item.type === 'video'
        ? `<video class="lb-media" src="${escapeHtml(item.url)}#t=0.1" controls playsinline preload="metadata"></video>`
        : `<img class="lb-media" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}">`}
    </div>`).join('');
  lb.querySelector('.lb-dots').innerHTML = lbItems.length > 1
    ? lbItems.map((_, i) => `<button type="button" aria-label="${i + 1} / ${lbItems.length}" data-on-click="goToLightbox" data-arg="${i}"></button>`).join('')
    : '';
  lb.classList.toggle('single', lbItems.length < 2);
  lb.classList.remove('swiped');
  lb.classList.add('open');
  document.body.style.overflow = 'hidden';

  const track = lb.querySelector('.lb-track');
  track.scrollLeft = track.clientWidth * lbIndex;
  updateLightboxInfo();
}

function updateLightboxInfo() {
  const lb = document.getElementById('lightbox');
  const counter = lbItems.length > 1 ? ` · ${lbIndex + 1} / ${lbItems.length}` : '';
  lb.querySelector('.lb-caption').textContent = (lbItems[lbIndex] ? lbItems[lbIndex].name : '') + counter;
  lb.querySelectorAll('.lb-dots button').forEach((d, i) => d.classList.toggle('active', i === lbIndex));
  // only the visible slide's video may keep playing
  lb.querySelectorAll('.lb-slide').forEach((slide, i) => {
    const video = slide.querySelector('video');
    if (video && i !== lbIndex) video.pause();
  });
}

function goToLightbox(i) {
  const track = document.querySelector('#lightbox .lb-track');
  track.scrollTo({ left: track.clientWidth * i, behavior: 'smooth' });
}

function stepLightbox(dir) {
  if (lbItems.length < 2) return;
  goToLightbox((lbIndex + dir + lbItems.length) % lbItems.length);
}

function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  lb.querySelectorAll('video').forEach(v => v.pause());
  lb.classList.remove('open');
  document.body.style.overflow = '';
}

document.addEventListener('keydown', e => {
  const lb = document.getElementById('lightbox');
  if (!lb || !lb.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowLeft') stepLightbox(-1);
  else if (e.key === 'ArrowRight') stepLightbox(1);
});

async function loadProducts(category, gridId) {
  const grid = document.getElementById(gridId);
  if (!grid) return;

  grid.innerHTML = `<p class="products-status">${t('products_loading')}</p>`;

  const { data, error } = await sbLoad(() => sb
    .from('products')
    .select('*')
    .eq('category', category)
    .order('created_at', { ascending: false }));

  if (error) {
    grid.innerHTML = loadErrorHtml(error, () => loadProducts(category, gridId));
    console.error('loadProducts error:', error);
    return;
  }

  renderProductCards(data, gridId);
}

// buttons in the product cards and the photo viewer (js/actions.js)
onAction({
  openLightbox: el => openLightbox(el.dataset.arg),
  closeLightbox: () => closeLightbox(),
  goToLightbox: el => goToLightbox(Number(el.dataset.arg)),
  toggleProductMore: el => toggleProductMore(el),
});

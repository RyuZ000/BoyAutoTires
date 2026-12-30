
        // hero search: pick a category, then search that category's page with ?q=
        let heroCat = 'tires';
        const heroQ = document.getElementById('hero-q');
        document.querySelectorAll('#hero-cats button').forEach(btn => {
            btn.onclick = () => {
                heroCat = btn.dataset.cat;
                document.querySelectorAll('#hero-cats button').forEach(b => b.classList.toggle('active', b === btn));
                // tires get the size hint, wheels a brand / model hint, the rest the generic one
                const ph = heroCat === 'tires' ? 'search_placeholder' : heroCat === 'wheels' ? 'search_placeholder_wheels' : 'search_placeholder_generic';
                heroQ.setAttribute('data-i18n-placeholder', ph);
                heroQ.placeholder = t(ph);
                heroQ.focus();
            };
        });
        // the 265/60/R18 auto-format only applies while "tires" is selected
        attachTireSizeMask(heroQ, () => heroCat === 'tires');

        function heroSearch(e) {
            e.preventDefault();
            const q = heroQ.value.trim();
            const href = SITE_NAV.find(n => n.page === heroCat).href;
            location.href = href + (q ? '?q=' + encodeURIComponent(q) : '');
        }

        // 01 Products: products ticked "new" in admin come first (latest date added first),
        // then the rest in the same order as the category pages (sort_order).
        // "All" shows a few of each category (LATEST_PER_CAT); a chip shows that category's
        // first 8, and "See all" leads to that category's page
        const LATEST_LIMIT = 8;
        const LATEST_PER_CAT = { wheels: 2, tires: 2, shock: 2, brake: 1, other: 1 };
        const LATEST_CATS = Object.keys(LATEST_PER_CAT);
        let latestProducts = [];
        let latestCat = '';
        async function firstOf(cat, n) {
            const base = () => sb.from('products').select('*').eq('in_stock', true).eq('category', cat);
            // before supabase-add-is-new.sql has been run the "new" query fails: then only the shop order is used
            const fresh = await sbLoad(() => base().eq('is_new', true).order('created_at', { ascending: false }).limit(n));
            const picked = fresh.error ? [] : (fresh.data || []);
            if (picked.length >= n) return { data: picked, error: null };
            const pickedIds = new Set(picked.map(p => p.id));
            const rest = await sbLoad(() => base()
                .order('sort_order', { ascending: true, nullsFirst: false })
                .order('created_at', { ascending: false }).limit(n));
            if (rest.error) return rest;
            return { data: picked.concat((rest.data || []).filter(p => !pickedIds.has(p.id))).slice(0, n), error: null };
        }
        async function loadLatest() {
            const grid = document.getElementById('latest-grid');
            grid.innerHTML = `<p class="products-status">${t('products_loading')}</p>`;
            const cats = latestCat ? [latestCat] : LATEST_CATS;
            const results = await Promise.all(cats.map(c => firstOf(c, latestCat ? LATEST_LIMIT : LATEST_PER_CAT[c])));
            const failed = results.find(r => r.error);
            if (failed) {
                console.error('loadLatest error:', failed.error);
                grid.innerHTML = loadErrorHtml(failed.error, () => loadLatest());
                return;
            }
            latestProducts = results.flatMap(r => r.data || []);
            renderProductCards(latestProducts, 'latest-grid', { link: true });
        }
        // "See all": every category link while "All" is chosen, only the chosen one otherwise
        function updateMoreLinks() {
            const more = document.getElementById('hm-more');
            more.classList.toggle('one', !!latestCat);
            more.querySelectorAll('.hm-lnk').forEach(a => a.classList.toggle('show', a.dataset.cat === latestCat));
        }
        document.querySelectorAll('#hm-chips .hm-chip').forEach(chip => {
            chip.onclick = () => {
                latestCat = chip.dataset.cat;
                document.querySelectorAll('#hm-chips .hm-chip').forEach(c => c.classList.toggle('on', c === chip));
                updateMoreLinks();
                loadLatest();
            };
        });
        // number of products per category next to each chip (hidden chip if a category is empty)
        async function loadCategoryCounts() {
            const { data, error } = await sb.from('products').select('category').eq('in_stock', true);
            if (error) { console.error('loadCategoryCounts error:', error); return; }
            const counts = {};
            (data || []).forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });
            document.querySelectorAll('#hm-chips .hm-chip[data-cat]').forEach(chip => {
                if (!chip.dataset.cat) return;
                const n = counts[chip.dataset.cat] || 0;
                chip.querySelector('b').textContent = n || '';
                chip.hidden = !n;
                const link = document.querySelector(`#hm-more .hm-lnk[data-cat="${chip.dataset.cat}"]`);
                if (link && !n) link.remove();
            });
        }

        // category cards show only product photos: they rotate through the cover photo
        // of every in-stock product in that category; with no product the card stays plain.
        const CAT_ROTATE_MS = 4000;
        async function rotateCategoryImages() {
            const { data, error } = await sb
                .from('products')
                .select('category, image_url, image_urls')
                .eq('in_stock', true)
                .order('created_at', { ascending: false });
            if (error) {
                console.error('rotateCategoryImages error:', error);
                return;
            }
            document.querySelectorAll('.hm-sv-img img[data-cat]').forEach((img, cardIndex) => {
                const photos = [];
                (data || []).forEach(p => {
                    const cover = cdnMedia(getProductImages(p)[0]);
                    if (p.category === img.dataset.cat && cover && !photos.includes(cover)) photos.push(cover);
                });
                if (!photos.length) return;
                img.src = photos[0];
                img.hidden = false;
                if (photos.length < 2) return;

                let i = 0;
                const next = () => {
                    i = (i + 1) % photos.length;
                    const target = photos[i];
                    const pre = new Image();
                    pre.onload = () => {
                        img.classList.add('fading');
                        setTimeout(() => { img.src = target; img.classList.remove('fading'); }, 400);
                    };
                    pre.src = target;
                };
                // stagger the cards so they don't all change at the same moment
                setTimeout(() => setInterval(next, CAT_ROTATE_MS), cardIndex * 1000);
            });
        }

        // "Our work": the big slot plays every portfolio video one after another,
        // the 4 small slots cycle through the first 4 photos of each car album
        const GALLERY_PHOTOS_PER_ALBUM = 4;
        const GALLERY_ROTATE_MS = 3000;
        document.getElementById('gallery').addEventListener('click', e => {
            if (e.target.matches('video, img')) location.href = '/portfolio';
        });
        function playFallbackVideo() {
            const video = document.querySelector('#gallery video');
            video.src = 'Video Somza/Somza1.mp4';
            video.play().catch(() => {});
        }
        async function loadGallery() {
            const { data, error } = await sb
                .from('portfolio_items')
                .select('*')
                .order('created_at', { ascending: false });
            if (error) {
                console.error('loadGallery error:', error);
                playFallbackVideo();
                return;
            }
            const albums = groupPortfolio(data || []);
            const videos = albums.flatMap(a => a.videos).map(v => cdnMedia(v.url));
            const photos = albums.flatMap(a => a.photos.slice(0, GALLERY_PHOTOS_PER_ALBUM)).map(p => cdnThumb(p.url));
            const gallery = document.getElementById('gallery');

            if (!videos.length) playFallbackVideo();
            if (videos.length) {
                const video = gallery.querySelector('video');
                let v = 0;
                video.loop = videos.length === 1;
                video.src = videos[0];
                video.play().catch(() => {});
                video.addEventListener('ended', () => {
                    v = (v + 1) % videos.length;
                    video.src = videos[v];
                    video.play().catch(() => {});
                });
            }

            if (photos.length) {
                const slots = [...gallery.querySelectorAll('img')];
                slots.forEach((img, i) => {
                    if (photos[i]) img.src = photos[i];
                    else img.remove(); // fewer than 4 photos: no leftover stock photos
                });
                if (photos.length <= slots.length) return;

                // swap one slot at a time with the next photo in the list
                let next = slots.length;
                let slot = 0;
                setInterval(() => {
                    const img = slots[slot];
                    const target = photos[next];
                    slot = (slot + 1) % slots.length;
                    next = (next + 1) % photos.length;
                    const pre = new Image();
                    pre.onload = () => {
                        img.classList.add('fading');
                        setTimeout(() => { img.src = target; img.classList.remove('fading'); }, 400);
                    };
                    pre.src = target;
                }, GALLERY_ROTATE_MS);
            }
        }

        function onLanguageChange() {
            if (latestProducts.length) renderProductCards(latestProducts, 'latest-grid', { link: true });
        }

        document.addEventListener('DOMContentLoaded', () => {
            loadLatest();
            loadCategoryCounts();
            rotateCategoryImages();
            // the video is a few MB: fetch it only when the visitor is about to reach the gallery
            const seen = new IntersectionObserver(entries => {
                if (!entries.some(e => e.isIntersecting)) return;
                seen.disconnect();
                loadGallery();
            }, { rootMargin: '600px' });
            seen.observe(document.getElementById('gallery'));
        });
        // hero photos 2-4 show from second 5 on, so they wait until the page has loaded
        window.addEventListener('load', () => {
            document.querySelectorAll('.hm-slide[data-src]').forEach(img => { img.src = img.dataset.src; img.removeAttribute('data-src'); });
        });

onAction({ heroSearch: (el, e) => heroSearch(e) });


        // portfolio_items rows (added in the admin page), shown as one album per car (js/portfolio.js)
        const PF_TABS = [
            { type: 'all', key: 'pf_tab_all' },
            { type: 'photo', key: 'pf_tab_photo' },
            { type: 'video', key: 'pf_tab_video' },
        ];
        let pfItems = [];
        let pfType = 'all';
        let pfLoaded = false;
        const pfSearch = document.getElementById('pf-search');

        // albums matching the search, each limited to the selected tab's media type
        function visibleAlbums(type) {
            return groupPortfolio(pfItems)
                .filter(a => textMatches(a.name, pfSearch.value))
                .map(a => {
                    const items = type === 'photo' ? a.photos : type === 'video' ? a.videos : a.items;
                    return { ...a, items, cover: items[0] };
                })
                .filter(a => a.items.length);
        }

        function renderPortfolio() {
            document.getElementById('pf-tabs').innerHTML = PF_TABS.map(tab =>
                `<button type="button" class="cat-chip ${tab.type === pfType ? 'active' : ''}" data-on-click="setPfType" data-arg="${tab.type}">${t(tab.key)} <span class="pf-count">${visibleAlbums(tab.type).length}</span></button>`
            ).join('');

            const grid = document.getElementById('pf-grid');
            if (!pfLoaded) {
                // keep the albums worker.js already put in the page
                if (!grid.querySelector('.pf-card')) grid.innerHTML = `<p class="products-status">${t('products_loading')}</p>`;
                return;
            }
            const albums = visibleAlbums(pfType);
            if (!albums.length) {
                grid.innerHTML = `<p class="products-status">${t(pfItems.length ? 'pf_no_match' : 'pf_empty')}</p>`;
                return;
            }

            setCards(grid, albums.map((a, n) => {
                const name = a.name || t('pf_no_name');
                // the lightbox (js/products.js) pages through the album's photos and videos
                galleryData['pf' + n] = {
                    name,
                    images: a.items.map(i => i.url),
                    types: a.items.map(i => i.media_type),
                };
                const photos = a.items.filter(i => i.media_type === 'photo').length;
                const videos = a.items.length - photos;
                const cover = a.cover.media_type === 'video'
                    ? `<video src="${escapeHtml(cdnMedia(a.cover.url))}#t=0.1" muted playsinline preload="metadata"></video><span class="pf-play">▶︎</span>`
                    : `<img ${photoSrc(cdnThumb(a.cover.url), n)} alt="${escapeHtml(name)}">`;
                return `<figure class="pf-card">
                    <button type="button" class="pf-photo" data-on-click="openLightbox" data-arg="pf${n}" aria-label="${escapeHtml(name)}">
                        ${cover}
                        <span class="pf-badges">
                            ${photos ? `<span>${icon('camera')}${photos}</span>` : ''}
                            ${videos ? `<span>${icon('video')}${videos}</span>` : ''}
                        </span>
                    </button>
                    <figcaption class="pf-caption">${escapeHtml(name)}</figcaption>
                </figure>`;
            }).join(''));
            loadPhotosNearScreen(grid);
        }

        function setPfType(type) {
            pfType = type;
            renderPortfolio();
        }

        async function loadPortfolio() {
            renderPortfolio();
            loadPhotosNearScreen(document);
            const { data, error } = await sbLoad(() => sb
                .from('portfolio_items')
                .select('*')
                .order('created_at', { ascending: false }));
            if (error) {
                console.error('loadPortfolio error:', error);
                if (document.querySelector('.pf-card')) return; // keep worker.js's copy
                document.getElementById('pf-grid').innerHTML = loadErrorHtml(error, () => loadPortfolio());
                return;
            }
            pfItems = data || [];
            pfLoaded = true;
            renderPortfolio();
        }

        pfSearch.addEventListener('input', renderPortfolio);
        window.onLanguageChange = renderPortfolio;
        document.addEventListener('DOMContentLoaded', loadPortfolio);

onAction({ setPfType: el => setPfType(el.dataset.arg) });

    const CATEGORIES = [
        { cat: 'tires',  key: 'tab_tires',  icon: icon('tire') },
        { cat: 'wheels', key: 'tab_wheels', icon: icon('wheel') },
        { cat: 'shock',  key: 'tab_shock',  icon: icon('spring') },
        { cat: 'brake',  key: 'tab_brake',  icon: icon('brake') },
        { cat: 'other',  key: 'tab_other',  icon: icon('box') },
    ];
    const IMAGE_BUCKET = 'product-images';

    let currentCategory = 'tires';
    let products = [];        // every product, all categories
    // Images in the form, in display order. Each item is either
    // { url } (already in Storage) or { file, preview } (not uploaded yet).
    let formImages = [];

    function escHtml(str) {
        const div = document.createElement('div');
        div.textContent = str ?? '';
        return div.innerHTML;
    }

    // wheels: "Series · Model" (same as js/products.js)
    function wheelLine(p) {
        return [p.series, p.model].filter(Boolean).join(' · ');
    }

    // older rows only have image_url; newer rows have image_urls
    function getProductImages(p) {
        if (p.image_urls && p.image_urls.length) return p.image_urls;
        return p.image_url ? [p.image_url] : [];
    }

    function categoryInfo(cat) {
        return CATEGORIES.find(c => c.cat === cat);
    }

    // ---- Toast ----
    let toastTimer;
    function showToast(msg, type) {
        const el = document.getElementById('toast');
        el.textContent = msg;
        el.className = 'toast show' + (type === 'error' ? ' error' : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), type === 'error' ? 5000 : 2500);
    }

    // ---- Show / hide password ----
    function togglePassword() {
        const input = document.getElementById('login-password');
        input.type = input.type === 'password' ? 'text' : 'password';
        updatePasswordToggleUI();
        input.focus();
    }

    function updatePasswordToggleUI() {
        const input = document.getElementById('login-password');
        const btn = document.getElementById('password-toggle');
        const hidden = input.type === 'password';
        btn.innerHTML = icon(hidden ? 'eye' : 'eyeOff');
        btn.title = t(hidden ? 'pw_show' : 'pw_hide');
        btn.setAttribute('aria-label', btn.title);
    }

    // ---- Auth gate ----
    async function checkAccess() {
        const isLoggedIn = await initAuthUI();
        document.getElementById('login-view').hidden = isLoggedIn;
        document.getElementById('dashboard').hidden = !isLoggedIn;
        if (isLoggedIn) {
            refreshList();
            refreshPortfolio();
            refreshPosts();
            loadStoreSwitch();
            startOnlineCount();
        }
        else {
            showLoginCheck();
            document.getElementById('login-email').focus();
        }
    }

    // ---- People on the website now (worker.js /api/online; staff are not counted) ----
    let onlineTimer = null;
    async function loadOnlineCount() {
        if (document.visibilityState !== 'visible') return;
        const el = document.getElementById('online-count');
        try {
            const { data } = await sb.auth.getSession();
            const res = await fetch('/api/online', { headers: { Authorization: `Bearer ${data.session?.access_token || ''}` } });
            if (!res.ok) throw new Error(res.status);
            el.textContent = (await res.json()).count;
        } catch (err) {
            console.error('loadOnlineCount error:', err);
            el.textContent = '–';
        }
    }
    function startOnlineCount() {
        loadOnlineCount();
        if (onlineTimer) return;
        onlineTimer = setInterval(loadOnlineCount, 20000);
        document.addEventListener('visibilitychange', loadOnlineCount);
    }

    // ---- Shop open/closed switch (js/store-status.js) ----
    let storeSetting = null;

    async function loadStoreSwitch() {
        storeSetting = await fetchStoreSetting();
        renderStoreSwitch();
    }

    function renderStoreSwitch() {
        const status = getStoreStatus(storeSetting);
        // a forced mode from an earlier day has expired, so it shows as auto
        const mode = status.manual ? storeSetting.mode : 'auto';
        document.getElementById('store-modes').innerHTML = ['auto', 'open', 'closed'].map(m =>
            `<button type="button" class="store-mode ${m === mode ? 'active' : ''}" data-on-click="setStoreMode" data-arg="${m}">${m === 'auto' ? icon('clock') : `<span class="sdot ${m}"></span>`}<span>${t('store_mode_' + m)}</span></button>`
        ).join('');
        const note = status.manual ? t('store_manual_note') : `${t('store_by_hours')} ${storeHoursText()}`;
        document.getElementById('store-now').innerHTML =
            `${t('store_now_label')} <b class="${status.open ? 'open' : 'closed'}">${t(status.open ? 'store_open_now' : 'store_closed_now')}</b> (${escHtml(note)})`;
    }

    async function setStoreMode(mode) {
        document.querySelectorAll('.store-mode').forEach(b => b.disabled = true);
        const { error } = await saveStoreMode(mode);
        if (error) {
            console.error(error);
            showToast(t('store_save_error') + error.message, 'error');
        } else {
            showToast(t('toast_store_saved'));
        }
        await loadStoreSwitch();
    }

    async function handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const errEl = document.getElementById('login-error');
        const btn = document.getElementById('login-btn');
        errEl.textContent = '';

        if (!email || !password) {
            errEl.textContent = t('login_error_empty');
            return;
        }

        btn.disabled = true;
        btn.textContent = t('login_loading');
        const captchaToken = await getLoginToken(); // robot check, js/turnstile.js
        const { error } = await sb.auth.signInWithPassword({ email, password, options: { captchaToken } });
        resetLoginCheck();
        btn.disabled = false;
        btn.textContent = t('btn_login');

        if (error) {
            errEl.textContent = t(isLoginCheckError(error) ? 'login_error_check' : 'login_error_failed');
            return;
        }
        checkAccess();
    }

    // ---- Category tabs ----
    function renderTabs() {
        const tabs = [
            ...CATEGORIES.map(c => ({ ...c, count: products.filter(p => p.category === c.cat).length })),
            { cat: 'portfolio', key: 'tab_portfolio', icon: icon('trophy'), count: groupPortfolio(portfolioItems).length },
            ...Object.entries(POST_TYPES).map(([cat, p]) => ({ cat, key: p.tab, icon: p.icon, count: posts.filter(x => x.type === cat).length })),
        ];
        document.getElementById('cat-tabs').innerHTML = tabs.map(c => `
                <button type="button" class="cat-tab ${c.cat === currentCategory ? 'active' : ''}" data-on-click="switchTab" data-arg="${c.cat}">
                    <span class="icon">${c.icon}</span>
                    <span>${t(c.key)}</span>
                    <span class="count">${c.count}</span>
                </button>`).join('');
    }

    function switchTab(cat) {
        currentCategory = cat;
        const isPortfolio = cat === 'portfolio';
        const isPost = !!POST_TYPES[cat];
        document.getElementById('products-view').hidden = isPortfolio || isPost;
        document.getElementById('portfolio-view').hidden = !isPortfolio;
        document.getElementById('posts-view').hidden = !isPost;
        const addBtn = document.getElementById('add-product-btn');
        addBtn.setAttribute('data-i18n', isPortfolio ? 'pf_add_title' : isPost ? POST_TYPES[cat].add : 'btn_add');
        addBtn.textContent = t(addBtn.getAttribute('data-i18n'));
        document.getElementById('list-search').value = '';
        document.getElementById('post-search').value = '';
        renderTabs();
        if (isPortfolio) renderPortfolioAdmin();
        else if (isPost) renderPostsAdmin();
        else renderList();
    }

    // the "＋ Add" button at the top adds to whichever tab is open
    function openAddForCurrentTab() {
        if (currentCategory === 'portfolio') openPortfolioForm();
        else if (POST_TYPES[currentCategory]) openPostForm();
        else openAddForm();
    }

    // ---- Promotions / blog (table posts, js/posts.js): a list + drawer like products ----
    const POST_TYPES = {
        promo: { tab: 'tab_promo', icon: icon('tag'), add: 'post_add_promo', titlePh: 'post_title_ph_promo' },
        blog:  { tab: 'tab_blog',  icon: icon('file'), add: 'post_add_blog',  titlePh: 'post_title_ph_blog' },
    };
    let posts = [];
    let postsError = false;
    let postEditId = null;
    let postFormImages = []; // in display order: { url } saved, or { file, preview } new

    async function refreshPosts() {
        const { data, error } = await sb.from('posts').select('*');
        if (error) console.error(error);
        postsError = !!error;
        posts = data || [];
        renderTabs();
        if (POST_TYPES[currentCategory]) renderPostsAdmin();
    }

    function typePosts() {
        return sortPosts(posts.filter(p => p.type === currentCategory));
    }

    function renderPostsAdmin() {
        const all = typePosts();
        const query = document.getElementById('post-search').value.trim();
        const list = all.filter(p => [p.title, p.body, p.title_en, p.body_en].some(v => textMatches(v, query)));
        const statusEl = document.getElementById('post-status');
        document.getElementById('post-count').textContent = `${list.length} ${t('list_count_suffix')}`;
        statusEl.textContent = t(postsError ? 'post_load_error' : all.length ? 'list_no_match' : 'post_empty_admin');
        statusEl.hidden = !postsError && list.length > 0;
        const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        document.getElementById('post-list-drag-hint').textContent = t(query ? 'post_drag_search' : touch ? 'post_drag_hint' : 'post_drag_hint_mouse');

        document.getElementById('post-list').innerHTML = list.map(p => {
            const images = p.image_urls || [];
            return `
            <div class="product-row ${postIsLive(p) ? '' : 'out'}" data-id="${p.id}">
                <div class="thumb">
                    ${images.length
                        ? `<img src="${escHtml(cdnThumb(images[0]))}" alt="" loading="lazy">
                           ${images.length > 1 ? `<span class="img-count">${icon('camera')}${images.length}</span>` : ''}`
                        : escHtml(t('no_image'))}
                </div>
                <div class="info">
                    <h4 title="${escHtml(p.title)}">${escHtml(p.title)}</h4>
                    <div class="meta">
                        <span>${icon('calendar')}${formatPostDate(p.created_at)}</span>
                        ${p.ends_on ? `<span>${icon('clock')}${t('post_until')} ${formatPostDate(p.ends_on)}</span>` : ''}
                    </div>
                </div>
                ${postIsLive(p) ? '<span></span>' : `<span class="post-expired">${t('post_expired')}</span>`}
                <div class="row-actions">
                    <button type="button" class="btn-sm" data-on-click="openPostForm" data-arg="${p.id}">${icon('pencil')}<span>${t('btn_edit')}</span></button>
                    <button type="button" class="btn-sm danger" data-on-click="deletePost" data-arg="${p.id}">${icon('trash')}<span>${t('btn_delete')}</span></button>
                </div>
            </div>`;
        }).join('');
    }

    function openPostForm(id = null) {
        const p = id ? posts.find(x => x.id === id) : null;
        postEditId = p ? p.id : null;
        postFormImages.forEach(img => img.preview && URL.revokeObjectURL(img.preview));
        postFormImages = p ? (p.image_urls || []).map(url => ({ url })) : [];
        document.getElementById('post-title').value = p ? p.title : '';
        document.getElementById('post-body').value = p ? p.body || '' : '';
        document.getElementById('post-title-en').value = p ? p.title_en || '' : '';
        document.getElementById('post-body-en').value = p ? p.body_en || '' : '';
        document.getElementById('post-translate-status').textContent = '';
        document.getElementById('post-ends').value = p ? p.ends_on || '' : '';
        document.getElementById('post-form-error').textContent = '';
        document.getElementById('post-upload-status').textContent = '';
        updatePostFormText();
        renderPostForm();
        document.getElementById('post-drawer').hidden = false;
        document.body.style.overflow = 'hidden';
        setTimeout(() => document.getElementById('post-title').focus(), 50);
    }

    function closePostForm() {
        document.getElementById('post-drawer').hidden = true;
        document.body.style.overflow = '';
    }

    function updatePostFormText() {
        const type = POST_TYPES[currentCategory];
        if (!type) return;
        document.getElementById('post-form-cat').innerHTML = `${type.icon}<span>${t(type.tab)}</span>`;
        document.getElementById('post-form-title').textContent = t(postEditId ? 'post_form_edit' : type.add);
        document.getElementById('post-title').placeholder = t(type.titlePh);
        // only promotions have an end date
        document.getElementById('post-ends-field').hidden = currentCategory !== 'promo';
    }

    function renderPostForm() {
        document.getElementById('post-grid-edit').innerHTML = postFormImages.map((img, i) => `
            <div class="image-thumb ${i === 0 ? 'cover' : ''}">
                <img src="${escHtml(img.url ? cdnThumb(img.url) : img.preview)}" alt="">
                <button type="button" class="remove-img" title="${t('image_remove')}" aria-label="${t('image_remove')}" data-on-click="removePostImage" data-arg="${i}">×</button>
                ${i === 0 ? `<div class="cover-tag">★ ${t('image_cover')}</div>` : ''}
            </div>`).join('');
        document.getElementById('post-drag-hint').textContent = postFormImages.length ? dragHint() : '';
    }

    function addPostImages(files) {
        for (const file of files) {
            if (!file.type.startsWith('image/')) continue;
            postFormImages.push({ file, preview: URL.createObjectURL(file) });
        }
        renderPostForm();
    }

    function removePostImage(index) {
        if (!confirm(t('image_confirm_remove'))) return;
        const [removed] = postFormImages.splice(index, 1);
        if (removed && removed.preview) URL.revokeObjectURL(removed.preview);
        renderPostForm();
    }

    // a new post is placed first
    function topPostOrder() {
        const orders = typePosts().map(p => p.sort_order).filter(n => n != null);
        return orders.length ? Math.min(...orders) - 1 : 0;
    }

    // "Translate" button: sends the Thai title + text to /api/translate (worker.js, Workers AI)
    // and fills the English fields; staff can fix the wording before saving
    async function translateTexts(texts) {
        const { data } = await sb.auth.getSession();
        const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
            body: JSON.stringify({ texts }),
        });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error || res.status);
        return out.texts;
    }

    async function translatePost() {
        const btn = document.getElementById('post-translate-btn');
        const statusEl = document.getElementById('post-translate-status');
        const th = [document.getElementById('post-title').value.trim(), document.getElementById('post-body').value.trim()];
        if (!th[0] && !th[1]) { statusEl.textContent = t('post_translate_empty'); return; }
        btn.disabled = true;
        statusEl.textContent = t('post_translating');
        try {
            const en = await translateTexts(th);
            if (th[0]) document.getElementById('post-title-en').value = en[0];
            if (th[1]) document.getElementById('post-body-en').value = en[1];
            statusEl.textContent = t('post_translate_done');
        } catch (err) {
            console.error(err);
            statusEl.textContent = t('post_translate_error') + err.message;
        } finally {
            btn.disabled = false;
        }
    }

    // same button for the product description
    async function translateProduct() {
        const btn = document.getElementById('prod-translate-btn');
        const statusEl = document.getElementById('prod-translate-status');
        const th = document.getElementById('f-desc').value.trim();
        if (!th) { statusEl.textContent = t('prod_translate_empty'); return; }
        btn.disabled = true;
        statusEl.textContent = t('post_translating');
        try {
            document.getElementById('f-desc-en').value = (await translateTexts([th]))[0];
            statusEl.textContent = t('post_translate_done');
        } catch (err) {
            console.error(err);
            statusEl.textContent = t('post_translate_error') + err.message;
        } finally {
            btn.disabled = false;
        }
    }

    async function savePost(e) {
        e.preventDefault();
        const errEl = document.getElementById('post-form-error');
        const statusEl = document.getElementById('post-upload-status');
        const btn = document.getElementById('post-save-btn');
        const title = document.getElementById('post-title').value.trim();
        errEl.textContent = '';
        if (!title) {
            errEl.textContent = t('post_title_required');
            document.getElementById('post-title').focus();
            return;
        }

        btn.disabled = true;
        btn.textContent = t('btn_saving');
        try {
            // upload new photos (a photo keeps its url, so a retry won't upload it twice)
            const pending = postFormImages.filter(img => img.file);
            for (const [n, img] of pending.entries()) {
                statusEl.textContent = `${t('upload_uploading')} (${n + 1}/${pending.length})`;
                const file = await compressImageFile(img.file);
                const ext = file.name.split('.').pop();
                const path = `${currentCategory}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
                // every upload gets a new name, so browsers may keep it for a year
                const { error } = await sb.storage.from(IMAGE_BUCKET).upload(path, file, { cacheControl: '31536000' });
                if (error) throw error;
                await uploadThumb(IMAGE_BUCKET, path, file);
                URL.revokeObjectURL(img.preview);
                img.url = sb.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
                delete img.file;
                delete img.preview;
            }
            statusEl.textContent = '';

            const payload = {
                type: currentCategory,
                title,
                body: document.getElementById('post-body').value.trim() || null,
                title_en: document.getElementById('post-title-en').value.trim() || null,
                body_en: document.getElementById('post-body-en').value.trim() || null,
                image_urls: postFormImages.map(img => img.url),
                ends_on: currentCategory === 'promo' ? document.getElementById('post-ends').value || null : null,
            };
            const { error } = postEditId
                ? await sb.from('posts').update(payload).eq('id', postEditId)
                : await sb.from('posts').insert({ ...payload, sort_order: topPostOrder() });
            if (error) throw error;

            closePostForm();
            showToast(t('toast_saved'));
            refreshPosts();
        } catch (err) {
            console.error(err);
            errEl.textContent = t('save_error') + err.message;
        } finally {
            btn.disabled = false;
            btn.textContent = t('btn_save');
        }
    }

    async function deletePost(id) {
        const p = posts.find(x => x.id === id);
        if (!p || !confirm(`${t('post_confirm_delete')}\n\n${p.title}`)) return;
        const { error } = await sb.from('posts').delete().eq('id', id);
        if (error) {
            showToast(t('delete_error') + error.message, 'error');
            return;
        }
        showToast(t('toast_deleted'));
        refreshPosts();
    }

    // press-and-hold (touch) or drag (mouse) a row; saves the order shown on the website
    async function savePostOrder() {
        const ids = [...document.querySelectorAll('#post-list .product-row')].map(r => r.dataset.id);
        const changes = ids
            .map((id, sort_order) => ({ p: posts.find(x => x.id === id), sort_order }))
            .filter(c => c.p && c.p.sort_order !== c.sort_order);
        if (!changes.length) return;
        const results = await Promise.all(changes.map(c =>
            sb.from('posts').update({ sort_order: c.sort_order }).eq('id', c.p.id)));
        const failed = results.find(r => r.error);
        if (failed) showToast(t('save_error') + failed.error.message, 'error');
        else showToast(t('toast_order_saved'));
        refreshPosts();
    }

    // ---- Portfolio (ผลงาน): one row per car, edited in a drawer like products ----
    const PORTFOLIO_BUCKET = 'portfolio';
    const PORTFOLIO_MAX_BYTES = 50 * 1024 * 1024; // bucket limit (supabase-add-portfolio.sql)
    // every visitor who opens a video downloads it, and the free plan allows 5 GB of egress a month
    const PORTFOLIO_VIDEO_MAX_BYTES = 20 * 1024 * 1024;
    let portfolioItems = [];
    let pfEditKey = null;   // album being edited, null when adding
    let pfFormItems = [];   // in display order: { id, url, type } saved, or { file, preview, type } new

    async function refreshPortfolio() {
        const { data, error } = await sb
            .from('portfolio_items')
            .select('*')
            .order('created_at', { ascending: false });
        const statusEl = document.getElementById('pf-status');
        if (error) {
            console.error(error);
            statusEl.textContent = t('pf_load_error');
            statusEl.hidden = false;
            return;
        }
        portfolioItems = data || [];
        renderTabs();
        renderPortfolioAdmin();
    }

    function findAlbum(key) {
        return groupPortfolio(portfolioItems).find(a => a.key === key);
    }

    function mediaThumb(url, type) {
        return type === 'video'
            ? `<video src="${escHtml(cdnMedia(url))}#t=0.1" muted playsinline preload="metadata"></video>`
            : `<img src="${escHtml(cdnThumb(url))}" alt="" loading="lazy">`;
    }

    function renderPortfolioAdmin() {
        const all = groupPortfolio(portfolioItems);
        const albums = all.filter(a => textMatches(a.name, document.getElementById('pf-admin-search').value));
        const statusEl = document.getElementById('pf-status');
        document.getElementById('pf-count').textContent = `${albums.length} ${t('pf_count_suffix')}`;
        statusEl.textContent = t(all.length ? 'list_no_match' : 'pf_empty_admin');
        statusEl.hidden = albums.length > 0;
        const searching = !!document.getElementById('pf-admin-search').value.trim();
        document.getElementById('pf-list-drag-hint').textContent =
            searching ? t('list_drag_search') : listDragHint();

        document.getElementById('pf-list').innerHTML = albums.map(a => `
            <div class="product-row" data-key="${a.key}">
                <div class="thumb">
                    ${mediaThumb(a.cover.url, a.cover.media_type)}
                    ${a.items.length > 1 ? `<span class="img-count">${a.items.length}</span>` : ''}
                </div>
                <div class="info">
                    <h4 title="${escHtml(a.name)}">${escHtml(a.name || t('pf_no_name'))}</h4>
                    <div class="meta">
                        ${a.photos.length ? `<span>${icon('camera')}${a.photos.length}</span>` : ''}
                        ${a.videos.length ? `<span>${icon('video')}${a.videos.length}</span>` : ''}
                    </div>
                </div>
                <span></span>
                <div class="row-actions">
                    <button type="button" class="btn-sm" data-on-click="openPortfolioForm" data-arg="${a.key}">${icon('pencil')}<span>${t('btn_edit')}</span></button>
                    <button type="button" class="btn-sm danger" data-on-click="deletePortfolioAlbum" data-arg="${a.key}">${icon('trash')}<span>${t('btn_delete')}</span></button>
                </div>
            </div>`).join('');
    }

    function openPortfolioForm(key = null) {
        const album = key ? findAlbum(key) : null;
        pfEditKey = album ? album.key : null;
        pfFormItems.forEach(i => i.preview && URL.revokeObjectURL(i.preview));
        pfFormItems = album ? album.items.map(i => ({ id: i.id, url: i.url, type: i.media_type })) : [];
        document.getElementById('pf-car').value = album ? album.name : '';
        document.getElementById('pf-form-title').textContent = t(album ? 'pf_form_edit' : 'pf_add_title');
        document.getElementById('pf-form-error').textContent = '';
        document.getElementById('pf-upload-status').textContent = '';
        renderPortfolioForm();
        document.getElementById('pf-drawer').hidden = false;
        document.body.style.overflow = 'hidden';
        setTimeout(() => document.getElementById('pf-car').focus(), 50);
    }

    function closePortfolioForm() {
        document.getElementById('pf-drawer').hidden = true;
        document.body.style.overflow = '';
    }

    function renderPortfolioForm() {
        document.getElementById('pf-grid-edit').innerHTML = pfFormItems.map((item, i) => `
            <div class="image-thumb ${i === 0 ? 'cover' : ''}">
                ${mediaThumb(item.url || item.preview, item.type)}
                ${item.type === 'video' ? `<span class="pf-type-tag">${icon('video')}</span>` : ''}
                <button type="button" class="remove-img" aria-label="${t('image_remove')}" data-on-click="removePortfolioFormItem" data-arg="${i}">×</button>
                ${i === 0 ? `<div class="cover-tag">★ ${t('image_cover')}</div>` : ''}
            </div>`).join('');
        document.getElementById('pf-drag-hint').textContent = pfFormItems.length ? dragHint() : '';
    }

    function addPortfolioFiles(files) {
        for (const file of files) {
            const type = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'photo' : null;
            if (!type) continue;
            if (file.size > PORTFOLIO_MAX_BYTES) {
                showToast(`${t('pf_too_big')} (${file.name})`, 'error');
                continue;
            }
            if (type === 'video' && file.size > PORTFOLIO_VIDEO_MAX_BYTES) {
                showToast(`${t('pf_video_too_big')} (${file.name})`, 'error');
                continue;
            }
            pfFormItems.push({ file, type, preview: URL.createObjectURL(file) });
        }
        renderPortfolioForm();
    }

    function removePortfolioFormItem(index) {
        if (!confirm(t('image_confirm_remove'))) return;
        const [removed] = pfFormItems.splice(index, 1);
        if (removed && removed.preview) URL.revokeObjectURL(removed.preview);
        renderPortfolioForm();
    }

    // uploaded files live in the bucket; the original shop photos are site files and stay
    async function removePortfolioFiles(urls) {
        const marker = `/storage/v1/object/public/${PORTFOLIO_BUCKET}/`;
        const paths = urls
            .filter(url => url.includes(marker))
            .map(url => decodeURIComponent(url.slice(url.indexOf(marker) + marker.length)));
        // each photo's small copy goes too (asking to remove a missing one is harmless)
        if (paths.length) await sb.storage.from(PORTFOLIO_BUCKET).remove([...paths, ...paths.map(thumbPath)]);
    }

    async function savePortfolio(e) {
        e.preventDefault();
        const errEl = document.getElementById('pf-form-error');
        const statusEl = document.getElementById('pf-upload-status');
        const btn = document.getElementById('pf-save-btn');
        const car_name = document.getElementById('pf-car').value.trim();
        errEl.textContent = '';
        if (!car_name) {
            errEl.textContent = t('pf_car_required');
            document.getElementById('pf-car').focus();
            return;
        }
        if (!pfFormItems.length) {
            errEl.textContent = t('pf_files_required');
            return;
        }

        btn.disabled = true;
        btn.textContent = t('btn_saving');
        try {
            // 1. upload new files (an item keeps its url, so a retry won't upload it twice)
            const pending = pfFormItems.filter(i => i.file);
            for (const [n, item] of pending.entries()) {
                statusEl.textContent = `${t('upload_uploading')} (${n + 1}/${pending.length})`;
                const file = item.type === 'photo' ? await compressImageFile(item.file) : item.file;
                const ext = file.name.split('.').pop();
                const path = `${item.type}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
                // every upload gets a new name, so browsers may keep it for a year
                const { error } = await sb.storage.from(PORTFOLIO_BUCKET).upload(path, file, { cacheControl: '31536000' });
                if (error) throw error;
                if (item.type === 'photo') await uploadThumb(PORTFOLIO_BUCKET, path, file);
                URL.revokeObjectURL(item.preview);
                item.url = sb.storage.from(PORTFOLIO_BUCKET).getPublicUrl(path).data.publicUrl;
                delete item.file;
                delete item.preview;
            }
            statusEl.textContent = '';

            // 2. files removed in the form
            const album = pfEditKey ? findAlbum(pfEditKey) : null;
            const album_order = album && album.order != null ? album.order : topAlbumOrder();
            const keptIds = new Set(pfFormItems.map(i => i.id).filter(Boolean));
            const removed = album ? album.items.filter(i => !keptIds.has(i.id)) : [];
            if (removed.length) {
                const { error } = await sb.from('portfolio_items').delete().in('id', removed.map(i => i.id));
                if (error) throw error;
                await removePortfolioFiles(removed.map(i => i.url));
            }

            // 3. save name + position of every file (new ones get inserted)
            for (const [sort_order, item] of pfFormItems.entries()) {
                const { data, error } = item.id
                    ? await sb.from('portfolio_items').update({ car_name, sort_order, album_order }).eq('id', item.id).select('id')
                    : await sb.from('portfolio_items').insert({ media_type: item.type, url: item.url, car_name, sort_order, album_order }).select('id');
                if (error) throw error;
                item.id = data[0].id;
            }

            closePortfolioForm();
            showToast(t('toast_saved'));
            refreshPortfolio();
        } catch (err) {
            console.error(err);
            errEl.textContent = t('save_error') + err.message;
        } finally {
            btn.disabled = false;
            btn.textContent = t('btn_save');
        }
    }

    // a new car is placed first on the portfolio page
    function topAlbumOrder() {
        const orders = groupPortfolio(portfolioItems).map(x => x.order).filter(n => n != null);
        return orders.length ? Math.min(...orders) - 1 : 0;
    }

    // after dragging a car row: every file of a car gets that car's position
    async function savePortfolioOrder() {
        const keys = [...document.querySelectorAll('#pf-list .product-row')].map(r => r.dataset.key);
        const albums = groupPortfolio(portfolioItems);
        const changes = keys
            .map((key, order) => ({ album: albums.find(x => x.key === key), order }))
            .filter(c => c.album && c.album.order !== c.order);
        if (!changes.length) return;
        const results = await Promise.all(changes.map(c =>
            sb.from('portfolio_items').update({ album_order: c.order }).in('id', c.album.items.map(i => i.id))));
        const failed = results.find(r => r.error);
        if (failed) showToast(t('save_error') + failed.error.message, 'error');
        else showToast(t('toast_order_saved'));
        refreshPortfolio();
    }

    async function deletePortfolioAlbum(key) {
        const album = findAlbum(key);
        if (!album || !confirm(`${t('pf_confirm_delete')}\n\n${album.name || t('pf_no_name')}`)) return;
        const { error } = await sb.from('portfolio_items').delete().in('id', album.items.map(i => i.id));
        if (error) {
            showToast(t('delete_error') + error.message, 'error');
            return;
        }
        await removePortfolioFiles(album.items.map(i => i.url));
        showToast(t('toast_deleted'));
        refreshPortfolio();
    }

    // ---- List ----
    async function refreshList() {
        const statusEl = document.getElementById('list-status');
        if (!products.length) {
            statusEl.textContent = t('list_loading');
            statusEl.hidden = false;
        }

        const { data, error } = await sb
            .from('products')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            statusEl.textContent = t('list_error');
            statusEl.hidden = false;
            console.error(error);
            return;
        }

        products = data || [];
        renderTabs();
        renderList();
    }

    // same matching as the shop pages (js/products.js productMatches): ignores case and spaces
    // (js/search.js), every word may sit in a different field ("toyo 18"), and a query of only
    // digits finds the size's digits: "2656518" or "26565" finds "265/65R18"
    function adminMatches(p, query) {
        if (!query) return true;
        const text = [p.name, p.model, p.series, p.color, p.size].filter(Boolean).join(' \n ');
        if (textMatches(text, query)) return true;
        if (query.split(/\s+/).every(word => textMatches(text, word))) return true;
        if (!/^[\d\s\/\-r.x]+$/.test(query)) return false;
        const digits = query.replace(/\D/g, '');
        return digits !== '' && (p.size || '').replace(/\D/g, '').includes(digits);
    }

    // products of the current tab in shop order (sort_order, set by dragging; newest first otherwise)
    function categoryProducts() {
        return products
            .filter(p => p.category === currentCategory)
            .sort((a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity)
                || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }

    function renderList() {
        const listEl = document.getElementById('product-list');
        const statusEl = document.getElementById('list-status');
        const countEl = document.getElementById('list-count');
        const query = document.getElementById('list-search').value.trim().toLowerCase();

        const inCategory = categoryProducts();
        const list = inCategory.filter(p => adminMatches(p, query));

        countEl.textContent = `${list.length} ${t('list_count_suffix')}`;
        // dragging only makes sense on the full list, not on search results
        document.getElementById('list-drag-hint').textContent =
            query ? t('list_drag_search') : listDragHint();

        if (list.length === 0) {
            listEl.innerHTML = '';
            statusEl.textContent = inCategory.length ? t('list_no_match') : t('list_empty');
            statusEl.hidden = false;
            return;
        }

        statusEl.hidden = true;
        listEl.innerHTML = list.map(p => {
            const images = getProductImages(p);
            const hasPrice = p.price !== null && p.price !== undefined && p.price !== '';
            return `
            <div class="product-row ${p.in_stock ? '' : 'out'}" data-id="${p.id}">
                <div class="thumb">
                    ${images.length
                        ? `<img src="${escHtml(cdnThumb(images[0]))}" alt="" loading="lazy">
                           ${images.length > 1 ? `<span class="img-count">${icon('camera')}${images.length}</span>` : ''}`
                        : escHtml(t('no_image'))}
                </div>
                <div class="info">
                    <h4 title="${escHtml(p.name)}">${escHtml(p.name)}</h4>
                    <div class="meta">
                        ${wheelLine(p) ? `<span>${escHtml(wheelLine(p))}</span>` : ''}
                        ${p.color ? `<span>${icon('palette')}${escHtml(p.color)}</span>` : ''}
                        ${p.size ? `<span class="size-badge">${escHtml(p.size)}</span>` : ''}
                        ${p.is_new ? `<span class="new-badge">${t('new_badge')}</span>` : ''}
                        ${p.category === 'tires' && p.vehicle_type === 'ev' ? `<span class="ev-badge">${icon('zap')}${t('tire_ev_badge')}</span>` : ''}
                        ${hasPrice
                            ? `<span class="price">฿${Number(p.price).toLocaleString()}</span>`
                            : `<span>${t('no_price')}</span>`}
                    </div>
                </div>
                <label class="switch-label" title="${t('stock_toggle_hint')}">
                    <input type="checkbox" ${p.in_stock ? 'checked' : ''} data-on-change="toggleStock" data-arg="${p.id}">
                    <span class="switch"></span>
                    <span class="stock-text ${p.in_stock ? 'on' : 'off'}">${p.in_stock ? t('in_stock') : t('out_of_stock')}</span>
                </label>
                <div class="row-actions">
                    <button type="button" class="btn-sm" data-on-click="editProduct" data-arg="${p.id}">${icon('pencil')}<span>${t('btn_edit')}</span></button>
                    <button type="button" class="btn-sm danger" data-on-click="deleteProduct" data-arg="${p.id}">${icon('trash')}<span>${t('btn_delete')}</span></button>
                </div>
            </div>`;
        }).join('');
    }

    // Puts a just-added product where the shop order says it belongs (same brand / model
    // together, js/product-sort.js), and moves the products after it down by one.
    async function placeNewProduct(row) {
        try {
            const list = categoryProducts().filter(p => p.id !== row.id);
            const cmp = productCompare(row.category);
            let at = list.findIndex(p => cmp(row, p) < 0);
            if (at < 0) at = list.length;
            list.splice(at, 0, row);
            const changes = list.map((p, i) => ({ id: p.id, from: p.sort_order, to: i })).filter(c => c.from !== c.to);
            const results = await Promise.all(changes.map(c =>
                sb.from('products').update({ sort_order: c.to }).eq('id', c.id)));
            const failed = results.find(r => r.error);
            if (failed) console.error('placeNewProduct error:', failed.error);
        } catch (e) {
            console.error('placeNewProduct error:', e);
        }
    }

    // a new product is saved first in its category, then placeNewProduct() moves it
    function topSortOrder() {
        const orders = categoryProducts().map(p => p.sort_order).filter(n => n != null);
        return orders.length ? Math.min(...orders) - 1 : 0;
    }

    function listDragHint() {
        const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        return t(touch ? 'list_drag_hint' : 'list_drag_hint_mouse');
    }

    // press-and-hold (touch) or drag (mouse) a product row; saves the new order for the site
    async function saveProductOrder() {
        const ids = [...document.querySelectorAll('#product-list .product-row')].map(r => r.dataset.id);
        const changes = ids
            .map((id, sort_order) => ({ p: products.find(x => x.id === id), sort_order }))
            .filter(c => c.p && c.p.sort_order !== c.sort_order);
        if (!changes.length) return;
        const results = await Promise.all(changes.map(c =>
            sb.from('products').update({ sort_order: c.sort_order }).eq('id', c.p.id)));
        const failed = results.find(r => r.error);
        if (failed) {
            showToast(t('save_error') + failed.error.message, 'error');
            refreshList();
            return;
        }
        changes.forEach(c => { c.p.sort_order = c.sort_order; });
        showToast(t('toast_order_saved'));
        renderList();
    }

    async function toggleStock(id, checkbox) {
        const p = products.find(x => x.id === id);
        const value = checkbox.checked;
        checkbox.disabled = true;

        const { error } = await sb.from('products').update({ in_stock: value }).eq('id', id);
        if (error) {
            checkbox.checked = !value;
            checkbox.disabled = false;
            showToast(t('stock_error') + error.message, 'error');
            return;
        }

        p.in_stock = value;
        renderList();
        showToast(value ? t('toast_in_stock') : t('toast_out_of_stock'));
    }

    async function deleteProduct(id) {
        const p = products.find(x => x.id === id);
        if (!confirm(`${t('confirm_delete')}\n\n${p.name}`)) return;

        const { error } = await sb.from('products').delete().eq('id', id);
        if (error) {
            showToast(t('delete_error') + error.message, 'error');
            return;
        }
        showToast(t('toast_deleted'));
        refreshList();
    }

    // "New product" is limited to NEW_LIMIT per category (the home page shows 8 of a
    // category). Once the limit is reached the switch greys out on the other products
    // until one of them is turned off.
    const NEW_LIMIT = 8;
    function updateNewCount() {
        const box = document.getElementById('f-isnew');
        const editId = document.getElementById('edit-id').value;
        const others = products.filter(x => x.category === currentCategory && x.is_new && x.id !== editId).length;
        const n = others + (box.checked ? 1 : 0);
        box.disabled = !box.checked && others >= NEW_LIMIT;
        const el = document.getElementById('isnew-count');
        el.classList.toggle('full', n >= NEW_LIMIT);
        el.textContent = box.disabled
            ? t('isnew_full').replace('{n}', NEW_LIMIT)
            : t('isnew_count').replace('{n}', n).replace('{max}', NEW_LIMIT);
    }

    // ---- Add / edit drawer ----
    function fillForm(p) {
        const editing = !!p;
        document.getElementById('edit-id').value = editing ? p.id : '';
        document.getElementById('f-name').value = editing ? p.name || '' : '';
        document.getElementById('f-size').value = editing ? p.size || '' : '';
        // wheels: split the saved size ("18x8.5 ET+35 5H108") into the four boxes
        const ws = parseWheelSize(editing ? p.size : '');
        document.getElementById('f-rim').value = ws.rim;
        document.getElementById('f-width').value = ws.width;
        document.getElementById('f-et').value = ws.et;
        document.getElementById('f-pcd').value = ws.pcd.join('/');
        // if part of the old text can't be split, keep the old text on save unless a size box is edited
        wheelSizeOld = editing && !ws.ok ? p.size : '';
        wheelSizeTouched = false;
        updateWheelOldNote();
        updateWheelPreview();
        document.getElementById('f-desc').value = editing ? p.description || '' : '';
        document.getElementById('f-desc-en').value = editing ? p.description_en || '' : '';
        document.getElementById('prod-translate-status').textContent = '';
        document.getElementById('f-price').value = editing ? p.price ?? '' : '';
        document.getElementById('f-vehicle').value = editing ? p.vehicle_type || '' : '';
        document.getElementById('f-model').value = editing ? p.model || '' : '';
        document.getElementById('f-tire-model').value = editing ? p.model || '' : '';
        // older tires have the whole name in one box ("TOYO OPENCOUNTRY H/T2"): split it into brand + model
        if (editing && p.category === 'tires' && !p.model) {
            const [brand, ...rest] = (p.name || '').trim().split(/\s+/);
            document.getElementById('f-name').value = brand || '';
            document.getElementById('f-tire-model').value = rest.join(' ');
        }
        document.getElementById('f-series').value = editing ? p.series || '' : '';
        document.getElementById('f-color').value = editing ? p.color || '' : '';
        document.getElementById('f-instock').checked = editing ? !!p.in_stock : true;
        document.getElementById('f-isnew').checked = editing && !!p.is_new;
        // the switch appears once supabase-add-is-new.sql has been run
        document.querySelector('.new-box').hidden = !products.some(x => 'is_new' in x);
        updateNewCount();
        document.getElementById('f-ev').checked = editing && p.vehicle_type === 'ev';
        document.getElementById('upload-status').textContent = '';
        document.getElementById('form-error').textContent = '';
        formImages.forEach(img => img.preview && URL.revokeObjectURL(img.preview));
        formImages = editing ? getProductImages(p).map(url => ({ url })) : [];
        renderImageGrid();
        updateFormText();
    }

    // texts in the drawer that depend on the language / category / mode
    function updateFormText() {
        const editing = !!document.getElementById('edit-id').value;
        const c = categoryInfo(currentCategory);
        if (!c) return;
        document.getElementById('form-cat').innerHTML = `${c.icon}<span>${t(c.key)}</span>`;
        document.getElementById('form-title').textContent = t(editing ? 'form_title_edit' : 'form_title_add');
        document.getElementById('f-size').placeholder = t('size_ph_' + currentCategory);
        // vehicle type is only used by the shock page's filter
        document.getElementById('vehicle-field').hidden = currentCategory !== 'shock';
        // wheels: the product name is the brand, plus a separate Model
        const isWheels = currentCategory === 'wheels';
        document.getElementById('model-field').hidden = !isWheels;
        const isTires = currentCategory === 'tires';
        document.getElementById('tire-model-field').hidden = !isTires;
        document.getElementById('tire-ev-field').hidden = !isTires;
        const sizeLabel = document.getElementById('f-size-label');
        sizeLabel.setAttribute('data-i18n', isTires ? 'field_size_tires' : 'field_size');
        sizeLabel.textContent = t(sizeLabel.getAttribute('data-i18n'));
        document.getElementById('wheel-size-fields').hidden = !isWheels;
        document.getElementById('size-wrap').hidden = isWheels;
        document.getElementById('tire-size-hint').hidden = currentCategory !== 'tires';
        updateWheelOldNote();
        const nameLabel = document.getElementById('f-name-label');
        nameLabel.setAttribute('data-i18n', isWheels || isTires ? 'field_brand' : 'field_name');
        nameLabel.textContent = t(nameLabel.getAttribute('data-i18n'));
        const nameInput = document.getElementById('f-name');
        nameInput.setAttribute('data-i18n-placeholder',
            isWheels ? 'placeholder_brand' : isTires ? 'placeholder_tire_brand' : 'placeholder_name');
        nameInput.placeholder = t(nameInput.getAttribute('data-i18n-placeholder'));
        document.getElementById('drawer-close').setAttribute('aria-label', t('btn_cancel'));
    }

    let wheelSizeOld = '';      // saved size text that could not be split into the boxes
    let wheelSizeTouched = false; // a rim / width / ET / PCD box was edited
    function updateWheelOldNote() {
        const el = document.getElementById('wheel-size-old');
        el.hidden = !wheelSizeOld;
        el.textContent = wheelSizeOld ? `${t('wheel_size_old')} ${wheelSizeOld}` : '';
    }
    // wheels: the four size boxes -> "18x8.5 ET+35 5H108/5H114.3"
    function wheelSizeFromForm() {
        return formatWheelSize({
            rim: document.getElementById('f-rim').value,
            width: document.getElementById('f-width').value,
            et: document.getElementById('f-et').value,
            pcd: document.getElementById('f-pcd').value,
        });
    }
    // PCD box while typing: h / x -> capital H, and after the first digit of each pattern
    // ("5" or ".../6") the H is added for you, so typing 5 108 gives 5H108.
    // Deleting is left alone, so a removed H doesn't jump back.
    function fixPcdInput(el, e) {
        let v = el.value.toUpperCase().replace(/[X×*]/g, 'H').replace(/\s*H+\s*/g, 'H').replace(/\s*\/\s*/g, '/');
        v = v.replace(/(^|\/)(\d)(?=\d)/g, '$1$2H');                  // "5108" -> "5H108"
        const typing = !e || !e.inputType || e.inputType.startsWith('insert');
        if (typing && /(^|\/)\d$/.test(v)) v += 'H';                    // "5" -> "5H"
        if (v !== el.value) el.value = v;
    }
    // tires: typing only digits fills in the "/" and "R": 2656018 -> 265/60R18.
    // Other sizes (e.g. 31X10.5R15, 195R14C) are only made upper case. Deleting is left alone.
    function fixTireSizeInput(el, e) {
        if (currentCategory !== 'tires') return;
        // typing the / or R yourself after the auto one doesn't double it; "195/" + R -> "195R"
        let v = el.value.toUpperCase().replace(/\/{2,}/g, '/').replace(/R{2,}/g, 'R').replace(/^(\d{3})\/R/, '$1R');
        const typing = !e || !e.inputType || e.inputType.startsWith('insert');
        if (typing && /^(\d{3}(\/?(\d{2}(R?\d{1,2})?|\d))?|\d{1,2})$/.test(v)) {
            const d = v.replace(/\D/g, '');
            v = d.slice(0, 3);
            if (d.length >= 3) v += '/' + d.slice(3, 5);
            if (d.length >= 5) v += 'R' + d.slice(5);
        }
        if (v !== el.value) {
            const atEnd = el.selectionStart === el.value.length;
            const caret = el.selectionStart;
            el.value = v;
            const pos = atEnd ? v.length : caret;
            el.setSelectionRange(pos, pos);
        }
    }
    // tires: brand and model are kept in capital letters
    ['f-name', 'f-tire-model'].forEach(id => document.getElementById(id).addEventListener('input', e => {
        if (currentCategory !== 'tires') return;
        const el = e.target, up = el.value.toUpperCase();
        if (up === el.value) return;
        const caret = el.selectionStart;
        el.value = up;
        el.setSelectionRange(caret, caret);
    }));
    function updateWheelPreview(fromInput) {
        if (fromInput) wheelSizeTouched = true;
        document.getElementById('wheel-preview').textContent =
            (wheelSizeOld && !wheelSizeTouched ? wheelSizeOld : wheelSizeFromForm()) || '-';
    }

    function openDrawer() {
        document.getElementById('drawer').hidden = false;
        document.body.style.overflow = 'hidden';
        setTimeout(() => document.getElementById('f-name').focus(), 50);
    }

    function openAddForm() {
        fillForm(null);
        openDrawer();
    }

    function editProduct(id) {
        fillForm(products.find(x => x.id === id));
        openDrawer();
    }

    function closeForm() {
        document.getElementById('drawer').hidden = true;
        document.body.style.overflow = '';
    }

    async function saveProduct(e) {
        e.preventDefault();
        const errEl = document.getElementById('form-error');
        const saveBtn = document.getElementById('save-btn');
        errEl.textContent = '';

        const id = document.getElementById('edit-id').value;
        const nameRaw = document.getElementById('f-name').value.trim();
        const name = currentCategory === 'tires' ? nameRaw.toUpperCase() : nameRaw;
        const size = currentCategory === 'wheels'
            ? (wheelSizeOld && !wheelSizeTouched ? wheelSizeOld : wheelSizeFromForm())
            : document.getElementById('f-size').value.trim();
        const description = document.getElementById('f-desc').value.trim();
        const priceRaw = document.getElementById('f-price').value;
        const in_stock = document.getElementById('f-instock').checked;

        if (!name) {
            errEl.textContent = t('name_required');
            document.getElementById('f-name').focus();
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = t('btn_saving');

        try {
            let image_urls;
            try {
                image_urls = await uploadImages();
            } catch (uploadErr) {
                errEl.textContent = t('upload_error_retry');
                return;
            }

            const payload = {
                category: currentCategory,
                name,
                size: size || null,
                description: description || null,
                description_en: document.getElementById('f-desc-en').value.trim() || null,
                price: priceRaw ? Number(priceRaw) : null,
                image_url: image_urls[0] || null,  // cover image
                image_urls,
                in_stock
            };
            // only sent once supabase-add-is-new.sql has been run (the column shows up in loaded rows)
            if (products.some(p => 'is_new' in p)) {
                payload.is_new = document.getElementById('f-isnew').checked;
            }
            // only sent for shocks, so the other categories keep working
            // even before supabase-add-vehicle-type-column.sql has been run
            if (currentCategory === 'shock') {
                payload.vehicle_type = document.getElementById('f-vehicle').value || null;
            }
            // only sent for wheels (needs supabase-add-model-column.sql)
            if (currentCategory === 'wheels') {
                payload.model = document.getElementById('f-model').value.trim() || null;
                payload.series = document.getElementById('f-series').value.trim() || null;
                payload.color = document.getElementById('f-color').value.trim() || null;
            }
            // tires: name = brand, model = the tire's model (e.g. TOYO + OPENCOUNTRY H/T2)
            if (currentCategory === 'tires') {
                payload.model = document.getElementById('f-tire-model').value.trim().toUpperCase() || null;
                payload.vehicle_type = document.getElementById('f-ev').checked ? 'ev' : null;
            }

            const { data: saved, error } = id
                ? await sb.from('products').update(payload).eq('id', id).select()
                : await sb.from('products').insert({ ...payload, sort_order: topSortOrder() }).select();

            if (error) {
                errEl.textContent = t('save_error') + error.message;
                console.error(error);
                return;
            }
            // a new product goes next to its brand / model (js/product-sort.js);
            // if that fails it simply stays first in its category
            if (!id && saved && saved[0]) await placeNewProduct(saved[0]);

            closeForm();
            showToast(t('toast_saved'));
            refreshList();
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = t('btn_save');
        }
    }

    // ---- Image picker ----
    function addImages(files) {
        for (const file of files) {
            if (!file.type.startsWith('image/')) continue;
            formImages.push({ file, preview: URL.createObjectURL(file) });
        }
        document.getElementById('upload-status').textContent = '';
        renderImageGrid();
    }

    function removeImage(index) {
        if (!confirm(t('image_confirm_remove'))) return;
        const [removed] = formImages.splice(index, 1);
        if (removed && removed.preview) URL.revokeObjectURL(removed.preview);
        renderImageGrid();
    }

    function renderImageGrid() {
        document.getElementById('image-grid').innerHTML = formImages.map((img, i) => `
            <div class="image-thumb ${i === 0 ? 'cover' : ''}">
                <img src="${escHtml(img.url ? cdnThumb(img.url) : img.preview)}" alt="">
                <button type="button" class="remove-img" title="${t('image_remove')}" aria-label="${t('image_remove')}" data-on-click="removeImage" data-arg="${i}">×</button>
                ${i === 0 ? `<div class="cover-tag">★ ${t('image_cover')}</div>` : ''}
            </div>
        `).join('');
        document.getElementById('image-drag-hint').textContent = formImages.length ? dragHint() : '';
    }

    // how to reorder, worded for the device in hand
    function dragHint() {
        const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        return t(touch ? 'drag_hint' : 'drag_hint_mouse');
    }

    // press-and-hold (touch) or drag (mouse) a photo to move it; the first one is the cover
    function makeSortable(gridId, getList, render) {
        Sortable.create(document.getElementById(gridId), {
            animation: 150,
            delay: 200,
            delayOnTouchOnly: true,
            filter: '.remove-img',
            preventOnFilter: false,
            onEnd(evt) {
                if (evt.oldIndex === evt.newIndex) return;
                const list = getList();
                list.splice(evt.newIndex, 0, list.splice(evt.oldIndex, 1)[0]);
                render();
            },
        });
    }

    async function uploadImages() {
        const pending = formImages.filter(img => img.file);
        if (pending.length === 0) return formImages.map(img => img.url);

        const statusEl = document.getElementById('upload-status');
        let done = 0;

        for (const img of pending) {
            statusEl.textContent = `${t('upload_uploading')} (${done + 1}/${pending.length})`;

            const file = await compressImageFile(img.file);
            const ext = file.name.split('.').pop();
            const path = `${currentCategory}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

            // every upload gets a new name, so browsers may keep it for a year
            const { error: uploadError } = await sb.storage
                .from(IMAGE_BUCKET)
                .upload(path, file, { cacheControl: '31536000' });

            if (uploadError) {
                statusEl.textContent = t('upload_error') + uploadError.message;
                throw uploadError;
            }
            await uploadThumb(IMAGE_BUCKET, path, file);

            const { data } = sb.storage.from(IMAGE_BUCKET).getPublicUrl(path);
            // remember the URL so a retry after a later failure doesn't re-upload this one
            URL.revokeObjectURL(img.preview);
            img.url = data.publicUrl;
            delete img.file;
            delete img.preview;
            done++;
        }

        statusEl.textContent = t('upload_success');
        return formImages.map(img => img.url);
    }

    // wheels: brand / series / model / color take only A-Z (upper case) and digits;
    // lower case is converted, anything else (Thai, symbols) is dropped
    const WHEEL_TEXT_FIELDS = ['f-name', 'f-series', 'f-model', 'f-color'];
    function toWheelText(value) {
        return value.toUpperCase().replace(/[^A-Z0-9 .\-\/]/g, '');
    }
    WHEEL_TEXT_FIELDS.forEach(id => {
        const input = document.getElementById(id);
        input.addEventListener('input', () => {
            if (currentCategory !== 'wheels') return;
            const clean = toWheelText(input.value);
            if (clean === input.value) return;
            const caret = input.selectionStart - (input.value.length - clean.length);
            input.value = clean;
            input.setSelectionRange(Math.max(caret, 0), Math.max(caret, 0));
        });
    });

    // drag & drop onto the picker
    document.addEventListener('DOMContentLoaded', () => {
        const dz = document.getElementById('dropzone');
        ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => {
            e.preventDefault();
            dz.classList.add('drag');
        }));
        ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, () => dz.classList.remove('drag')));
        dz.addEventListener('drop', e => {
            e.preventDefault();
            addImages(e.dataTransfer.files);
        });

        makeSortable('image-grid', () => formImages, renderImageGrid);
        Sortable.create(document.getElementById('product-list'), {
            animation: 150,
            delay: 200,
            delayOnTouchOnly: true,
            filter: 'button, input, label',
            preventOnFilter: false,
            // search results are a partial list, so reordering them is switched off
            onMove: () => !document.getElementById('list-search').value.trim(),
            onEnd: evt => { if (evt.oldIndex !== evt.newIndex) saveProductOrder(); },
        });
        Sortable.create(document.getElementById('pf-list'), {
            animation: 150,
            delay: 200,
            delayOnTouchOnly: true,
            filter: 'button, input, label',
            preventOnFilter: false,
            onMove: () => !document.getElementById('pf-admin-search').value.trim(),
            onEnd: evt => { if (evt.oldIndex !== evt.newIndex) savePortfolioOrder(); },
        });
        makeSortable('pf-grid-edit', () => pfFormItems, renderPortfolioForm);
        makeSortable('post-grid-edit', () => postFormImages, renderPostForm);
        Sortable.create(document.getElementById('post-list'), {
            animation: 150,
            delay: 200,
            delayOnTouchOnly: true,
            filter: 'button, input, label',
            preventOnFilter: false,
            onMove: () => !document.getElementById('post-search').value.trim(),
            onEnd: evt => { if (evt.oldIndex !== evt.newIndex) savePostOrder(); },
        });
        const postDz = document.getElementById('post-dropzone');
        ['dragenter', 'dragover'].forEach(ev => postDz.addEventListener(ev, e => {
            e.preventDefault();
            postDz.classList.add('drag');
        }));
        ['dragleave', 'drop'].forEach(ev => postDz.addEventListener(ev, () => postDz.classList.remove('drag')));
        postDz.addEventListener('drop', e => {
            e.preventDefault();
            addPostImages(e.dataTransfer.files);
        });

        const pfDz = document.getElementById('pf-dropzone');
        ['dragenter', 'dragover'].forEach(ev => pfDz.addEventListener(ev, e => {
            e.preventDefault();
            pfDz.classList.add('drag');
        }));
        ['dragleave', 'drop'].forEach(ev => pfDz.addEventListener(ev, () => pfDz.classList.remove('drag')));
        pfDz.addEventListener('drop', e => {
            e.preventDefault();
            addPortfolioFiles(e.dataTransfer.files);
        });
    });

    function onLanguageChange() {
        // re-render dynamic text that isn't covered by data-i18n
        updatePasswordToggleUI();
        updateFormText();
        renderImageGrid();
        renderPortfolioForm();
        updatePostFormText();
        renderPostForm();
        if (!document.getElementById('dashboard').hidden) {
            renderTabs();
            if (currentCategory === 'portfolio') renderPortfolioAdmin();
            else if (POST_TYPES[currentCategory]) renderPostsAdmin();
            else renderList();
            renderStoreSwitch();
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        updatePasswordToggleUI();
        checkAccess();
    });

// buttons, boxes and forms on this page (js/actions.js)
onAction({
  handleLogin: (el, e) => handleLogin(e),
  togglePassword: () => togglePassword(),
  setStoreMode: el => setStoreMode(el.dataset.arg),
  switchTab: el => switchTab(el.dataset.arg),
  openAddForCurrentTab: () => openAddForCurrentTab(),
  // products
  renderList: () => renderList(),
  editProduct: el => editProduct(el.dataset.arg),
  deleteProduct: el => deleteProduct(el.dataset.arg),
  toggleStock: el => toggleStock(el.dataset.arg, el),
  closeForm: () => closeForm(),
  saveProduct: (el, e) => saveProduct(e),
  translateProduct: () => translateProduct(),
  updateWheelPreview: () => updateWheelPreview(true),
  fixPcd: (el, e) => { fixPcdInput(el, e); updateWheelPreview(true); },
  fixTireSize: (el, e) => fixTireSizeInput(el, e),
  updateNewCount: () => updateNewCount(),
  addImages: el => { addImages(el.files); el.value = ''; },
  removeImage: el => removeImage(Number(el.dataset.arg)),
  // portfolio
  renderPortfolioAdmin: () => renderPortfolioAdmin(),
  openPortfolioForm: el => openPortfolioForm(el.dataset.arg),
  deletePortfolioAlbum: el => deletePortfolioAlbum(el.dataset.arg),
  closePortfolioForm: () => closePortfolioForm(),
  savePortfolio: (el, e) => savePortfolio(e),
  addPortfolioFiles: el => { addPortfolioFiles(el.files); el.value = ''; },
  removePortfolioFormItem: el => removePortfolioFormItem(Number(el.dataset.arg)),
  // promotions and articles
  renderPostsAdmin: () => renderPostsAdmin(),
  openPostForm: el => openPostForm(el.dataset.arg),
  deletePost: el => deletePost(el.dataset.arg),
  closePostForm: () => closePostForm(),
  savePost: (el, e) => savePost(e),
  translatePost: () => translatePost(),
  addPostImages: el => { addPostImages(el.files); el.value = ''; },
  removePostImage: el => removePostImage(Number(el.dataset.arg)),
});

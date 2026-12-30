
        initPostsPage('promo');
        document.getElementById('blog-social').innerHTML = SITE_SOCIAL.map(s =>
            `<a href="${s.href}" target="_blank" rel="noopener" title="${s.title}"><img src="${s.img}" alt="${s.title}"></a>`
        ).join('');

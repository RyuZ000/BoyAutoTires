
        // everything comes from SITE_CONTACT / SITE_SOCIAL in js/layout.js
        // and STORE_HOURS in js/store-status.js
        const c = SITE_CONTACT;
        const q = encodeURIComponent(c.mapQuery);
        const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
        document.getElementById('contact-map').src = `https://www.google.com/maps?q=${q}&output=embed`;

        function renderContactCards() {
            const cards = [
                {
                    icon: icon('phone'), title: t('contact_phone'),
                    body: `<a href="tel:${c.phoneTel}">${c.phone}</a><a href="tel:${c.phone2Tel}">${c.phone2}</a>`,
                },
                {
                    icon: icon('pin'), title: t('contact_location'),
                    body: `${c.address ? `<p>${c.address[getLang()] || c.address.th}</p>` : ''}
                           <a href="${directionsUrl}" target="_blank" rel="noopener" class="contact-btn gold">${icon('pin')}<span>${t('contact_directions')}</span></a>
                           <a href="${c.reviews}" target="_blank" rel="noopener" class="contact-btn outline">${icon('star')}<span>${t('contact_reviews')}</span></a>`,
                },
                {
                    icon: icon('message'), title: t('contact_chat'),
                    body: `<a href="${c.line}" target="_blank" rel="noopener" class="contact-btn line">${icon('message')}<span>${t('contact_line')}</span></a>
                           <a href="${c.messenger}" target="_blank" rel="noopener" class="contact-btn messenger">${icon('chat')}<span>${t('contact_messenger')}</span></a>`,
                },
                {
                    icon: icon('clock'), title: t('contact_hours'),
                    body: `<span class="store-badge" id="store-badge"></span>
                           <p class="contact-hours">${storeHoursText()}</p>`,
                },
                {
                    icon: icon('globe'), title: t('contact_social'),
                    body: `<div class="contact-social">${SITE_SOCIAL.map(s =>
                        `<a href="${s.href}" target="_blank" rel="noopener" title="${s.title}"><img src="${s.img}" alt="${s.title}"></a>`
                    ).join('')}</div>`,
                },
            ].filter(Boolean);

            document.getElementById('contact-cards').innerHTML = cards.map(card => `
                <div class="contact-card">
                    <div class="contact-icon">${card.icon}</div>
                    <h3>${card.title}</h3>
                    <div class="contact-body">${card.body}</div>
                </div>`).join('');
            renderStoreBadge();
        }

        // open/closed badge: follows the clock, unless staff overrode it for today
        let storeSetting = null;
        function renderStoreBadge() {
            const badge = document.getElementById('store-badge');
            if (!badge) return;
            const status = getStoreStatus(storeSetting);
            badge.className = 'store-badge ' + (status.open ? 'open' : 'closed');
            badge.textContent = t(status.open ? 'store_open_now' : 'store_closed_now');
        }
        async function refreshStoreStatus() {
            storeSetting = await fetchStoreSetting();
            renderStoreBadge();
        }

        window.onLanguageChange = renderContactCards;
        document.addEventListener('DOMContentLoaded', () => {
            renderContactCards();
            refreshStoreStatus();
            // re-check every minute so the badge flips at opening/closing time
            // and picks up a change made in the admin page
            setInterval(refreshStoreStatus, 60 * 1000);
        });

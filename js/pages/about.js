
        // shop facts come from SITE_CONTACT / SITE_NAV in js/layout.js and STORE_HOURS in js/store-status.js
        const c = SITE_CONTACT;
        const q = encodeURIComponent(c.mapQuery);

        function renderAbout() {
            document.getElementById('about-cats').innerHTML = SITE_NAV
                .filter(n => n.product)
                .map(n => `<a href="${n.href}" class="cat-chip">${t(n.key)}</a>`)
                .join('');
            document.getElementById('about-visit').innerHTML = `
                <p><strong>${icon('pin')}${t('contact_location')}</strong><br>${c.address[getLang()] || c.address.th}</p>
                <p><strong>${icon('clock')}${t('contact_hours')}</strong><br>${storeHoursText()}</p>
                <div class="about-visit-btns">
                    <a href="https://www.google.com/maps/dir/?api=1&destination=${q}" target="_blank" rel="noopener" class="contact-btn gold">${icon('pin')}<span>${t('contact_directions')}</span></a>
                    <a href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener" class="contact-btn outline">${icon('star')}<span>${t('about_reviews')}</span></a>
                    <a href="/contact" class="contact-btn outline">${t('menu_contact')} →</a>
                </div>`;
        }

        window.onLanguageChange = renderAbout;
        document.addEventListener('DOMContentLoaded', renderAbout);

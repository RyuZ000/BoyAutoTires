/* ============================================================
   Shared header / footer / floating contact buttons.
   Put <div id="site-header"></div> and <div id="site-footer"></div>
   in the page, set <body data-page="tires"> (home|wheels|tires|shock|brake|other|portfolio|promo|about|blog|contact)
   and load this script BEFORE auth.js and i18n.js.
   ============================================================ */

const SITE_CONTACT = {
  phone: '081-160-0060',
  phoneTel: '+66811600060',
  phone2: '081-160-0020',
  phone2Tel: '+66811600020',
  line: 'https://line.me/ti/p/yWkHxGNvL2',
  messenger: 'https://m.me/BOYAUTOTIRES',
  // contact page (/contact). mapQuery is what Google Maps searches for to place the pin;
  // address ({ th, en }) is shown only when filled in. Opening hours live in js/store-status.js.
  mapQuery: 'BoyAutoTires',
  // opens the shop on Google Maps, where its reviews are
  reviews: 'https://www.google.com/maps/search/?api=1&query=BoyAutoTires',
  address: {
    th: '9, 32 ถ.กาญจนาภิเษก ต.บางม่วง อ.บางใหญ่ จ.นนทบุรี 11140',
    en: '9, 32 Kanchanaphisek Rd, Bang Muang, Bang Yai, Nonthaburi 11140',
  },
};

const MESSENGER_ICON = `<svg viewBox="0 0 36 36" aria-hidden="true"><path fill="#fff" d="M18 4C10.27 4 4 9.8 4 16.96c0 4.07 2.03 7.7 5.2 10.08V32l4.75-2.6c1.27.35 2.6.54 4.05.54 7.73 0 14-5.8 14-12.98C32 9.8 25.73 4 18 4zm1.39 17.47l-3.57-3.8-6.96 3.8 7.66-8.13 3.65 3.8 6.88-3.8-7.66 8.13z"/></svg>`;


const SITE_SOCIAL = [
  { title: 'Facebook', href: 'https://www.facebook.com/BOYAUTOTIRES/?locale=th_TH', img: 'Photo Social/Fb.jpg' },
  { title: 'Instagram', href: 'https://www.instagram.com/boyautotires', img: 'Photo Social/IG.jpg' },
  { title: 'TikTok', href: 'https://www.tiktok.com/@boyautotires', img: 'Photo Social/Tiktok.jpg' },
  { title: 'YouTube', href: 'https://www.youtube.com/@BoyAutoTires', img: 'Photo Social/Youtube.jpg' },
  { title: 'LINE', href: SITE_CONTACT.line, img: 'Photo Social/Line.jpg' },
  { title: 'Shopee', href: 'https://shopee.co.th/shop/1724036905', img: 'Photo Social/Shopee.jpg' },
];

// product: true = a shop category (shown as category chips and in the footer's product list)
// Items without href are shown as "coming soon" (no page yet).
// service landing pages (one per job, written for "<service> บางใหญ่" searches);
// shown as a "Services ▾" dropdown next to "Products ▾", in the ☰ menu and in the footer
const SITE_SERVICES = [
  { page: 'service-tires', href: '/service-tires', key: 'svc_nav_tires', icon: icon('tire') },
  { page: 'service-alignment', href: '/service-alignment', key: 'svc_nav_alignment', icon: icon('target') },
  { page: 'service-wheels', href: '/service-wheels', key: 'svc_nav_wheels', icon: icon('wheel') },
  { page: 'service-suspension', href: '/service-suspension', key: 'svc_nav_suspension', icon: icon('spring') },
  { page: 'service-brakes', href: '/service-brakes', key: 'svc_nav_brakes', icon: icon('brake') },
];

const SITE_NAV = [
  { page: 'home', href: '/', key: 'nav_home' },
  { page: 'wheels', href: '/alloywheel', key: 'nav_wheels', product: true, icon: icon('wheel') },
  { page: 'tires', href: '/tires', key: 'nav_tires', product: true, icon: icon('tire') },
  { page: 'shock', href: '/shock', key: 'nav_shock', product: true, icon: icon('spring') },
  { page: 'brake', href: '/brake', key: 'nav_brake', product: true, icon: icon('brake') },
  { page: 'other', href: '/other', key: 'nav_other', product: true, icon: icon('box') },
  { page: 'portfolio', href: '/portfolio', key: 'nav_portfolio' },
  { page: 'promo', href: '/promotions', key: 'menu_promo' },
  { page: 'about', href: '/about', key: 'menu_about' },
  { page: 'blog', href: '/blog', key: 'menu_blog' },
  { page: 'contact', href: '/contact', key: 'menu_contact' },
];

function renderSiteHeader() {
  const el = document.getElementById('site-header');
  if (!el) return;
  const current = document.body.dataset.page;
  const link = n => n.href
    ? `<a href="${n.href}" data-i18n="${n.key}" class="${n.page === current ? 'active' : ''}">${n.key}</a>`
    : `<span class="menu-soon"><span data-i18n="${n.key}">${n.key}</span><small data-i18n="menu_soon">เร็วๆ นี้</small></span>`;
  const productItems = SITE_NAV.filter(n => n.product);
  const firstProduct = SITE_NAV.indexOf(productItems[0]);
  // top bar: product pages sit in one "Products ▾" dropdown and service pages in "Services ▾"
  // right after it (each opens on hover or click)
  const dropdownHtml = (labelKey, items) => `
      <div class="nav-dropdown">
        <button type="button" class="nav-dropdown-btn ${items.some(n => n.page === current) ? 'active' : ''}" aria-expanded="false" aria-haspopup="true">
          <span data-i18n="${labelKey}">${labelKey}</span><span class="nav-caret" aria-hidden="true">▾</span>
        </button>
        <div class="nav-dropdown-menu">${items.map(link).join('')}</div>
      </div>`;
  const TOP_NAV = ['portfolio', 'promo', 'contact'];
  const navLinks = SITE_NAV.map((n, i) => {
    if (!n.product) return TOP_NAV.includes(n.page) ? link(n) : '';
    if (i !== firstProduct) return '';
    return dropdownHtml('nav_products', productItems) + dropdownHtml('footer_services', SITE_SERVICES);
  }).join('');
  // ☰ menu on phones / iPad: product and service pages as icon tiles under "Products" / "Services" headings
  const tile = n => `<a href="${n.href}" class="menu-tile ${n.page === current ? 'active' : ''}">
      <span class="menu-tile-icon" aria-hidden="true">${n.icon}</span><span data-i18n="${n.key}">${n.key}</span></a>`;
  const menuNavLinks = SITE_NAV.map((n, i) => {
    if (!n.product) return link(n);
    if (i !== firstProduct) return '';
    return `
      <div class="site-menu-products">
        <span class="site-menu-heading" data-i18n="nav_products">nav_products</span>
        <div class="site-menu-grid">${productItems.map(tile).join('')}</div>
      </div>
      <div class="site-menu-products">
        <span class="site-menu-heading" data-i18n="footer_services">footer_services</span>
        <div class="site-menu-grid">${SITE_SERVICES.map(tile).join('')}</div>
      </div>`;
  }).join('');

  // 2026-12-16 blue redesign: no top bar. Messenger is the shop's main channel, so the header button
  // and the one floating button open Messenger; LINE and call stay in the ☰ menu and the footer.
  // Staff login moved to the footer's bottom row (auth.js finds the links by id).
  el.outerHTML = `
    <header class="site-header">
      <div class="container">
        <div class="header-left">
          <button type="button" class="menu-toggle" id="menu-toggle" aria-label="Menu"
                  aria-expanded="false" aria-controls="site-menu">
            <span class="menu-bars" aria-hidden="true"><span></span><span></span><span></span></span>
          </button>
          <a href="/" class="logo">BOY<span class="t">/</span>AUTOTIRES</a>
        </div>
        <nav class="main-nav">${navLinks}</nav>
        <div class="header-right">
          <div class="lang-switch">
            <button class="lang-btn" data-lang="th" data-on-click="setLanguage" data-arg="th">TH</button>
            <button class="lang-btn" data-lang="en" data-on-click="setLanguage" data-arg="en">EN</button>
          </div>
          <a href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener" class="header-cta">${ICON_CHAT}<span data-i18n="cta_messenger">แชท Messenger</span></a>
        </div>
        <div class="site-menu" id="site-menu" hidden>
          <div class="site-menu-inner">
            <nav class="site-menu-nav">${menuNavLinks}</nav>
            <div class="site-menu-cta">
              <a href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener" class="contact-btn gold">${ICON_CHAT}<span data-i18n="cta_messenger">แชท Messenger</span></a>
              <a href="${SITE_CONTACT.line}" target="_blank" rel="noopener" class="contact-btn line">${ICON_LINE}<span data-i18n="cta_line">แอด LINE</span></a>
              <a href="tel:${SITE_CONTACT.phoneTel}" class="contact-btn messenger">${ICON_PHONE}<span data-i18n="cta_call">โทรเลย</span></a>
            </div>
          </div>
        </div>
      </div>
    </header>
  `;


  const toggle = document.getElementById('menu-toggle');
  const menu = document.getElementById('site-menu');
  const header = el.ownerDocument.querySelector('.site-header');
  const setOpen = open => {
    // fill the screen below the header
    if (open) menu.style.maxHeight = `${window.innerHeight - header.getBoundingClientRect().bottom}px`;
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', open);
    // hides the floating chat buttons (they'd cover the menu) and stops the page scrolling behind it
    document.body.classList.toggle('menu-open', open);
  };
  toggle.onclick = () => setOpen(menu.hidden);
  menu.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('click', e => {
    if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });

  // "Products ▾" / "Services ▾": hovering opens one on a computer (CSS); a click / tap toggles it too
  document.querySelectorAll('.main-nav .nav-dropdown').forEach(dropdown => {
    const btn = dropdown.querySelector('.nav-dropdown-btn');
    const setDropdown = open => {
      dropdown.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open);
    };
    btn.onclick = () => setDropdown(!dropdown.classList.contains('open'));
    document.addEventListener('click', e => { if (!dropdown.contains(e.target)) setDropdown(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setDropdown(false); });
  });
}

function renderSiteFooter() {
  const el = document.getElementById('site-footer');
  if (!el) return;
  const navItems = SITE_NAV.filter(n => n.product)
    .map(n => `<li><a href="${n.href}" data-i18n="${n.key}">${n.key}</a></li>`).join('');
  const serviceItems = SITE_SERVICES
    .map(n => `<li><a href="${n.href}" data-i18n="${n.key}">${n.key}</a></li>`).join('');
  const social = SITE_SOCIAL.map(s =>
    `<a href="${s.href}" target="_blank" rel="noopener" title="${s.title}"><img src="${s.img}" alt="${s.title}" width="36" height="36" loading="lazy"></a>`
  ).join('');

  const menuItems = SITE_NAV.filter(n => !n.product && n.page !== 'home')
    .map(n => `<li><a href="${n.href}" data-i18n="${n.key}">${n.key}</a></li>`).join('');
  const hours = typeof STORE_HOURS !== 'undefined' ? `${STORE_HOURS.open}–${STORE_HOURS.close}` : '08:30–19:00';
  el.outerHTML = `
    <footer class="site-footer" id="contact">
      <div class="container footer-grid">
        <div>
          <a href="/" class="logo">BOY<span class="t">/</span>AUTOTIRES</a>
          <p data-i18n="tagline"></p>
          <p class="footer-addr"><span data-i18n="shop_address">${SITE_CONTACT.address.th}</span><br><span data-i18n="open_daily">เปิดทุกวัน</span> ${hours}</p>
          <div class="footer-social">${social}</div>
        </div>
        <div>
          <h2 class="footer-title" data-i18n="footer_products">สินค้า</h2>
          <ul>${navItems}</ul>
        </div>
        <div>
          <h2 class="footer-title" data-i18n="footer_services">บริการ</h2>
          <ul>${serviceItems}</ul>
        </div>
        <div>
          <h2 class="footer-title" data-i18n="footer_menu">เมนู</h2>
          <ul>${menuItems}</ul>
        </div>
        <div>
          <h2 class="footer-title" data-i18n="footer_contact">ติดต่อเรา</h2>
          <ul>
            <li><a href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener">${ICON_CHAT}<span data-i18n="cta_messenger">แชท Messenger</span></a></li>
            <li><a href="${SITE_CONTACT.line}" target="_blank" rel="noopener">${ICON_LINE}<span data-i18n="cta_line">แอด LINE</span></a></li>
            <li><a href="tel:${SITE_CONTACT.phoneTel}">${ICON_PHONE}<span>${SITE_CONTACT.phone}</span></a></li>
            <li><a href="tel:${SITE_CONTACT.phone2Tel}">${ICON_PHONE}<span>${SITE_CONTACT.phone2}</span></a></li>
          </ul>
        </div>
      </div>
      <div class="container footer-bottom">
        <span>© ${new Date().getFullYear()} BoyAutoTires</span>
        <a href="/privacy" class="footer-privacy" data-i18n="privacy_title">นโยบายความเป็นส่วนตัว</a>
        <span class="staff-corner">
          <a id="staff-login-link" href="/admin" class="staff-btn"><span data-i18n="staff_login">Staff Login</span></a>
          <a id="staff-admin-link" href="/admin" class="staff-btn" style="display:none;"><span data-i18n="staff_admin">Admin Panel</span></a>
          <a id="staff-logout-link" href="#" class="staff-btn" style="display:none;" data-i18n="staff_logout" data-on-click="staffLogout">Log out</a>
        </span>
      </div>
    </footer>
    <div class="float-contact">
      <a href="${SITE_CONTACT.messenger}" target="_blank" rel="noopener" class="fc-messenger" aria-label="Messenger">${ICON_CHAT}<span data-i18n="fab_chat">ทักแชท</span></a>
    </div>
  `;

}

renderSiteHeader();
renderSiteFooter();

// "People on the site now" in the admin page (worker.js /api/online): tell the server this page
// is on screen. The id is random and is forgotten when the tab closes. Signed-in staff and
// automated browsers are not counted.
(function countVisitor() {
  let id = null;
  const isStaff = () => {
    try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); }
    catch (e) { return false; }
  };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  try { id = sessionStorage.getItem('visit_id'); } catch (e) { /* storage blocked */ }
  if (!id) {
    id = newId();
    try { sessionStorage.setItem('visit_id', id); } catch (e) { /* storage blocked */ }
  }
  let last = 0;
  const ping = () => {
    if (document.visibilityState !== 'visible' || navigator.webdriver || isStaff()) return;
    if (Date.now() - last < 40000) return; // switching tabs back and forth
    last = Date.now();
    fetch('/api/online', { method: 'POST', body: id }).catch(() => {});
  };
  ping();
  setInterval(ping, 45000);
  document.addEventListener('visibilitychange', ping);
})();

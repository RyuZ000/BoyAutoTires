  const DEFAULT_TERMS = 'ราคานี้ยืนได้ {days} วัน นับจากวันที่ในใบเสนอราคา\nราคาอาจเปลี่ยนตามสต็อกสินค้าหากเลยวันที่กำหนดยื่นใบเสนอราคานี้ กรุณายืนยันก่อนเข้ารับบริการ';
  const UNIT = { tires: 'เส้น', wheels: 'วง', shock: 'ชุด', brake: 'ชุด', other: 'ชิ้น' };
  const MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  const $ = id => document.getElementById(id);
  let items = [];       // {name, note, qty, unit, price}
  let products = null;  // loaded once after login
  let created = new Date();
  let quoteNo = '';

  // ---------- helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const money = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const thDate = d => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
  const pad = n => String(n).padStart(2, '0');
  function makeQuoteNo(d) {
    return `QT-${String(d.getFullYear() + 543).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  // amount in Thai words, e.g. 26000 -> สองหมื่นหกพันบาทถ้วน
  function thaiWords(n, hasHigher) {
    const D = ['','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'];
    const P = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
    if (n >= 1e6) {
      const rest = n % 1e6;
      return thaiWords(Math.floor(n / 1e6), hasHigher) + 'ล้าน' + (rest ? thaiWords(rest, true) : '');
    }
    const s = String(n); let out = '';
    for (let i = 0; i < s.length; i++) {
      const d = +s[i], p = s.length - 1 - i;
      if (!d) continue;
      if (p === 1 && d === 1) out += 'สิบ';
      else if (p === 1 && d === 2) out += 'ยี่สิบ';
      else if (p === 0 && d === 1 && (s.length > 1 || hasHigher)) out += 'เอ็ด';
      else out += D[d] + P[p];
    }
    return out;
  }
  function bahtText(amount) {
    const cents = Math.round(Math.abs(amount) * 100);
    const baht = Math.floor(cents / 100), satang = cents % 100;
    if (!baht && !satang) return 'ศูนย์บาทถ้วน';
    return (baht ? thaiWords(baht, false) + 'บาท' : '') + (satang ? thaiWords(satang, false) + 'สตางค์' : 'ถ้วน');
  }

  // ---------- line items ----------
  function addItem(it) {
    items.push({ name: it.name || '', note: it.note || '', qty: it.qty ?? 1, unit: it.unit || '', price: it.price ?? '' });
    renderItems();
    const all = document.querySelectorAll('#items .item');
    const last = all[all.length - 1];
    if (last && !it.name) last.querySelector('input').focus();
    render();
  }
  function removeItem(i) { items.splice(i, 1); renderItems(); render(); }
  function renderItems() {
    $('items').innerHTML = items.map((it, i) => `
      <div class="item">
        <div class="item-head"><span>รายการที่ ${i + 1}</span><button type="button" class="item-del" data-on-click="removeItem" data-arg="${i}">ลบ</button></div>
        <label for="it-name-${i}">ชื่อรายการ</label>
        <input class="field" id="it-name-${i}" value="${esc(it.name)}" placeholder="เช่น ตั้งศูนย์ล้อ 3D" data-on-input="setItem" data-arg="${i}" data-field="name">
        <label for="it-note-${i}">รายละเอียดเพิ่ม (ไม่ใส่ก็ได้)</label>
        <input class="field" id="it-note-${i}" value="${esc(it.note)}" placeholder="เช่น ปีผลิต 2026" data-on-input="setItem" data-arg="${i}" data-field="note">
        <div class="row3">
          <div><label for="it-qty-${i}">จำนวน</label><input class="field" id="it-qty-${i}" type="number" inputmode="decimal" min="0" value="${esc(it.qty)}" data-on-input="setItem" data-arg="${i}" data-field="qty"></div>
          <div><label for="it-unit-${i}">หน่วย</label><input class="field" id="it-unit-${i}" value="${esc(it.unit)}" placeholder="เส้น" data-on-input="setItem" data-arg="${i}" data-field="unit"></div>
          <div><label for="it-price-${i}">ราคา/หน่วย</label><input class="field" id="it-price-${i}" type="number" inputmode="decimal" min="0" value="${esc(it.price)}" data-on-input="setItem" data-arg="${i}" data-field="price"></div>
        </div>
        <div class="item-sum" id="it-sum-${i}">รวม <b>${money(num(it.qty) * num(it.price))}</b> บาท</div>
      </div>`).join('');
  }
  function setItem(i, key, v) {
    items[i][key] = v;
    const s = $('it-sum-' + i);
    if (s) s.innerHTML = `รวม <b>${money(num(items[i].qty) * num(items[i].price))}</b> บาท`;
    render();
  }

  // ---------- product search ----------
  async function loadProducts() {
    if (products) return;
    const { data, error } = await sb.from('products').select('name,model,size,series,color,price,category').order('category');
    products = error ? [] : data;
  }
  const fullName = p => p.model && !p.name.toLowerCase().includes(p.model.toLowerCase()) ? `${p.name} ${p.model}` : p.name;
  // Search works like the shop pages (js/search.js): case, spaces and - _ . / are ignored,
  // every word must match, and a word of only digits is also matched against the size's
  // digits ("2656018" finds 265/60R18, "6139.7" finds 6H139.7). A 2-digit word that is a
  // rim size ("20") puts wheels/tires of that rim first.
  const CAT_WORDS = { wheels: 'ล้อ ล้อแม็ก แม็ก wheel', tires: 'ยาง tire', shock: 'โช้ค โช๊ค โช้คอัพ shock', brake: 'เบรก เบรค brake', other: 'สินค้าอื่น อุปกรณ์ other' };
  const CAT_ORDER = ['wheels', 'tires', 'shock', 'brake', 'other'];
  const SEARCH_LIMIT = 50;
  function rimsOf(p) {
    if (p.category === 'wheels') return parseWheelSize(p.size).rims;
    if (p.category === 'tires') { const m = String(p.size || '').match(/R\s*(\d{2})/i); return m ? [m[1]] : []; }
    return [];
  }
  function quoteMatches(p, words) {
    const text = [p.name, p.model, p.size, p.series, p.color, CAT_WORDS[p.category]].filter(Boolean).join(' ');
    const sizeDigits = String(p.size || '').replace(/\D/g, '');
    return words.every(w => textMatches(text, w)
      || (/^[\d\s\/\-rhx.]+$/i.test(w) && w.replace(/\D/g, '') !== '' && sizeDigits.includes(w.replace(/\D/g, ''))));
  }
  function searchProducts() {
    const q = $('p-search').value.trim().toLowerCase();
    const box = $('p-results');
    if (!q) { box.hidden = true; return; }
    const words = q.split(/\s+/);
    const rimWords = words.filter(w => /^\d{2}$/.test(w));
    const rank = p => (rimWords.length && rimsOf(p).some(r => rimWords.includes(r)) ? 0 : 1);
    const all = (products || []).filter(p => quoteMatches(p, words))
      .sort((a, b) => rank(a) - rank(b) || CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category)
        || fullName(a).localeCompare(fullName(b), 'en') || String(a.size || '').localeCompare(String(b.size || '')));
    const hits = all.slice(0, SEARCH_LIMIT);
    box.hidden = false;
    window.__hits = hits;
    const head = all.length > SEARCH_LIMIT
      ? `<div class="res-empty">เจอ ${all.length} รายการ โชว์ ${SEARCH_LIMIT} อันแรก · พิมพ์เพิ่มให้แคบลง เช่น "ล้อ 20 6139.7"</div>` : '';
    box.innerHTML = hits.length ? head + hits.map((p, i) => `
      <button type="button" class="res" data-on-click="pickProduct" data-arg="${i}">
        <span>${esc(fullName(p))}<small>${esc(p.size || '')}</small>${p.color ? `<small class="c">สี: ${esc(p.color)}</small>` : ''}</span>
        <span class="p">${num(p.price) ? money(num(p.price)) : 'ไม่มีราคาในเว็บ'}</span>
      </button>`).join('') : '<div class="res-empty">ไม่เจอสินค้า ลองคำอื่น หรือกด "เพิ่มรายการเอง"</div>';
  }
  function pickProduct(i) {
    const p = window.__hits[i];
    const isTireOrWheel = p.category === 'tires' || p.category === 'wheels';
    // tires/wheels: add the size to the name; for shocks the size field is only the series label
    addItem({ name: fullName(p) + (isTireOrWheel && p.size && !p.name.includes(p.size) ? ' ' + p.size : ''), note: p.color ? 'สี ' + p.color : '', qty: isTireOrWheel ? 4 : 1, unit: UNIT[p.category] || 'ชิ้น', price: num(p.price) || '' });
    $('p-search').value = '';
    $('p-results').hidden = true;
  }

  // ---------- the sheet ----------
  function render() {
    // always today's date (Ryu, 2026-12-26): a page left open overnight gets the new date and number
    if (created.toDateString() !== new Date().toDateString()) stampNow();
    const qDate = created;
    const iv = $('q-install').value;  // yyyy-mm-dd, empty = no appointment yet
    $('s-no').textContent = quoteNo;
    $('s-date').textContent = thDate(qDate);
    $('s-install-row').hidden = !iv;
    $('s-install').textContent = iv ? thDate(new Date(+iv.slice(0, 4), +iv.slice(5, 7) - 1, +iv.slice(8, 10))) : '';
    $('s-staff').textContent = $('q-staff').value.trim() || '-';
    // typed names instead of hand signatures (Ryu, 2026-12-18)
    $('s-sign-staff').textContent = $('q-staff').value.trim() || '-';
    $('s-sign-date').textContent = 'วันที่ ' + thDate(qDate);
    $('s-sign-cust').textContent = $('c-name').value.trim() || '-';

    const cn = $('c-name').value.trim(), ca = $('c-addr').value.trim(), ct = $('c-tel').value.trim();
    $('s-cust').innerHTML = (cn || ca || ct)
      ? [cn && `<b>${esc(cn)}</b>`, ca && esc(ca).replace(/\n/g, '<br>'), ct && 'โทร ' + esc(ct)].filter(Boolean).join('<br>')
      : '<span class="empty">-</span>';
    const vm = $('v-model').value.trim(), vp = $('v-plate').value.trim(), vk = $('v-mile').value.trim();
    $('s-car').innerHTML = (vm || vp || vk)
      ? [vm && esc(vm), vp && 'ทะเบียน ' + esc(vp), vk && 'เลขไมล์ ' + esc(vk) + ' กม.'].filter(Boolean).join('<br>')
      : '<span class="empty">-</span>';

    const lines = items.filter(it => it.name.trim() || num(it.price));
    $('s-items').innerHTML = lines.map((it, i) => `
      <tr><td class="c">${i + 1}</td><td>${esc(it.name)}${it.note.trim() ? `<div class="sub">${esc(it.note)}</div>` : ''}</td>
      <td class="c">${esc(it.qty)} ${esc(it.unit)}</td><td class="n">${money(num(it.price))}</td><td class="n">${money(num(it.qty) * num(it.price))}</td></tr>`).join('')
      + '<tr class="blank"><td></td><td></td><td></td><td></td><td></td></tr>';

    const sub = lines.reduce((s, it) => s + num(it.qty) * num(it.price), 0);
    const tradeWheel = Math.min(Math.max(num($('q-trade-wheel').value), 0), sub);
    const tradeTire = Math.min(Math.max(num($('q-trade-tire').value), 0), sub - tradeWheel);
    const trade = tradeWheel + tradeTire;
    const disc = Math.min(Math.max(num($('q-disc').value), 0), sub - trade);
    $('s-trade-wheel-row').hidden = !tradeWheel;
    $('s-trade-wheel').textContent = '-' + money(tradeWheel);
    $('s-trade-tire-row').hidden = !tradeTire;
    $('s-trade-tire').textContent = '-' + money(tradeTire);
    const total = sub - trade - disc;
    $('s-sub').textContent = money(sub);
    $('s-disc-row').hidden = !disc;
    $('s-disc').textContent = '-' + money(disc);
    $('s-total').textContent = money(total);
    $('s-words').textContent = `(${bahtText(total)})`;
    const dep = Math.min(Math.max(num($('q-dep').value), 0), total);
    $('s-dep-row').hidden = $('s-rest-row').hidden = !dep;
    $('s-dep').textContent = money(dep);
    $('s-rest').textContent = money(total - dep);

    const terms = $('q-terms').value.split('\n').map(s => s.trim()).filter(Boolean);
    $('s-terms').innerHTML = terms.length ? `<h3>เงื่อนไข</h3><ol>${terms.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '';
    fitSheet();
    fitPrint();
  }

  // scale the A4 sheet down to the column width on screen (print ignores this)
  function fitSheet() {
    const wrap = $('sheet-wrap'), scale = $('sheet-scale'), sheet = $('sheet');
    if (!wrap.offsetWidth) return;
    const k = Math.min(1, wrap.clientWidth / sheet.offsetWidth);
    scale.style.transform = `scale(${k})`;
    wrap.style.height = (sheet.offsetHeight * k) + 'px';
  }
  window.addEventListener('resize', fitSheet);

  // a quotation longer than one A4 page prints on as many pages as it needs, with a margin
  // above and below each page break; a short one stays exactly one page
  function fitPrint() {
    const long = $('sheet').offsetHeight > Math.ceil(297 / 25.4 * 96);
    document.documentElement.classList.toggle('long', long);
    $('page-rule').textContent = long ? '@page { size:A4; margin:12mm 0; } @page :first { margin-top:0; }' : '';
  }

  // ---------- save as picture ----------
  const PIC_SCALE = 2.5;  // A4 at about 240 dpi: sharp when the customer zooms in
  const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const IS_TOUCH = IS_IOS || matchMedia('(pointer: coarse)').matches;
  let picFile = null, picUrl = '';

  let picLib = null;
  function loadPicLib() {
    return picLib ||= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'js/vendor/html2canvas-1.4.1.min.js';
      s.onload = ok;
      s.onerror = () => { picLib = null; s.remove(); fail(new Error('html2canvas did not load')); };
      document.head.appendChild(s);
    });
  }
  async function makePicture() {
    await loadPicLib();
    await document.fonts.ready;
    const canvas = await html2canvas($('sheet'), {
      scale: PIC_SCALE, backgroundColor: '#ffffff', logging: false, windowWidth: 1280,
      // the copy is drawn at real A4 size, not at the shrunken size of the on-screen preview
      onclone: doc => {
        doc.getElementById('sheet-scale').style.transform = 'none';
        const wrap = doc.getElementById('sheet-wrap');
        wrap.style.overflow = 'visible'; wrap.style.height = 'auto';
      }
    });
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('no picture');
    return new File([blob], `ใบเสนอราคา-${quoteNo}.png`, { type: 'image/png' });
  }
  async function savePicture() {
    const b = $('pic-btn');
    b.disabled = true; b.textContent = 'กำลังสร้างรูป...'; $('pic-error').textContent = '';
    render();
    try {
      const file = await makePicture();
      closePicture();
      picFile = file; picUrl = URL.createObjectURL(file);
      if (IS_TOUCH) showPicture(); else downloadPicture();
    } catch (e) {
      console.error(e);
      $('pic-error').textContent = 'สร้างรูปไม่สำเร็จ ลองกดอีกครั้ง หรือใช้ปุ่ม "PDF / พิมพ์" แทน';
    }
    b.disabled = false; b.textContent = 'บันทึกเป็นรูป';
  }
  function showPicture() {
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [picFile] }));
    // iPhone/iPad downloads go to the Files app, so there the share sheet is the way to Photos
    $('pic-save').hidden = IS_IOS;
    $('pic-share').hidden = !canShare;
    $('pic-share').textContent = IS_IOS ? 'บันทึก / แชร์' : 'แชร์';
    $('pic-share').classList.toggle('btn-accent', IS_IOS);
    $('pic-hint').textContent = IS_IOS
      ? (canShare ? 'กด "บันทึก / แชร์" แล้วเลือก "บันทึกภาพ" รูปจะไปอยู่ในแอปรูปภาพ หรือเลือก LINE เพื่อส่งลูกค้า · หรือแตะค้างที่รูปก็ได้'
                  : 'แตะค้างที่รูป แล้วเลือกบันทึกลงในรูปภาพ')
      : 'กด "บันทึกลงเครื่อง" เพื่อเก็บรูป' + (canShare ? ' · กด "แชร์" เพื่อส่ง LINE' : '') + ' · หรือแตะค้างที่รูปก็ได้';
    $('pic-img').src = picUrl;
    $('pic').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function downloadPicture() {
    const a = document.createElement('a');
    a.href = picUrl; a.download = picFile.name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  async function sharePicture() {
    try { await navigator.share({ files: [picFile] }); }
    catch (e) { if (e.name !== 'AbortError') $('pic-hint').textContent = 'เปิดหน้าแชร์ไม่ได้ ให้แตะค้างที่รูปแล้วเลือกบันทึกแทน'; }
  }
  // the picture has customer details: drop it as soon as it is closed or the form is cleared
  function closePicture() {
    $('pic').hidden = true;
    document.body.style.overflow = '';
    $('pic-img').removeAttribute('src');
    if (picUrl) URL.revokeObjectURL(picUrl);
    picFile = null; picUrl = '';
  }

  // ---------- clear (press twice, no pop-up) ----------
  let clearTimer = null;
  function clearAll() {
    const b = $('clear-btn');
    if (!b.classList.contains('armed')) {
      b.classList.add('armed'); b.textContent = 'กดอีกครั้งเพื่อล้าง';
      clearTimer = setTimeout(() => { b.classList.remove('armed'); b.textContent = 'ล้างข้อมูล'; }, 4000);
      return;
    }
    clearTimeout(clearTimer);
    b.classList.remove('armed'); b.textContent = 'ล้างข้อมูล';
    ['c-name','c-addr','c-tel','v-model','v-plate','v-mile','q-trade-wheel','q-trade-tire','q-disc','q-dep','q-install','p-search'].forEach(id => $(id).value = '');
    $('q-days').value = 30;
    $('q-terms').value = DEFAULT_TERMS.replace('{days}', 30);
    closePicture(); $('pic-error').textContent = '';
    items = []; renderItems(); $('p-results').hidden = true;
    newQuote();
    window.scrollTo(0, 0);
  }
  function stampNow() { created = new Date(); quoteNo = makeQuoteNo(created); document.title = `ใบเสนอราคา ${quoteNo}`; }
  function newQuote() { stampNow(); render(); }

  // ---------- login ----------
  async function checkAccess() {
    const { data: { session } } = await sb.auth.getSession();
    $('login-view').hidden = !!session;
    $('app').hidden = !session;
    $('logout-link').hidden = !session;
    if (session) { loadProducts(); newQuote(); }
    else { showLoginCheck(); $('login-email').focus(); }
  }
  async function handleLogin(e) {
    e.preventDefault();
    const email = $('login-email').value.trim(), password = $('login-password').value;
    const err = $('login-error'), btn = $('login-btn');
    err.textContent = '';
    if (!email || !password) { err.textContent = 'กรอกอีเมลและรหัสผ่าน'; return; }
    btn.disabled = true; btn.textContent = 'กำลังเข้าสู่ระบบ...';
    const captchaToken = await getLoginToken(); // robot check, js/turnstile.js
    const { error } = await sb.auth.signInWithPassword({ email, password, options: { captchaToken } });
    resetLoginCheck();
    btn.disabled = false; btn.textContent = 'เข้าสู่ระบบ';
    if (error) { err.textContent = isLoginCheckError(error) ? 'ยืนยันว่าเป็นคนไม่สำเร็จ รอให้ช่องขึ้นเครื่องหมายถูกแล้วลองใหม่' : 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'; return; }
    checkAccess();
  }
  async function logout() { await sb.auth.signOut(); location.reload(); }

  // ---------- start ----------
  $('q-staff').value = localStorage.getItem('quote_staff') || '';
  $('q-terms').value = DEFAULT_TERMS.replace('{days}', 30);
  $('q-staff').addEventListener('input', e => { localStorage.setItem('quote_staff', e.target.value.trim()); render(); });
  $('q-days').addEventListener('input', () => {
    // keep the "ยืนได้ X วัน" term in step with the days box while it still has the default wording
    const d = Math.max(1, Math.round(num($('q-days').value)) || 30);
    $('q-terms').value = $('q-terms').value.replace(/ราคานี้ยืนได้ \d+ วัน/, `ราคานี้ยืนได้ ${d} วัน`);
    render();
  });
  ['c-name','c-addr','c-tel','v-model','v-plate','v-mile','q-trade-wheel','q-trade-tire','q-disc','q-dep','q-terms','q-install'].forEach(id => $(id).addEventListener('input', render));
  $('p-search').addEventListener('input', searchProducts);
  window.addEventListener('beforeprint', () => { if (!quoteNo) newQuote(); else render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && quoteNo) render(); });
  if (document.fonts) document.fonts.ready.then(fitSheet);
  if (sb) checkAccess(); else $('login-view').hidden = false;

// buttons and boxes on this page (js/actions.js)
onAction({
  handleLogin: (el, e) => handleLogin(e),
  logout: (el, e) => { e.preventDefault(); logout(); },
  addItem: () => addItem({}),
  removeItem: el => removeItem(Number(el.dataset.arg)),
  setItem: el => setItem(Number(el.dataset.arg), el.dataset.field, el.value),
  pickProduct: el => pickProduct(Number(el.dataset.arg)),
  savePicture: () => savePicture(),
  downloadPicture: () => downloadPicture(),
  sharePicture: () => sharePicture(),
  closePicture: () => closePicture(),
  printQuote: () => { render(); window.print(); },
  clearAll: () => clearAll(),
});

/* ============================================================
   Alloy wheel size: rim, width, ET (offset) and PCD.
   The shop stores one size text per wheel, e.g. "18x8.5 ET+35 5H108/5H114.3".
   The admin form fills it from four boxes (formatWheelSize), editing splits it
   back into the boxes (parseWheelSize), and the wheels page filters on the parts.
   Used by admin.html and alloywheel.html.
   ============================================================ */

// "5x114.3", "5h114", "5H114.3" -> "5H114.3" (114 and 114.3 are the same bolt pattern)
function normPcd(raw) {
  const m = String(raw || '').trim().match(/^(\d+)\s*[hHxX×*]\s*(\d+(?:\.\d+)?)$/);
  if (!m) return '';
  let pitch = m[2];
  if (pitch === '114') pitch = '114.3';
  if (pitch === '139') pitch = '139.7';
  return `${m[1]}H${pitch}`;
}

// "8" -> "8.0", "8.50" -> "8.5"
function normWidth(raw) {
  const n = parseFloat(String(raw || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n.toFixed(1) : '';
}

// "35" -> "+35", "+35" -> "+35", "-10" -> "-10", "0" -> "0", "36.5" / "36,5" -> "+36.5", "40.50" -> "+40.5"
function normEt(raw) {
  const s = String(raw || '').replace(/^\s*ET\s*/i, '').trim().replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(s)) return '';
  const n = Number(s);
  return n > 0 ? `+${n}` : String(n);
}

function normRim(raw) {
  const m = String(raw || '').match(/\d{2}/);
  return m ? m[0] : '';
}

// "18x8.5 ET+35 5H108/5H114.3" -> { rim: '18', width: '8.5', et: '+35', pcd: ['5H108', '5H114.3'], ok: true }
// ok is false when the text has parts that could not be read (the admin then keeps the old text visible)
function parseWheelSize(size) {
  const out = { rim: '', width: '', et: '', pcd: [], ok: true };
  let rest = String(size || '').trim();
  if (!rest) return out;
  // "18x8.5", "18" alone or "x8.5" alone (the form can save a size with only one of them)
  const rim = rest.match(/^(\d{2})(?![\d.,])/);
  if (rim) {
    out.rim = rim[1];
    rest = rest.slice(rim[0].length);
  }
  const width = rest.match(/^\s*[xX×]\s*(\d+(?:[.,]\d+)?)/);
  if (width) {
    out.width = normWidth(width[1]);
    rest = rest.slice(width[0].length);
  }
  const et = rest.match(/ET\s*([+-]?\d+(?:[.,]\d+)?)/i);
  if (et) {
    out.et = normEt(et[1]);
    rest = rest.replace(et[0], ' ');
  }
  for (const part of rest.split(/[\/,\s]+/).filter(Boolean)) {
    const pcd = normPcd(part);
    if (pcd) { if (!out.pcd.includes(pcd)) out.pcd.push(pcd); }
    else out.ok = false;
  }
  return out;
}

// the four boxes -> one size text; parts left empty are skipped
function formatWheelSize({ rim, width, et, pcd }) {
  const r = normRim(rim);
  const w = normWidth(width);
  const e = normEt(et);
  // "5 x 114.3" -> "5x114.3" before splitting on spaces
  const pcds = (Array.isArray(pcd) ? pcd : String(pcd || '').replace(/\s*([hHxX×*])\s*/g, '$1').split(/[\/,\s]+/))
    .map(normPcd).filter((v, i, a) => v && a.indexOf(v) === i);
  const head = r && w ? `${r}x${w}` : (r || (w ? `x${w}` : ''));
  return [head, e ? `ET${e}` : '', pcds.join('/')].filter(Boolean).join(' ');
}

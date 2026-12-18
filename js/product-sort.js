// The shop order of products inside a category (products.sort_order), as Ryu asked
// on 2026-12-19: the same brand together, the same model together.
//   wheels / tires : brand A-Z -> model -> rim size small to big (tires: then width)
//   shock          : series from small cars to big ones (Drift -> FitZ -> ... -> 2 Ways);
//                    inside a series sedan -> EV -> SUV/van/pickup by car name,
//                    sets for no particular car last, dearer first
//   other          : dearer first
// Admin uses productCompare() to put a newly added product where it belongs.
// Staff can still drag products anywhere afterwards.

const SORT_SHOCK_SERIES = ['drift', 'fitz', 'jumbo', 'adjust', 'monotube', 'piggyback', 'queen', 'oe20', 'oe25', 'tune', 'bypass', '2ways', 'other'];
const SORT_CAR_WORDS = /toyota|honda|isuzu|ford|mitsubishi|nissan|mazda|suzuki|mg|byd|neta|tesla|kia|haval|ora|chery|jaecoo|deepal|hr-v/i;
const SORT_VEHICLE = { sedan: 0, ev: 1, pickup: 2 };

function sortText(a, b) { return String(a || '').localeCompare(String(b || ''), 'en'); }
function sortBrand(p) { return String(p.name || '').toUpperCase().replace(/\s+TIRES?$|\s+TYRE$/, '').trim(); }
function sortRim(size) { const m = String(size || '').match(/R(\d{2})|^(\d{2})/); return m ? +(m[1] || m[2]) : 99; }
function sortWidth(size) { const m = String(size || '').match(/^(\d{3})\//); return m ? +m[1] : 0; }
function sortPrice(p) { return p.price == null || p.price === '' ? -1 : Number(p.price); }

function sortShockSeries(p) {
  const z = String(p.size || '').toLowerCase();
  if (z.includes('2 ways')) return '2ways';
  if (z.startsWith('drift')) return 'drift';
  if (z.startsWith('fitz')) return 'fitz';
  if (z.includes('bypass') && !z.includes('tune')) return 'bypass';
  if (z.startsWith('tune')) return 'tune';
  if (z.startsWith('oe 2.5')) return 'oe25';
  if (z.startsWith('oe 2.0')) return 'oe20';
  if (z.startsWith('queen')) return 'queen';
  if (z.startsWith('piggyback')) return 'piggyback';
  if (z.startsWith('monotube')) return 'monotube';
  if (z.startsWith('adjust')) return 'adjust';
  if (z.startsWith('jumbo')) return 'jumbo';
  return 'other';
}
function sortShockCar(p) {
  return String(p.name || '').replace(/โช๊ค\s*/, '').replace(/^PROFENDER\s*/i, '')
    .replace(/^(Drift|FitZ|TUNE Series|ADJUST 4 STEP|Monotube 2\.0|Bypass|Piggyback 2\.5)\s+/i, '');
}

function productCompare(category) {
  if (category === 'wheels') {
    return (a, b) => sortText(sortBrand(a), sortBrand(b)) || sortText(a.model, b.model)
      || sortRim(a.size) - sortRim(b.size) || sortText(a.size, b.size);
  }
  if (category === 'tires') {
    return (a, b) => sortText(sortBrand(a), sortBrand(b)) || sortText(a.model, b.model)
      || sortRim(a.size) - sortRim(b.size) || sortWidth(a.size) - sortWidth(b.size) || sortText(a.size, b.size);
  }
  if (category === 'shock') {
    return (a, b) => {
      const s = SORT_SHOCK_SERIES.indexOf(sortShockSeries(a)) - SORT_SHOCK_SERIES.indexOf(sortShockSeries(b));
      if (s) return s;
      const ac = SORT_CAR_WORDS.test(a.name) ? 0 : 1;
      const bc = SORT_CAR_WORDS.test(b.name) ? 0 : 1;
      if (ac !== bc) return ac - bc;
      if (ac === 1) return sortPrice(b) - sortPrice(a);
      return ((SORT_VEHICLE[a.vehicle_type] ?? 3) - (SORT_VEHICLE[b.vehicle_type] ?? 3))
        || sortText(sortShockCar(a), sortShockCar(b)) || sortPrice(b) - sortPrice(a);
    };
  }
  return (a, b) => sortPrice(b) - sortPrice(a);
}

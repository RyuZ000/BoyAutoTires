
        // sidebar: brand + price range (js/products.js), like the wheels page.
        // The tire's name is its brand (the model is a separate field), e.g. "TOYO", "BF GOODRICH".
        // Older tires have no model and the whole name in one ("TOYO OPENCOUNTRY H/T2"): brand = first word.
        const brandOf = p => {
            const name = (p.name || '').trim().replace(/\s+/g, ' ');
            return p.model ? name : name.split(' ')[0];
        };
        document.addEventListener('DOMContentLoaded', () => initFilteredProductPage('tires', 'size_asc', {
            getOptions: products => {
                const brands = new Map();
                for (const p of products) {
                    const brand = brandOf(p);
                    const key = brand.toLowerCase();
                    if (!key) continue;
                    if (!brands.has(key)) brands.set(key, { value: key, label: brand.toUpperCase(), count: 0 });
                    brands.get(key).count++;
                }
                return [...brands.values()].sort((a, b) => a.label.localeCompare(b.label));
            },
            matches: (p, value) => brandOf(p).toLowerCase() === value,
            // EV: set by the admin switch "ใส่รถ EV ได้" (vehicle_type = 'ev')
            groups: [
                { id: 'ev', titleKey: 'filter_ev', values: p => [p.vehicle_type === 'ev' ? 'ev' : 'no'],
                  label: v => t(v === 'ev' ? 'filter_ev_yes' : 'filter_ev_no'), sort: a => (a === 'ev' ? -1 : 1) },
            ],
        }));

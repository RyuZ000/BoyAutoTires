
        // sidebar: brand + price range (js/products.js). For wheels the product name is the brand.
        const brandKey = name => (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        document.addEventListener('DOMContentLoaded', () => initFilteredProductPage('wheels', 'newest', {
            getOptions: products => {
                const brands = new Map();
                for (const p of products) {
                    const key = brandKey(p.name);
                    if (!key) continue;
                    if (!brands.has(key)) brands.set(key, { value: key, label: p.name.trim(), count: 0 });
                    brands.get(key).count++;
                }
                return [...brands.values()].sort((a, b) => a.label.localeCompare(b.label));
            },
            matches: (p, value) => brandKey(p.name) === value,
            // rim / width / ET / PCD come from the size text, e.g. "18x8.5 ET+35 5H108/5H114.3" (js/wheel-size.js)
            groups: [
                { id: 'rim', titleKey: 'filter_rim', values: p => parseWheelSize(p.size).rims,
                  label: v => (t('filter_rim_unit') + ' ' + v + '"').trim() },
                { id: 'width', titleKey: 'filter_width', values: p => [parseWheelSize(p.size).width].filter(Boolean) },
                { id: 'et', titleKey: 'filter_et', values: p => [parseWheelSize(p.size).et].filter(Boolean),
                  label: v => 'ET' + v, sort: (a, b) => Number(a) - Number(b) },
                { id: 'pcd', titleKey: 'filter_pcd', values: p => parseWheelSize(p.size).pcd },
            ],
        }));

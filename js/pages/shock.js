
        // sidebar: vehicle type (products.vehicle_type) + price range (js/products.js)
        const VEHICLE_TYPES = [
            { value: 'pickup', key: 'vehicle_pickup' },
            { value: 'sedan', key: 'vehicle_sedan' },
            { value: 'ev', key: 'vehicle_ev' },
        ];
        document.addEventListener('DOMContentLoaded', () => initFilteredProductPage('shock', 'newest', {
            getOptions: products => VEHICLE_TYPES.map(v => ({
                value: v.value,
                label: t(v.key),
                count: products.filter(p => p.vehicle_type === v.value).length,
            })),
            matches: (p, value) => p.vehicle_type === value,
        }));

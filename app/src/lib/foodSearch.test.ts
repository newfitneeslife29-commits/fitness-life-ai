import { describe, expect, it } from 'vitest';
import { offToRow, plausible, usdaToRow } from '../../../supabase/functions/foods/convert';
import { FOODS } from '../data/foods';
import { localHits, mergeHits, rowToFood, valuesAddUp, type CatalogRow, type FoodHit } from './foodSearch';

const row = (over: Partial<CatalogRow> = {}): CatalogRow => ({
    id: 'user:abc', source: 'user', barcode: null, name: 'Pabellón criollo', lang: 'es', brand: '', category: 'dishes',
    kcal: 160, protein: 9, carbs: 18, fat: 6, fiber: 2, portion_grams: 450, portion_label: '1 plato', dish: true, status: 'approved', ...over,
});

describe('Open Food Facts → catalog', () => {
    const product = {
        product_name: 'Yogurt natural', product_name_es: 'Yogur natural', brands: 'Lala, Grupo Lala',
        serving_quantity: '150', serving_size: '1 vaso (150 g)',
        nutriments: { 'energy-kcal_100g': 97, proteins_100g: 3.6, carbohydrates_100g: 4.7, fat_100g: 7.1, fiber_100g: 0 },
    };
    it('keeps the local name, the first brand and the serving', () => {
        const r = offToRow('7501055300075', product, 'es')!;
        expect(r).toMatchObject({ id: 'off:7501055300075', barcode: '7501055300075', name: 'Yogur natural', lang: 'es', brand: 'Lala', kcal: 97, protein: 3.6, portion_grams: 150, portion_label: '1 vaso (150 g)' });
        expect(r.search).toBe('yogur natural lala');
    });
    it('uses kJ when there are no kcal, and 100 g without a serving', () => {
        const r = offToRow('12345678', { product_name: 'Avena', nutriments: { energy_100g: 1590, proteins_100g: 13, carbohydrates_100g: 60, fat_100g: 7 } }, 'en')!;
        expect(r.kcal).toBe(380);
        expect(r).toMatchObject({ portion_grams: 100, portion_label: '100 g', lang: 'en' });
    });
    it('drops bad codes, no name, no energy and impossible values', () => {
        expect(offToRow('123', product, 'es')).toBeNull();
        expect(offToRow('12345678', { ...product, product_name: '', product_name_es: '' }, 'es')).toBeNull();
        expect(offToRow('12345678', { product_name: 'X1', nutriments: { proteins_100g: 3 } }, 'es')).toBeNull();
        expect(offToRow('12345678', { product_name: 'Raro', nutriments: { 'energy-kcal_100g': 900, proteins_100g: 2, carbohydrates_100g: 2, fat_100g: 2 } }, 'es')).toBeNull();
    });
});

describe('USDA → catalog', () => {
    it('reads the search format, and fixes names in capitals', () => {
        const r = usdaToRow({
            fdcId: 2646170, description: 'CHICKEN BREAST, GRILLED', dataType: 'Branded', brandOwner: 'TYSON FOODS',
            servingSize: 112, servingSizeUnit: 'g', householdServingFullText: '4 oz',
            foodNutrients: [
                { nutrientNumber: '208', value: 165, unitName: 'KCAL' }, { nutrientNumber: '203', value: 31, unitName: 'G' },
                { nutrientNumber: '205', value: 0, unitName: 'G' }, { nutrientNumber: '204', value: 3.6, unitName: 'G' },
            ],
        })!;
        expect(r).toMatchObject({ id: 'usda:2646170', name: 'Chicken breast, grilled', brand: 'Tyson foods', kcal: 165, protein: 31, fat: 3.6, portion_grams: 112, portion_label: '4 oz' });
    });
    it("reads a food's page format and the Atwater energy, never kJ", () => {
        const r = usdaToRow({
            fdcId: 1750340, description: 'Apples, fuji, with skin, raw', dataType: 'Foundation',
            foodNutrients: [
                { nutrient: { number: '268', unitName: 'kJ' }, amount: 260 },
                { nutrient: { number: '958', unitName: 'kcal' }, amount: 64.7 },
                { nutrient: { number: '203', unitName: 'g' }, amount: 0.15 },
                { nutrient: { number: '205', unitName: 'g' }, amount: 15.7 },
                { nutrient: { number: '204', unitName: 'g' }, amount: 0.16 },
                { nutrient: { number: '291', unitName: 'g' }, amount: 2.1 },
            ],
        })!;
        expect(r).toMatchObject({ kcal: 64.7, carbs: 15.7, fiber: 2.1, portion_grams: 100, portion_label: '100 g', brand: '' });
    });
    it('drops foods without an id or energy', () => {
        expect(usdaToRow({ description: 'Rice' })).toBeNull();
        expect(usdaToRow({ fdcId: 1, description: 'Rice', foodNutrients: [{ nutrientNumber: '203', value: 2 }] })).toBeNull();
    });
    it('plausible: macros must fit in 100 g and give the calories', () => {
        expect(plausible({ kcal: 100, protein: 10, carbs: 10, fat: 2, fiber: 1 })).toBe(true);
        expect(plausible({ kcal: 100, protein: 60, carbs: 60, fat: 0, fiber: 0 })).toBe(false);
    });
});

describe('layers', () => {
    const egg = FOODS.find(f => f.id === 'huevo')!;
    const catalog = (over: Partial<CatalogRow>): FoodHit => ({ food: rowToFood(row(over)), origin: 'catalog', brand: over.brand || undefined });

    it('the first layer that has a food wins: by id, by source and by name', () => {
        const off: FoodHit = { food: { ...rowToFood(row({ id: 'off:7501055300075', name: 'Yogur natural', brand: 'Lala' })) }, origin: 'off', brand: 'Lala', ref: { source: 'off', code: '7501055300075' } };
        const saved: FoodHit = { ...catalog({ id: 'off:7501055300075', name: 'Yogur natural', brand: 'Lala' }), ref: { source: 'off', code: '7501055300075' } };
        const sameName = catalog({ id: 'user:x', name: 'Pabellón Criollo' });
        const merged = mergeHits([{ food: egg, origin: 'table' }], [saved, catalog({})], [off, sameName]);
        expect(merged.map(h => [h.food.id, h.origin])).toEqual([[egg.id, 'table'], ['off:7501055300075', 'catalog'], ['user:abc', 'catalog']]);
    });

    it('my foods come first and are searched by name and brand', () => {
        const mine = [{ id: 'm1', name: 'Arepa de mi abuela', brand: 'Casa', category: 'dishes', per100: { kcal: 220, protein: 6, carbs: 35, fat: 6, fiber: 2 }, portion: { grams: 120, label: '1 arepa' }, dish: true, catalogId: null, createdAt: '' }];
        const hits = localHits('arepa', null, mine);
        expect(hits[0]).toMatchObject({ origin: 'mine', brand: 'Casa', food: { id: 'mine:m1', category: 'dishes' } });
        expect(hits.some(h => h.origin === 'table')).toBe(true);
        expect(localHits('casa', null, mine)[0].origin).toBe('mine');
        expect(localHits('arepa', 'meat', mine).every(h => h.origin !== 'mine')).toBe(true);
    });

    it('home dishes in Spanish are in the table', () => {
        expect(localHits('pabellon', null)[0].food.category).toBe('dishes');
        expect(localHits('gallo pinto', 'dishes').length).toBeGreaterThan(0);
    });

    it('catalog rows become foods with numbers and a portion', () => {
        const f = rowToFood(row({ kcal: '160.0' as unknown as number, portion_grams: 0, portion_label: '' }));
        expect(f).toMatchObject({ id: 'user:abc', category: 'dishes', per100: { kcal: 160 }, portion: { grams: 100, label: { es: '100 g' } } });
        expect(rowToFood(row({ category: 'nope' })).category).toBe('other');
    });

    it('values add up as the catalog checks them (4/4/9)', () => {
        expect(valuesAddUp({ kcal: 160, protein: 9, carbs: 18, fat: 6 })).toBe(true);
        expect(valuesAddUp({ kcal: 500, protein: 9, carbs: 18, fat: 6 })).toBe(false);
        expect(valuesAddUp({ kcal: 30, protein: 0, carbs: 0, fat: 0 })).toBe(true);
    });
});

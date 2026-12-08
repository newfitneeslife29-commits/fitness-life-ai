// Foods from Open Food Facts and USDA FoodData Central as rows of the food
// catalog (per 100 g). Pure functions: the app's tests use them too.

export interface CatalogRow {
  id: string;
  source: 'off' | 'usda';
  barcode: string | null;
  name: string;
  lang: string;
  brand: string;
  category: 'other';
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  portion_grams: number;
  portion_label: string;
  dish: false;
  status: 'approved';
  search: string;
}

// Lower case, without accents (as the database's food_fold and the app do).
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

const num = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const r1 = (n: number) => Math.round(n * 10) / 10;

// Values that make sense for 100 g; otherwise the food isn't kept.
export const plausible = (r: Pick<CatalogRow, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber'>) =>
  r.kcal <= 950 && r.protein <= 100 && r.carbs <= 100 && r.fat <= 100 && r.fiber <= 100 &&
  r.protein + r.carbs + r.fat + r.fiber <= 105 &&
  // Calories near what the macros give (alcohol and polyols aside, rough).
  Math.abs(r.kcal - (4 * r.protein + 4 * r.carbs + 9 * r.fat)) <= Math.max(60, r.kcal * 0.35);

const portion = (grams: number | null, unit: string | undefined, label: string) =>
  grams && grams >= 5 && grams <= 1000 && (!unit || /^(g|ml|grm|mlt)$/i.test(unit))
    ? { portion_grams: Math.round(grams), portion_label: label.slice(0, 40) }
    : { portion_grams: 100, portion_label: '100 g' };

export type OffProduct = {
  code?: string; product_name?: string; generic_name?: string; brands?: string;
  serving_quantity?: number | string; serving_quantity_unit?: string; serving_size?: string;
  nutriments?: Record<string, number | string | undefined>;
  [name: `product_name_${string}`]: string | undefined;
};

export const offToRow = (code: string, p: OffProduct, lang: string): CatalogRow | null => {
  if (!/^\d{8,14}$/.test(code)) return null;
  const localName = (p[`product_name_${lang}`] ?? '').trim();
  const name = (localName || p.product_name || p.product_name_en || p.generic_name || '').trim().slice(0, 120);
  if (name.length < 2) return null;
  const n = p.nutriments ?? {};
  const energy = num(n['energy-kcal_100g']) ?? (num(n.energy_100g) !== null ? num(n.energy_100g)! / 4.184 : null);
  if (energy === null) return null;
  const brand = (p.brands ?? '').split(',')[0].trim().slice(0, 80);
  const row: CatalogRow = {
    id: `off:${code}`, source: 'off', barcode: code, name, lang: localName ? lang : 'en', brand, category: 'other',
    kcal: r1(energy), protein: r1(num(n.proteins_100g) ?? 0), carbs: r1(num(n.carbohydrates_100g) ?? 0),
    fat: r1(num(n.fat_100g) ?? 0), fiber: r1(num(n.fiber_100g) ?? 0),
    ...portion(num(p.serving_quantity), p.serving_quantity_unit, (p.serving_size ?? '').trim() || '1 porción'),
    dish: false, status: 'approved', search: fold(`${name} ${brand}`),
  };
  return plausible(row) ? row : null;
};

// USDA: the search answers { nutrientNumber, value }, a food's page
// { nutrient: { number }, amount }; both per 100 g.
type UsdaNutrient = { nutrientNumber?: string; value?: number; unitName?: string; nutrient?: { number?: string; unitName?: string }; amount?: number };
export type UsdaFood = {
  fdcId?: number; description?: string; dataType?: string; brandOwner?: string; brandName?: string;
  servingSize?: number; servingSizeUnit?: string; householdServingFullText?: string; foodNutrients?: UsdaNutrient[];
};

const usdaValue = (food: UsdaFood, numbers: string[]) => {
  for (const number of numbers) {
    const hit = food.foodNutrients?.find(x => (x.nutrientNumber ?? x.nutrient?.number) === number);
    const unit = (hit?.unitName ?? hit?.nutrient?.unitName ?? '').toLowerCase();
    const value = num(hit?.value ?? hit?.amount);
    if (value !== null && unit !== 'kj') return value;
  }
  return null;
};

// "CHICKEN BREAST, GRILLED" → "Chicken breast, grilled" (branded names come in capitals).
const sentence = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

export const usdaToRow = (f: UsdaFood): CatalogRow | null => {
  if (!f.fdcId || !f.description) return null;
  // Energy: kcal (208), else the Atwater factors (957, 958) of Foundation foods.
  const kcal = usdaValue(f, ['208', '957', '958']);
  if (kcal === null) return null;
  const name = sentence(f.description.trim()).slice(0, 120);
  const brand = sentence((f.brandName || f.brandOwner || '').trim()).slice(0, 80);
  const row: CatalogRow = {
    id: `usda:${f.fdcId}`, source: 'usda', barcode: null, name, lang: 'en', brand, category: 'other',
    kcal: r1(kcal), protein: r1(usdaValue(f, ['203']) ?? 0), carbs: r1(usdaValue(f, ['205']) ?? 0),
    fat: r1(usdaValue(f, ['204']) ?? 0), fiber: r1(usdaValue(f, ['291']) ?? 0),
    ...portion(num(f.servingSize), f.servingSizeUnit, (f.householdServingFullText ?? '').trim() || '1 serving'),
    dish: false, status: 'approved', search: fold(`${name} ${brand}`),
  };
  return plausible(row) ? row : null;
};

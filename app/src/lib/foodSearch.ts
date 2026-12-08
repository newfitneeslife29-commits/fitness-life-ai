import { FOOD_CATEGORIES, searchFoods, type Food, type FoodCategory } from '../data/foods';
import { getLang, type Lang } from '../i18n';
import type { MyFood } from '../store/types';
import { productToFood, type OffProduct } from './barcode';
import { backendAvailable, getSessionClient, getSupabase } from './supabase';

// Food search in layers, so it grows with use:
//   1. the app's own table (instant, offline), and the foods the person added;
//   2. our shared catalog (lib: the food_catalog table);
//   3. Open Food Facts (packaged foods, worldwide) and USDA FoodData Central
//      (generic foods and US brands), when the first two find little.
// A food picked from 3 is saved into 2 (the foods function fetches it from
// its source), so the catalog answers more each time without going out.

export type FoodOrigin = 'table' | 'mine' | 'catalog' | 'off' | 'usda';
export type FoodRef = { source: 'off'; code: string } | { source: 'usda'; fdcId: number };

export interface FoodHit {
    food: Food;
    origin: FoodOrigin;
    brand?: string;
    pending?: boolean; // added by the person, waiting for review
    ref?: FoodRef; // where to save it from
}

// Fewer than this from the table and the catalog: the open databases are asked too.
export const FEW_RESULTS = 8;

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const same = (name: string) => ({ es: name, en: name, pt: name });
const category = (c: string): FoodCategory => (FOOD_CATEGORIES.includes(c as FoodCategory) ? c as FoodCategory : 'other');

// ---------- 1. The table and my foods ----------

export const myFoodToFood = (f: MyFood): Food => ({
    id: `mine:${f.id}`, category: category(f.category), name: same(f.name), per100: f.per100,
    portion: { grams: f.portion.grams, label: same(f.portion.label || '1') },
});

export const localHits = (query: string, cat: FoodCategory | null, mine: MyFood[] = []): FoodHit[] => {
    const q = fold(query);
    const own = mine
        .filter(f => (!cat || category(f.category) === cat) && (!q || fold(`${f.name} ${f.brand}`).includes(q)))
        .map(f => ({ food: myFoodToFood(f), origin: 'mine' as const, brand: f.brand || undefined }));
    return [...own, ...searchFoods(query, cat).map(food => ({ food, origin: 'table' as const }))];
};

// ---------- 2. The shared catalog ----------

export interface CatalogRow {
    id: string; source: 'off' | 'usda' | 'user'; barcode: string | null; name: string; lang: string; brand: string; category: string;
    kcal: number; protein: number; carbs: number; fat: number; fiber: number; portion_grams: number; portion_label: string;
    dish: boolean; status: 'approved' | 'pending' | 'rejected'; created_at?: string;
}

const n = (v: unknown) => Number(v) || 0;
export const rowToFood = (r: CatalogRow): Food => ({
    id: r.id, category: category(r.category), name: same(r.name),
    per100: { kcal: Math.round(n(r.kcal)), protein: n(r.protein), carbs: n(r.carbs), fat: n(r.fat), fiber: n(r.fiber) },
    portion: { grams: n(r.portion_grams) || 100, label: same(r.portion_label || '100 g') },
});

const refOf = (r: CatalogRow): FoodRef | undefined =>
    r.source === 'off' && r.barcode ? { source: 'off', code: r.barcode }
        : r.source === 'usda' ? { source: 'usda', fdcId: Number(r.id.slice(5)) } : undefined;

const rowHit = (r: CatalogRow, origin: FoodOrigin): FoodHit => ({
    food: rowToFood(r), origin, brand: r.brand || undefined, pending: r.status === 'pending', ref: refOf(r),
});

export const searchCatalog = async (query: string): Promise<FoodHit[]> => {
    if (!backendAvailable() || fold(query).length < 2) return [];
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('food_search', { p_query: query.trim(), p_limit: 30 });
    if (error) {
        if (error.code === 'PGRST202') return []; // not deployed yet
        throw error;
    }
    return ((data ?? []) as CatalogRow[]).map(r => rowHit(r, 'catalog'));
};

export const catalogByBarcode = async (code: string): Promise<FoodHit | null> => {
    if (!backendAvailable()) return null;
    try {
        const supabase = await getSupabase();
        const { data } = await supabase.rpc('food_by_barcode', { p_code: code });
        const row = (data as CatalogRow[] | null)?.[0];
        return row ? rowHit(row, 'catalog') : null;
    } catch {
        return null;
    }
};

// ---------- 3. The open databases ----------

const OFF_FIELDS = ['code', 'product_name', 'product_name_es', 'product_name_en', 'product_name_pt', 'generic_name', 'brands', 'serving_quantity', 'serving_quantity_unit', 'nutriments'];

// Open Food Facts is asked from the phone: its search is limited per address,
// so each person's phone counts on its own.
// The same search again (typing back, a new visit) answers from memory: the
// open databases limit how often they're asked.
const remembered = new Map<string, Promise<FoodHit[]>>();
const once = (key: string, ask: () => Promise<FoodHit[]>) => {
    const known = remembered.get(key);
    if (known) return known;
    const asked = ask();
    remembered.set(key, asked);
    if (remembered.size > 50) remembered.delete(remembered.keys().next().value!);
    asked.catch(() => remembered.delete(key));
    return asked;
};

export const searchOff = (query: string, lang: Lang = getLang()): Promise<FoodHit[]> => once(`off|${lang}|${fold(query)}`, () => askOff(query, lang));

const askOff = async (query: string, lang: Lang): Promise<FoodHit[]> => {
    const url = new URL('https://world.openfoodfacts.org/cgi/search.pl');
    url.search = new URLSearchParams({
        search_terms: query.trim(), search_simple: '1', action: 'process', json: '1', page_size: '24', lc: lang, fields: OFF_FIELDS.join(','),
    }).toString();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open Food Facts: HTTP ${res.status}`);
    const data = await res.json() as { products?: (OffProduct & { code?: string })[] };
    const hits: FoodHit[] = [];
    for (const p of data.products ?? []) {
        if (!p.code || !/^\d{8,14}$/.test(p.code)) continue;
        const found = productToFood(p.code, p, lang);
        if (typeof found === 'string') continue;
        hits.push({ food: found.food, origin: 'off', brand: found.brand || undefined, ref: { source: 'off', code: p.code } });
    }
    return hits;
};

// USDA through our function (its key stays on the server).
export const searchUsda = (query: string): Promise<FoodHit[]> => (backendAvailable() ? once(`usda|${fold(query)}`, () => askUsda(query)) : Promise.resolve([]));

const askUsda = async (query: string): Promise<FoodHit[]> => {
    const supabase = await getSessionClient();
    const { data, error } = await supabase.functions.invoke('foods', { body: { action: 'usda', query: query.trim() } });
    if (error) throw error;
    return (((data as { foods?: CatalogRow[] })?.foods) ?? []).map(r => rowHit(r, 'usda'));
};

// The same food once: the first layer that has it wins (the catalog keeps
// the open databases' ids, so a saved food isn't shown twice).
export const mergeHits = (...layers: FoodHit[][]): FoodHit[] => {
    const seen = new Set<string>();
    const out: FoodHit[] = [];
    for (const hit of layers.flat()) {
        const keys = [hit.food.id, hit.ref ? `${hit.ref.source}:${hit.ref.source === 'off' ? hit.ref.code : hit.ref.fdcId}` : '',
            `${fold(hit.food.name.es)}|${fold(hit.brand ?? '')}`].filter(Boolean);
        if (keys.some(k => seen.has(k))) continue;
        keys.forEach(k => seen.add(k));
        out.push(hit);
    }
    return out;
};

// ---------- Growing the catalog ----------

// A food was logged: from the open databases it's saved into the catalog;
// from the catalog it ranks higher. Never in the person's way.
export const rememberFood = async (hit: FoodHit) => {
    if (!backendAvailable()) return;
    try {
        const supabase = await getSessionClient();
        if (hit.origin === 'catalog') await supabase.rpc('food_used', { p_id: hit.food.id });
        else if ((hit.origin === 'off' || hit.origin === 'usda') && hit.ref) {
            await supabase.functions.invoke('foods', { body: { action: 'save', ...hit.ref, lang: getLang() } });
        }
    } catch { /* the catalog grows next time */ }
};

export type CreateFoodError = 'bad_values' | 'too_many' | 'failed';

export interface NewFood {
    name: string; brand: string; category: FoodCategory; per100: Food['per100']; portion: { grams: number; label: string }; dish: boolean;
}

// A food the person adds, sent for review: its catalog id.
export const createCatalogFood = async (f: NewFood): Promise<string> => {
    const supabase = await getSessionClient();
    const { data, error } = await supabase.rpc('food_create', {
        p_name: f.name, p_brand: f.brand, p_category: f.category, p_kcal: f.per100.kcal, p_protein: f.per100.protein,
        p_carbs: f.per100.carbs, p_fat: f.per100.fat, p_fiber: f.per100.fiber, p_portion_grams: f.portion.grams,
        p_portion_label: f.portion.label, p_dish: f.dish, p_lang: getLang(),
    });
    if (error) {
        const known = (['bad_values', 'too_many'] as const).find(k => error.message?.includes(k));
        throw new Error(known ?? 'failed');
    }
    return String(data);
};

// Calories near what the macros give (as the catalog checks): 4/4/9 kcal per gram.
export const valuesAddUp = (m: { kcal: number; protein: number; carbs: number; fat: number }) =>
    Math.abs(m.kcal - (4 * m.protein + 4 * m.carbs + 9 * m.fat)) <= Math.max(40, m.kcal * 0.3);

// ---------- The team's review ----------

export const fetchPendingFoods = async (): Promise<CatalogRow[]> => {
    const supabase = await getSessionClient();
    const { data, error } = await supabase.rpc('food_pending');
    if (error) throw error;
    return (data ?? []) as CatalogRow[];
};

export const reviewFood = async (id: string, approve: boolean) => {
    const supabase = await getSessionClient();
    const { error } = await supabase.rpc('food_review', { p_id: id, p_approve: approve });
    if (error) throw error;
};

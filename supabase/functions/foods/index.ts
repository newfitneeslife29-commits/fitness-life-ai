// The food catalog's door to the big open databases.
//
// Deploy:  supabase functions deploy foods
// Secrets: FDC_API_KEY (free, https://fdc.nal.usda.gov/api-key-signup); without
//          it the shared DEMO_KEY is used, which allows few searches an hour.
//
// Request body (JSON), with a session (anonymous is fine):
//   { action: 'usda', query }                  → { foods: CatalogRow[] } (not saved)
//   { action: 'save', source: 'off', code, lang } → { food: CatalogRow }
//   { action: 'save', source: 'usda', fdcId }     → { food: CatalogRow }
// 'save' fetches the food from its source (the values are the source's, not
// the app's) and keeps it in the catalog, so the next search finds it there.
// Errors: { error } with 400/404/502: bad_request · not_found · failed
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { corsHeaders, json } from '../_shared/cors.ts';
import { offToRow, usdaToRow, type CatalogRow, type OffProduct, type UsdaFood } from './convert.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const FDC_API_KEY = Deno.env.get('FDC_API_KEY') || 'DEMO_KEY';
// Open Food Facts asks apps to say who they are.
const OFF_HEADERS = { 'User-Agent': 'FitnessLife/1.0 (https://newfitneeslife29-commits.github.io/fitness-life-ai/)' };
const OFF_FIELDS = ['code', 'product_name', 'product_name_es', 'product_name_en', 'product_name_pt', 'generic_name', 'brands',
  'serving_quantity', 'serving_quantity_unit', 'serving_size', 'nutriments'].join(',');

const usdaSearch = async (query: string): Promise<CatalogRow[]> => {
  const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
  url.searchParams.set('api_key', FDC_API_KEY);
  url.searchParams.set('query', query);
  url.searchParams.set('pageSize', '25');
  url.searchParams.set('dataType', 'Foundation,SR Legacy,Survey (FNDDS),Branded');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA ${res.status}`);
  const data = await res.json() as { foods?: UsdaFood[] };
  return (data.foods ?? []).map(usdaToRow).filter((r): r is CatalogRow => r !== null).slice(0, 20);
};

const fetchOff = async (code: string, lang: string) => {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`, { headers: OFF_HEADERS });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts ${res.status}`);
  const data = await res.json() as { status?: number; product?: OffProduct };
  return data.status === 1 && data.product ? offToRow(code, data.product, lang) : null;
};

const fetchUsda = async (fdcId: number) => {
  const res = await fetch(`https://api.nal.usda.gov/fdc/v1/food/${fdcId}?api_key=${encodeURIComponent(FDC_API_KEY)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`USDA ${res.status}`);
  return usdaToRow(await res.json() as UsdaFood);
};

// Kept in the catalog: new, or one more use.
const keep = async (row: CatalogRow) => {
  const { data: existing } = await admin.from('food_catalog').select('id, uses').eq('id', row.id).maybeSingle();
  if (existing) {
    await admin.from('food_catalog').update({ uses: existing.uses + 1 }).eq('id', row.id);
    return;
  }
  const { error } = await admin.from('food_catalog').insert({ ...row, uses: 1 });
  // Saved by someone else a moment ago: fine.
  if (error && error.code !== '23505') throw error;
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;

  try {
    if (body.action === 'usda') {
      const query = String(body.query ?? '').trim().slice(0, 80);
      if (query.length < 2) return json({ error: 'bad_request' }, 400);
      return json({ foods: await usdaSearch(query) });
    }
    if (body.action === 'save') {
      const lang = /^[a-z]{2}$/.test(String(body.lang ?? '')) ? String(body.lang) : 'es';
      let row: CatalogRow | null = null;
      if (body.source === 'off' && /^\d{8,14}$/.test(String(body.code ?? ''))) row = await fetchOff(String(body.code), lang);
      else if (body.source === 'usda' && Number.isInteger(body.fdcId) && Number(body.fdcId) > 0) row = await fetchUsda(Number(body.fdcId));
      else return json({ error: 'bad_request' }, 400);
      if (!row) return json({ error: 'not_found' }, 404);
      await keep(row);
      return json({ food: row });
    }
    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'failed' }, 502);
  }
});

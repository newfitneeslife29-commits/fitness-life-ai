// Trend sources that are public, free and allow browser requests (CORS):
// Wikipedia's most-read articles and Hacker News top stories.
export interface Trend { title: string; source: string; url: string; score?: number }

const SKIP = /^(Especial:|Special:|Wikipedia:|Portal:|Anexo:|Main_Page|Página_principal|Archivo:|File:|Ayuda:|Help:|Usuario:|User:|Categoría:|Category:|-)/i;

export async function wikipediaTrends(lang: 'es' | 'en', limit = 15): Promise<Trend[]> {
  for (let back = 1; back <= 3; back++) {
    const d = new Date(Date.now() - back * 86400000);
    const y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, '0'), day = String(d.getUTCDate()).padStart(2, '0');
    try {
      const res = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang}.wikipedia/all-access/${y}/${m}/${day}`);
      if (!res.ok) continue;
      const j = await res.json();
      const arts = (j.items?.[0]?.articles ?? []) as { article: string; views: number }[];
      return arts.filter((a) => !SKIP.test(a.article)).slice(0, limit).map((a) => ({
        title: a.article.replace(/_/g, ' '), source: 'Wikipedia', url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(a.article)}`, score: a.views,
      }));
    } catch { /* try previous day */ }
  }
  return [];
}

export async function hackerNewsTrends(limit = 10): Promise<Trend[]> {
  try {
    const ids: number[] = await (await fetch('https://hacker-news.firebaseio.com/v0/topstories.json')).json();
    const items = await Promise.all(ids.slice(0, limit).map((id) => fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then((r) => r.json())));
    return items.filter(Boolean).map((i) => ({ title: i.title, source: 'Hacker News', url: i.url ?? `https://news.ycombinator.com/item?id=${i.id}`, score: i.score }));
  } catch { return []; }
}

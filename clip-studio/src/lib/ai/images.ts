import { rng, pick } from '../util';

// Image sources, all free for the user:
//  - pollinations: free public image-generation API (open models such as FLUX), no account; rate-limited.
//  - local: Stable Diffusion on the user's own PC (AUTOMATIC1111 / Forge with --api --cors-allow-origins).
//  - stock: Openverse, openly licensed (Creative Commons) photos, with credit.
//  - art: abstract backgrounds drawn on the device; always works offline.
export type ImageProvider = 'pollinations' | 'local' | 'stock' | 'art';
export interface ImageSettings { provider: ImageProvider; localUrl: string }
const KEY = 'cs-images';
export function getImageSettings(): ImageSettings {
  const def: ImageSettings = { provider: 'pollinations', localUrl: 'http://127.0.0.1:7860' };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return def; }
}
export function setImageSettings(s: ImageSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }

export interface GenImage { blob: Blob; credit?: string; provider: ImageProvider }
export const STYLES: Record<string, string> = {
  cinematic: 'cinematic lighting, dramatic, film still, 35mm, highly detailed',
  photo: 'photorealistic, natural light, sharp focus, high detail',
  anime: 'anime style, vibrant colors, detailed illustration',
  '3d': '3d render, pixar style, soft lighting, octane render',
  horror: 'dark, eerie, horror atmosphere, fog, low light, cinematic',
  watercolor: 'watercolor painting, soft pastel colors',
  comic: 'comic book style, bold ink lines, halftone',
  minimal: 'minimalist flat illustration, clean shapes',
};

async function withTimeout(p: Promise<Response>, ms: number) {
  return Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export async function pollinations(prompt: string, w: number, h: number, seed: number): Promise<GenImage> {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true&model=flux`;
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await withTimeout(fetch(url), 45_000);
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 6000 * (attempt + 1))); continue; }
      if (!res.ok) throw new Error(`Pollinations ${res.status}`);
      const blob = await res.blob();
      if (!blob.type.startsWith('image')) throw new Error('Respuesta no válida');
      return { blob, provider: 'pollinations', credit: 'Pollinations.ai (FLUX)' };
    } catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('Pollinations no respondió');
}

export async function localSD(prompt: string, w: number, h: number, seed: number, baseUrl: string): Promise<GenImage> {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/sdapi/v1/txt2img`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, negative_prompt: 'blurry, lowres, watermark, text, deformed', width: Math.round(w / 8) * 8, height: Math.round(h / 8) * 8, steps: 22, seed, cfg_scale: 6 }),
  });
  if (!res.ok) throw new Error(`Stable Diffusion local respondió ${res.status}`);
  const j = await res.json();
  const b64 = j.images?.[0];
  if (!b64) throw new Error('Sin imagen');
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return { blob: new Blob([bin], { type: 'image/png' }), provider: 'local', credit: 'Stable Diffusion (local)' };
}

export interface StockResult { url: string; thumb: string; title: string; creator: string; license: string; source: string; landing: string }
export async function searchStock(q: string, n = 12): Promise<StockResult[]> {
  const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial,modification&page_size=${n}&mature=false`);
  if (!res.ok) throw new Error(`Openverse ${res.status}`);
  const j = await res.json();
  return (j.results ?? []).map((r: any) => ({
    url: r.url, thumb: r.thumbnail || `https://api.openverse.org/v1/images/${r.id}/thumb/`, title: r.title, creator: r.creator ?? '',
    license: `${(r.license ?? '').toUpperCase()} ${r.license_version ?? ''}`.trim(), source: r.source, landing: r.foreign_landing_url,
  }));
}
export async function fetchStock(r: StockResult): Promise<GenImage> {
  const credit = `“${r.title}” — ${r.creator || 'autor desconocido'} (${r.license}, vía Openverse)`;
  for (const u of [r.url, r.thumb]) {
    try {
      const res = await withTimeout(fetch(u, { mode: 'cors' }), 30_000);
      if (res.ok) { const blob = await res.blob(); if (blob.type.startsWith('image')) return { blob, credit, provider: 'stock' }; }
    } catch { /* try thumbnail */ }
  }
  throw new Error('No se pudo descargar la imagen');
}

const PALETTES = [
  ['#0f0c29', '#302b63', '#ff9a3c'], ['#141e30', '#243b55', '#ffb066'], ['#200122', '#6f0000', '#ff6a00'], ['#000000', '#434343', '#ffe2c4'],
  ['#0b132b', '#1c2541', '#5bc0be'], ['#1a2a6c', '#b21f1f', '#fdbb2d'], ['#232526', '#414345', '#ff9a3c'], ['#16222a', '#3a6073', '#f8b500'],
];
/** Abstract art drawn locally (gradients, light shapes, grain). */
export async function proceduralArt(prompt: string, w: number, h: number, seed: number): Promise<GenImage> {
  const r = rng(seed + [...prompt].reduce((a, c) => a + c.charCodeAt(0), 0));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const [a, b, accent] = pick(r, PALETTES);
  const g = ctx.createLinearGradient(0, 0, w * r(), h);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const x = r() * w, y = r() * h, rad = (0.15 + r() * 0.5) * Math.max(w, h);
    const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, i % 3 === 0 ? accent + '55' : '#ffffff18'); rg.addColorStop(1, '#00000000');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = accent + '40'; ctx.lineWidth = Math.max(w, h) / 400;
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(r() * w, r() * h, r() * Math.max(w, h) * 0.4, 0, Math.PI * 2); ctx.stroke(); }
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) { const n = (r() - 0.5) * 18; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise<Blob>((res) => c.toBlob((bb) => res(bb!), 'image/jpeg', 0.9));
  return { blob, provider: 'art', credit: 'Arte generado en el dispositivo' };
}

/** Generates one image with the chosen provider, falling back to free alternatives. */
export async function generateImage(prompt: string, w: number, h: number, seed: number, s = getImageSettings(), skip?: Set<ImageProvider>): Promise<GenImage & { fellBack?: boolean }> {
  const order: ImageProvider[] = [s.provider, ...(['pollinations', 'stock', 'art'] as ImageProvider[]).filter((p) => p !== s.provider)];
  for (const p of order) {
    if (skip?.has(p)) continue;
    try {
      if (p === 'pollinations') return { ...(await pollinations(prompt, w, h, seed)), fellBack: p !== s.provider };
      if (p === 'local') return { ...(await localSD(prompt, w, h, seed, s.localUrl)), fellBack: p !== s.provider };
      if (p === 'stock') {
        // Main subject words of the prompt, without style words.
        const q = prompt.split(',')[0].replace(/\b(close-up|wide shot|aerial view|of|the|a|an|in|on|at|with|cinematic|photo|shot)\b/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
        const res = await searchStock(q, 6);
        if (res.length) return { ...(await fetchStock(res[seed % res.length])), fellBack: p !== s.provider };
      }
      if (p === 'art') return { ...(await proceduralArt(prompt, w, h, seed)), fellBack: p !== s.provider };
    } catch { skip?.add(p); /* next provider; skipped for the rest of this video */ }
  }
  return { ...(await proceduralArt(prompt, w, h, seed)), fellBack: true };
}

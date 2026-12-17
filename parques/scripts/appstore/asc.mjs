/**
 * Cliente mínimo de la API de App Store Connect (JWT ES256 con la clave .p8, sin dependencias).
 * Variables: KEY_ID, ISSUER_ID, PRIVATE_KEY (contenido del .p8).
 */
import { createSign, createPrivateKey } from 'node:crypto';

const BASE = 'https://api.appstoreconnect.apple.com';
let cached = { token: '', exp: 0 };

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function token() {
  const now = Math.floor(Date.now() / 1000);
  if (cached.token && cached.exp - now > 60) return cached.token;
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: process.env.KEY_ID, typ: 'JWT' }));
  const exp = now + 15 * 60;
  const payload = b64url(JSON.stringify({ iss: process.env.ISSUER_ID, iat: now, exp, aud: 'appstoreconnect-v1' }));
  const key = createPrivateKey(process.env.PRIVATE_KEY.replace(/\\n/g, '\n'));
  const sig = createSign('SHA256').update(`${header}.${payload}`).sign({ key, dsaEncoding: 'ieee-p1363' });
  cached = { token: `${header}.${payload}.${b64url(sig)}`, exp };
  return cached.token;
}

export async function api(method, path, body) {
  const url = path.startsWith('http') ? path : BASE + path;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status >= 500 || r.status === 429) {
      await new Promise((res) => setTimeout(res, 3000 * (attempt + 1)));
      continue;
    }
    const text = await r.text();
    const json = text ? JSON.parse(text) : null;
    if (!r.ok) {
      const msg = json?.errors?.map((e) => `${e.code}: ${e.detail ?? e.title}${e.source ? ' ' + JSON.stringify(e.source) : ''}`).join(' | ') ?? text;
      const err = new Error(`${method} ${path} → ${r.status} ${msg}`);
      err.status = r.status;
      err.body = json;
      throw err;
    }
    return json;
  }
  throw new Error(`${method} ${path}: el servidor de Apple no responde`);
}

export const get = (p) => api('GET', p);
export const post = (p, b) => api('POST', p, b);
export const patch = (p, b) => api('PATCH', p, b);
export const del = (p) => api('DELETE', p);

/** Recorre todas las páginas de una lista. */
export async function all(path) {
  const out = [];
  let next = path;
  while (next) {
    const r = await get(next);
    out.push(...(r.data ?? []));
    next = r.links?.next ?? null;
  }
  return out;
}

// Publishes to Google Play through the Play Developer API: uploads the App
// Bundle to a track with the release notes, and (with LISTING) updates the
// store texts and phone screenshots, then sends it all for review.
//
//   node play-publish.mjs
//
// Reads from the environment:
// - PLAY_SERVICE_ACCOUNT_JSON: the service account's JSON key (it must be a
//   user of the app in Play Console, with release and store listing rights).
// - AAB: the .aab file to upload (empty: only the store listing).
// - TRACK: production (default), beta, alpha or internal.
// - LISTING: "true" to also send the texts (short and full description) from
//   store/textos-tiendas.md and the screenshots in store/google-play/<es|en|pt>.
// - DRY_RUN: "true" to only show what is there.
import { createSign } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

process.on('uncaughtException', e => {
    console.log(`::error::${String(e.stack ?? e).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exit(1);
});

const PACKAGE = 'com.fitnesslife.app';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}`;
const { PLAY_SERVICE_ACCOUNT_JSON = '', AAB = '', TRACK = 'production' } = process.env;
const LISTING = process.env.LISTING === 'true';
const DRY_RUN = process.env.DRY_RUN === 'true';
const SHOTS_DIR = 'store/google-play';

const notice = text => console.log(`::notice::${text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);

// The texts, from store/textos-tiendas.md. In each language section the code
// blocks come in this order: App Store promotional text, keywords and ending,
// Play's short description, Play's ending, the description, What's New.
function storeTexts(file = 'store/textos-tiendas.md') {
    const md = readFileSync(file, 'utf8');
    const out = {};
    for (const [lang, heading] of [['es', '## Español'], ['en', '## English'], ['pt', '## Português']]) {
        const from = md.indexOf(`\n${heading}\n`);
        if (from < 0) throw new Error(`${file}: no "${heading}" section.`);
        const next = md.indexOf('\n## ', from + heading.length + 2);
        const blocks = [...md.slice(from, next < 0 ? undefined : next).matchAll(/```\n([\s\S]*?)\n```/g)].map(m => m[1].trim());
        if (blocks.length !== 7) throw new Error(`${file}: "${heading}" has ${blocks.length} code blocks, expected 7.`);
        const [, , , shortDescription, playEnding, description, whatsNew] = blocks;
        out[lang] = { shortDescription, fullDescription: `${description}\n\n${playEnding}`, whatsNew };
        for (const [field, max] of [['shortDescription', 80], ['fullDescription', 4000], ['whatsNew', 500]])
            if (out[lang][field].length > max) throw new Error(`${lang} ${field}: ${out[lang][field].length} characters, Google Play allows ${max}.`);
    }
    return out;
}
const TEXTS = storeTexts();

if (!PLAY_SERVICE_ACCOUNT_JSON.trim()) throw new Error('PLAY_SERVICE_ACCOUNT_JSON is empty.');
const account = JSON.parse(PLAY_SERVICE_ACCOUNT_JSON);

let accessToken;
async function token() {
    if (accessToken && accessToken.expires > Date.now() + 60_000) return accessToken.value;
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const aud = account.token_uri ?? 'https://oauth2.googleapis.com/token';
    const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
        iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud, iat: now, exp: now + 3600,
    })}`;
    const jwt = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')}`;
    const res = await fetch(aud, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Google sign-in for ${account.client_email} → ${res.status} ${json.error ?? ''} ${json.error_description ?? ''}`);
    accessToken = { value: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
    return accessToken.value;
}

class ApiError extends Error {
    constructor(message, status) { super(message); this.status = status; }
}

async function api(method, url, body, contentType = 'application/json') {
    let res;
    for (let attempt = 1; ; attempt++) {
        res = await fetch(url.startsWith('http') ? url : `${API}${url}`, {
            method,
            headers: { Authorization: `Bearer ${await token()}`, ...(body !== undefined ? { 'Content-Type': contentType } : {}) },
            body: body === undefined ? undefined : contentType === 'application/json' ? JSON.stringify(body) : body,
        });
        if (res.status < 500 || attempt === 4) break;
        console.log(`${method} ${url} → ${res.status}, trying again`);
        await new Promise(r => setTimeout(r, attempt * 5000));
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) throw new ApiError(`${method} ${url.replace(API, '').replace(UPLOAD, '(upload)')} → ${res.status}\n${json.error?.message ?? text}`, res.status);
    return json;
}

const edit = await api('POST', '/edits', {});
const e = `/edits/${edit.id}`;
const details = await api('GET', `${e}/details`);
const listings = (await api('GET', `${e}/listings`)).listings ?? [];
const tracks = (await api('GET', `${e}/tracks`)).tracks ?? [];
notice(`Google Play: default language ${details.defaultLanguage}; listings: ${listings.map(l => l.language).join(', ') || 'none'}\n` +
    tracks.map(t => `${t.track}: ${(t.releases ?? []).map(r => `${r.name ?? ''} [${(r.versionCodes ?? []).join(',')}] ${r.status}`).join('; ') || '-'}`).join('\n'));
if (DRY_RUN) {
    await api('DELETE', e);
    console.log('Dry run: nothing changed.');
    process.exit(0);
}

// The App Bundle.
let versionCode;
if (AAB) {
    const bundle = await api('POST', `${UPLOAD}${e}/bundles?uploadType=media`, readFileSync(AAB), 'application/octet-stream');
    versionCode = bundle.versionCode;
    console.log(`Uploaded ${AAB}: version code ${versionCode}`);
}

// Texts and screenshots, in the languages the listing has (es-419, es-ES,
// en-US, pt-BR...): Spanish, English and Portuguese ones get theirs.
const langs = listings.length ? listings : [{ language: details.defaultLanguage }];
if (LISTING) {
    const done = [];
    for (const listing of langs) {
        const t = TEXTS[listing.language.slice(0, 2)];
        if (!t) continue;
        await api('PUT', `${e}/listings/${listing.language}`, {
            language: listing.language, title: listing.title, shortDescription: t.shortDescription, fullDescription: t.fullDescription,
        });
        const dir = join(SHOTS_DIR, listing.language.slice(0, 2));
        const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
        await api('DELETE', `${e}/listings/${listing.language}/phoneScreenshots`);
        for (const name of files)
            await api('POST', `${UPLOAD}${e}/listings/${listing.language}/phoneScreenshots?uploadType=media`, readFileSync(join(dir, name)), 'image/png');
        done.push(`${listing.language}: texts and ${files.length} screenshots from ${dir}`);
    }
    notice(`Store listing: ${done.join(' · ') || 'no Spanish, English or Portuguese listing'}`);
}

if (versionCode) {
    const releaseNotes = langs.map(l => ({ language: l.language, text: TEXTS[l.language.slice(0, 2)]?.whatsNew })).filter(n => n.text);
    await api('PUT', `${e}/tracks/${TRACK}`, {
        track: TRACK, releases: [{ versionCodes: [String(versionCode)], status: 'completed', releaseNotes }],
    });
    console.log(`Version code ${versionCode} on ${TRACK}, with notes in ${releaseNotes.map(n => n.language).join(', ')}`);
}

// Send it: straight to review when Play allows it; otherwise it stays saved
// and someone presses "Send for review" in Play Console (Publishing overview).
try {
    await api('POST', `${e}:commit`);
    notice(`Sent to Google Play review${versionCode ? `: version code ${versionCode} on ${TRACK}` : ''}${LISTING ? ', with the new store listing' : ''}. It goes live when Google approves it.`);
} catch (err) {
    if (!(err instanceof ApiError) || !/changesNotSentForReview/.test(err.message)) throw err;
    await api('POST', `${e}:commit?changesNotSentForReview=true`);
    console.log('::warning::Saved in Google Play, but Play wants the changes sent for review by hand: Play Console → Publishing overview → Send changes for review.');
}

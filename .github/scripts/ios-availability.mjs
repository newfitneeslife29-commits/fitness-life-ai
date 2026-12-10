// Shows in which countries (App Store "territories") the app is on sale and,
// with MAKE_AVAILABLE, turns more of them on.
//
// Reads KEY_ID, ISSUER_ID, KEY_PATH (the .p8) from the environment, and
// MAKE_AVAILABLE: empty to only show, "all" for every country Apple allows,
// or territory codes separated by commas, e.g. "DEU,FRA,JPN".
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.on('uncaughtException', e => {
    console.log(`::error::${String(e.stack ?? e).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exit(1);
});

const BUNDLE = 'com.fitnesslife.app';
const HOST = 'https://api.appstoreconnect.apple.com';
const { KEY_ID, ISSUER_ID, KEY_PATH, MAKE_AVAILABLE = '' } = process.env;

function token() {
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${part({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' })}`;
    const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
    return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

// path starts with /v1/ or /v2/, or is a full "next" link.
async function api(method, path, body) {
    const res = await fetch(path.startsWith('http') ? path : `${HOST}${path}`, {
        method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}\n${(json.errors ?? []).map(e => `- ${e.title}: ${e.detail ?? ''}`).join('\n')}`);
    return json;
}

async function all(path) {
    const out = [];
    for (let next = path; next;) {
        const page = await api('GET', next);
        out.push(...page.data);
        next = page.links?.next;
    }
    return out;
}

const notice = text => console.log(`::notice::${text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
const territoryOf = ta => ta.relationships?.territory?.data?.id ?? '?';

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const availability = (await api('GET', `/v1/apps/${app.id}/appAvailabilityV2`)).data;
const read = () => all(`/v2/appAvailabilities/${availability.id}/territoryAvailabilities?limit=200&include=territory`);
let list = await read();

function show(title) {
    const on = list.filter(t => t.attributes.available).map(territoryOf).sort();
    const off = list.filter(t => !t.attributes.available);
    notice(`${title}: on sale in ${on.length} of ${list.length} countries. New countries automatically: ${availability.attributes?.availableInNewTerritories}\n` +
        `On sale: ${on.join(' ')}`);
    if (off.length) notice(`Not on sale (${off.length}):\n` +
        off.map(t => `${territoryOf(t)}${t.attributes.contentStatuses?.length ? ` (${t.attributes.contentStatuses.join(', ')})` : ''}`).sort().join('\n'));
}
show('Now');

if (MAKE_AVAILABLE.trim()) {
    const wanted = MAKE_AVAILABLE.trim().toLowerCase() === 'all' ? null : new Set(MAKE_AVAILABLE.toUpperCase().split(/[\s,]+/).filter(Boolean));
    const failed = [];
    for (const t of list.filter(t => !t.attributes.available && (!wanted || wanted.has(territoryOf(t))))) {
        try {
            await api('PATCH', `/v1/territoryAvailabilities/${t.id}`, { data: { type: 'territoryAvailabilities', id: t.id, attributes: { available: true } } });
        } catch (e) {
            failed.push(`${territoryOf(t)}: ${String(e.message).split('\n').slice(1).join(' ')}`);
        }
    }
    if (failed.length) console.log(`::warning::Apple did not turn these on:%0A${failed.join('%0A')}`);
    list = await read();
    show('After the change');
}

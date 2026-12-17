// After the free Premium promotion: replaces the App Store promotional text
// that announces it ("Premium free until January 15") with the one in
// promo-texts.mjs, on the version on sale and on any newer one. Apple lets
// the promotional text change at any time, without a new version.
//
// Reads KEY_ID, ISSUER_ID, KEY_PATH (the .p8) from the environment, and
// DRY_RUN ("true": only show what would change).
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AFTER_PROMO, announcesPromo } from './promo-texts.mjs';

process.on('uncaughtException', e => {
    console.log(`::error::${String(e.stack ?? e).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exit(1);
});

const BUNDLE = 'com.fitnesslife.app';
const HOST = 'https://api.appstoreconnect.apple.com';
const { KEY_ID, ISSUER_ID, KEY_PATH, DRY_RUN = 'false' } = process.env;
const dry = DRY_RUN === 'true';

function token() {
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${part({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' })}`;
    const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
    return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function api(method, path, body) {
    const res = await fetch(`${HOST}${path}`, {
        method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}\n${(json.errors ?? []).map(e => `- ${e.title}: ${e.detail ?? ''}`).join('\n')}`);
    return json;
}
const notice = text => console.log(`::notice::${text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const versions = (await api('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=10`)).data
    .sort((a, b) => String(b.attributes.createdDate).localeCompare(String(a.attributes.createdDate)));
// The one on sale and the ones after it (older ones can't change).
const live = versions.findIndex(v => v.attributes.appStoreState === 'READY_FOR_SALE');
const targets = live < 0 ? versions.slice(0, 1) : versions.slice(0, live + 1);

let changed = 0;
for (const v of targets) {
    const { versionString, appStoreState } = v.attributes;
    const locs = (await api('GET', `/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?limit=50`)).data;
    for (const loc of locs) {
        const now = loc.attributes.promotionalText ?? '';
        if (!announcesPromo(now)) continue;
        const text = AFTER_PROMO[loc.attributes.locale.slice(0, 2)] ?? AFTER_PROMO.en;
        console.log(`${versionString} (${appStoreState}) ${loc.attributes.locale}: ${dry ? 'would set' : 'set'} "${text}"`);
        if (dry) { changed++; continue; }
        try {
            await api('PATCH', `/v1/appStoreVersionLocalizations/${loc.id}`, { data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes: { promotionalText: text } } });
            changed++;
        } catch (e) {
            // A version in review can refuse it; the one on sale is what people see.
            console.log(`::warning::${versionString} ${loc.attributes.locale}: ${String(e.message).replace(/\r?\n/g, '%0A')}`);
        }
    }
}
notice(`${dry ? 'Would change' : 'Changed'} the promotional text in ${changed} language(s) of ${targets.map(v => `${v.attributes.versionString} (${v.attributes.appStoreState})`).join(', ')}.`);

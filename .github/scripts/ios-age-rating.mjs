// Shows the App Store age rating answers (the questionnaire in App Info →
// Age Rating) and, with CHANGES, changes some of them. Apple takes a change
// only while an App Info is editable, that is with a new version being
// prepared; it goes out with that version.
//
// Reads KEY_ID, ISSUER_ID, KEY_PATH (the .p8) from the environment, and
// CHANGES: empty to only show, or JSON with the answers to change, e.g.
// {"unrestrictedWebAccess":false}.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.on('uncaughtException', e => {
    console.log(`::error::${String(e.stack ?? e).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exit(1);
});

const BUNDLE = 'com.fitnesslife.app';
const API = 'https://api.appstoreconnect.apple.com/v1';
const { KEY_ID, ISSUER_ID, KEY_PATH, CHANGES = '' } = process.env;

function token() {
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${part({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' })}`;
    const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
    return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function api(method, path, body) {
    const res = await fetch(`${API}${path}`, {
        method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}\n${(json.errors ?? []).map(e => `- ${e.title}: ${e.detail ?? ''}`).join('\n')}`);
    return json;
}

const notice = text => console.log(`::notice::${text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);

const app = (await api('GET', `/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const infos = (await api('GET', `/apps/${app.id}/appInfos`)).data;
for (const info of infos) {
    const a = info.attributes;
    const decl = (await api('GET', `/appInfos/${info.id}/ageRatingDeclaration`)).data;
    notice(`App Info ${info.id}: state ${a.state ?? a.appStoreState}, rating ${a.appStoreAgeRating ?? '?'}${a.kidsAgeBand ? `, kids ${a.kidsAgeBand}` : ''}\n` +
        Object.entries(decl?.attributes ?? {}).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n'));
    info.decl = decl;
}

if (CHANGES.trim()) {
    const changes = JSON.parse(CHANGES);
    const editable = infos.find(i => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY', 'WAITING_FOR_REVIEW']
        .includes(i.attributes.state ?? i.attributes.appStoreState));
    if (!editable) {
        console.log('::warning::No App Info can be edited now (no new version being prepared); nothing changed.');
        process.exit(0);
    }
    const updated = (await api('PATCH', `/ageRatingDeclarations/${editable.decl.id}`, {
        data: { type: 'ageRatingDeclarations', id: editable.decl.id, attributes: changes },
    })).data;
    const after = (await api('GET', `/appInfos/${editable.id}`)).data.attributes;
    notice(`Changed ${Object.keys(changes).join(', ')}. Rating now: ${after.appStoreAgeRating ?? '?'}\n` +
        Object.entries(updated.attributes).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n'));
}

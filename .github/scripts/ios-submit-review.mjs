// Sends an uploaded build to App Store review through the App Store Connect API:
// makes (or reuses) the App Store version for the build's version number,
// attaches the build, fills "What's New" in every language and submits it.
// It is released automatically once Apple approves it.
//
//   node ios-submit-review.mjs
//
// Reads KEY_ID, ISSUER_ID, KEY_PATH (the .p8) from the environment, plus
// BUILD (a build number; the newest valid build when empty) and DRY_RUN
// ("true": only show what is there, change nothing).
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BUNDLE = 'com.fitnesslife.app';
const API = 'https://api.appstoreconnect.apple.com/v1';
const { KEY_ID, ISSUER_ID, KEY_PATH, BUILD = '', DRY_RUN = 'false' } = process.env;
const dry = DRY_RUN === 'true';

// "What's New" by language; other languages get the English text.
const NOTES = {
    es: `• Nuevo: el Reto de 21 días de enero. Únete gratis y entrena o muévete 15 de los 21 días.
• Recordatorios para no perder tu racha.
• Comparte tu progreso con una tarjeta lista para redes.
• Videos de entrenadores en la ficha de cada ejercicio.
• Cientos de ejercicios nuevos con fotos, pasos y animaciones.
• Correcciones y mejoras generales.`,
    en: `• New: the 21-Day January Challenge. Join free and train or move on 15 of 21 days.
• Reminders so you don't lose your streak.
• Share your progress with a card ready for social media.
• Trainer videos on each exercise.
• Hundreds of new exercises with photos, steps and animations.
• Bug fixes and general improvements.`,
    pt: `• Novo: o Desafio de 21 dias de janeiro. Participe grátis e treine ou se mexa em 15 dos 21 dias.
• Lembretes para não perder sua sequência.
• Compartilhe seu progresso com um cartão pronto para as redes.
• Vídeos de treinadores na ficha de cada exercício.
• Centenas de exercícios novos com fotos, passos e animações.
• Correções e melhorias gerais.`,
};

function token() {
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${part({
        iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1',
    })}`;
    const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
    return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

class ApiError extends Error {
    constructor(message, status, errors) { super(message); this.status = status; this.errors = errors; }
}

// Apple's own explanation of each problem, including the list of missing
// items it attaches when a submission can't go through.
const describe = errors => errors.map(e => {
    const lines = [`- ${e.title}: ${e.detail ?? ''}`];
    for (const [where, list] of Object.entries(e.meta?.associatedErrors ?? {}))
        for (const a of list) lines.push(`    · ${a.title ?? ''} ${a.detail ?? ''} (${where})`);
    return lines.join('\n');
}).join('\n');

async function api(method, path, body) {
    const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const errors = json.errors ?? [];
        throw new ApiError(`${method} ${path.replace(API, '')} → ${res.status}\n${describe(errors)}`, res.status, errors);
    }
    return json;
}

const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
const UNDER_REVIEW = ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_DEVELOPER_RELEASE', 'PROCESSING_FOR_APP_STORE', 'PENDING_APPLE_RELEASE'];

const app = (await api('GET', `/apps?filter[bundleId]=${BUNDLE}`)).data[0];
if (!app) throw new Error(`No app with bundle ID ${BUNDLE} in App Store Connect.`);
console.log(`App: ${app.attributes.name} (${app.id})`);

// The build.
const filter = BUILD ? `&filter[version]=${BUILD}` : '';
const builds = await api('GET', `/builds?filter[app]=${app.id}${filter}&sort=-uploadedDate&limit=1&include=preReleaseVersion`);
const build = builds.data[0];
if (!build) throw new Error(`Build ${BUILD || '(newest)'} not found.`);
const version = builds.included?.find(i => i.type === 'preReleaseVersions')?.attributes.version;
console.log(`Build: ${version} (${build.attributes.version}), ${build.attributes.processingState}${build.attributes.expired ? ', EXPIRED' : ''}`);
if (build.attributes.processingState !== 'VALID' || build.attributes.expired)
    throw new Error('The build is not ready for review (still processing, invalid or expired).');

// The App Store versions there are now.
const versions = (await api('GET', `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
for (const v of versions) console.log(`Version ${v.attributes.versionString}: ${v.attributes.appStoreState}`);
const busy = versions.find(v => UNDER_REVIEW.includes(v.attributes.appStoreState));
if (busy) {
    console.log(`::notice::Version ${busy.attributes.versionString} is already ${busy.attributes.appStoreState}; nothing sent.`);
    process.exit(0);
}
const live = versions.some(v => v.attributes.appStoreState === 'READY_FOR_SALE');
if (dry) { console.log('Dry run: nothing changed.'); process.exit(0); }

// Make or reuse the version, released as soon as Apple approves it.
let target = versions.find(v => EDITABLE.includes(v.attributes.appStoreState));
if (target) {
    target = (await api('PATCH', `/appStoreVersions/${target.id}`, {
        data: { type: 'appStoreVersions', id: target.id, attributes: { versionString: version, releaseType: 'AFTER_APPROVAL' } },
    })).data;
    console.log(`Using version ${version}`);
} else {
    target = (await api('POST', '/appStoreVersions', {
        data: {
            type: 'appStoreVersions',
            attributes: { platform: 'IOS', versionString: version, releaseType: 'AFTER_APPROVAL' },
            relationships: { app: { data: { type: 'apps', id: app.id } } },
        },
    })).data;
    console.log(`Made version ${version}`);
}

if (build.attributes.usesNonExemptEncryption == null) {
    await api('PATCH', `/builds/${build.id}`, { data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } });
    console.log('Set export compliance: no non-exempt encryption');
}
await api('PATCH', `/appStoreVersions/${target.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
console.log(`Attached build ${build.attributes.version}`);

// "What's New" (an app's first version has none).
if (live) {
    const locs = (await api('GET', `/appStoreVersions/${target.id}/appStoreVersionLocalizations?limit=50`)).data;
    for (const loc of locs) {
        const text = NOTES[loc.attributes.locale.slice(0, 2)] ?? NOTES.en;
        await api('PATCH', `/appStoreVersionLocalizations/${loc.id}`, {
            data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes: { whatsNew: text } },
        });
        console.log(`What's New: ${loc.attributes.locale}`);
    }
}

// Submit: reuse an open draft submission or make one, add the version, send it.
const open = (await api('GET', `/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5`)).data;
const submission = open[0] ?? (await api('POST', '/reviewSubmissions', {
    data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: app.id } } } },
})).data;
try {
    await api('POST', '/reviewSubmissionItems', {
        data: {
            type: 'reviewSubmissionItems',
            relationships: {
                reviewSubmission: { data: { type: 'reviewSubmissions', id: submission.id } },
                appStoreVersion: { data: { type: 'appStoreVersions', id: target.id } },
            },
        },
    });
} catch (e) {
    // Already in this submission from an earlier attempt.
    if (!(e instanceof ApiError && e.status === 409)) throw e;
    console.log(`Version already in the submission:\n${e.message}`);
}
try {
    await api('PATCH', `/reviewSubmissions/${submission.id}`, {
        data: { type: 'reviewSubmissions', id: submission.id, attributes: { submitted: true } },
    });
} catch (e) {
    console.log(`::error::Apple did not accept the submission. What it says is missing or wrong:\n${e.message}`);
    process.exit(1);
}
console.log(`::notice::Version ${version} (build ${build.attributes.version}) sent to App Store review. It is released when Apple approves it.`);

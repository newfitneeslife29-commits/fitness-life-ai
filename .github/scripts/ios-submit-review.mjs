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
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = 'com.fitnesslife.app';
const API = 'https://api.appstoreconnect.apple.com/v1';
const { KEY_ID, ISSUER_ID, KEY_PATH, BUILD = '', DRY_RUN = 'false' } = process.env;
const dry = DRY_RUN === 'true';
// "true": also replace the iPhone screenshots with the ones in store/app-store/<es|en|pt>.
const SCREENSHOTS = process.env.SCREENSHOTS === 'true';
const SHOTS_DIR = 'store/app-store';
const SMALL_IPHONE = ['APP_IPHONE_65', 'APP_IPHONE_61', 'APP_IPHONE_58', 'APP_IPHONE_55', 'APP_IPHONE_47', 'APP_IPHONE_40', 'APP_IPHONE_35'];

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
const listVersions = async () => (await api('GET', `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
let versions = await listVersions();
console.log(`::notice::App Store versions: ${versions.map(v => `${v.attributes.versionString} ${v.attributes.appStoreState}`).join(', ') || 'none'}`);
const busy = versions.find(v => UNDER_REVIEW.includes(v.attributes.appStoreState));
if (busy && !(SCREENSHOTS && busy.attributes.appStoreState === 'WAITING_FOR_REVIEW')) {
    console.log(`::notice::Version ${busy.attributes.versionString} is already ${busy.attributes.appStoreState}; nothing sent.`);
    process.exit(0);
}
const live = versions.some(v => v.attributes.appStoreState === 'READY_FOR_SALE');
if (dry) { console.log('Dry run: nothing changed.'); process.exit(0); }

// New screenshots can't go on a version waiting for review: take it out of
// the queue first (it goes back to "Developer Rejected", editable), then send it again below.
if (busy) {
    const waiting = (await api('GET', `/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=WAITING_FOR_REVIEW&limit=5`)).data;
    for (const s of waiting)
        await api('PATCH', `/reviewSubmissions/${s.id}`, { data: { type: 'reviewSubmissions', id: s.id, attributes: { canceled: true } } });
    for (let i = 0; i < 40; i++) {
        versions = await listVersions();
        if (versions.some(v => v.id === busy.id && EDITABLE.includes(v.attributes.appStoreState))) break;
        await new Promise(r => setTimeout(r, 6000));
    }
    const state = versions.find(v => v.id === busy.id)?.attributes.appStoreState;
    if (!EDITABLE.includes(state)) throw new Error(`Version ${busy.attributes.versionString} is still ${state} after cancelling its review.`);
    console.log(`::notice::Took version ${busy.attributes.versionString} out of the review queue to change its screenshots.`);
}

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

const locs = (await api('GET', `/appStoreVersions/${target.id}/appStoreVersionLocalizations?limit=50`)).data;

// "What's New" (an app's first version has none).
if (live) {
    for (const loc of locs) {
        const text = NOTES[loc.attributes.locale.slice(0, 2)] ?? NOTES.en;
        await api('PATCH', `/appStoreVersionLocalizations/${loc.id}`, {
            data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes: { whatsNew: text } },
        });
    }
    console.log(`::notice::What's New set in ${locs.map(l => l.attributes.locale).join(', ')}`);
} else console.log("::notice::First version of the app: Apple doesn't take What's New for it.");

// iPhone screenshots (6.7"/6.9", 1290 x 2796): Spanish and Portuguese languages
// get theirs, every other language the English ones, in file name order.
async function replaceScreenshots(loc) {
    const lang = loc.attributes.locale.slice(0, 2);
    const dir = join(SHOTS_DIR, ['es', 'pt'].includes(lang) ? lang : 'en');
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
    const sets = (await api('GET', `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?limit=50`)).data;
    let set = sets.find(s => s.attributes.screenshotDisplayType === 'APP_IPHONE_67');
    if (set) {
        const old = (await api('GET', `/appScreenshotSets/${set.id}/appScreenshots?limit=50`)).data;
        for (const s of old) await api('DELETE', `/appScreenshots/${s.id}`).catch(e => { if (e.status !== 404) throw e; });
    } else {
        set = (await api('POST', '/appScreenshotSets', {
            data: {
                type: 'appScreenshotSets', attributes: { screenshotDisplayType: 'APP_IPHONE_67' },
                relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: loc.id } } },
            },
        })).data;
    }
    // Older, smaller iPhone sets would keep showing old screenshots on those
    // phones; without them Apple scales the 6.7"/6.9" ones down. iPad and iMessage sets stay.
    for (const s of sets.filter(s => SMALL_IPHONE.includes(s.attributes.screenshotDisplayType))) {
        await api('DELETE', `/appScreenshotSets/${s.id}`).catch(e => { if (e.status !== 404) throw e; });
        s.removed = true;
    }
    const ids = [];
    for (const name of files) {
        const bytes = readFileSync(join(dir, name));
        const shot = (await api('POST', '/appScreenshots', {
            data: {
                type: 'appScreenshots', attributes: { fileName: name, fileSize: bytes.length },
                relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } },
            },
        })).data;
        for (const op of shot.attributes.uploadOperations) {
            const headers = Object.fromEntries((op.requestHeaders ?? []).map(h => [h.name, h.value]));
            const res = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
            if (!res.ok) throw new Error(`Uploading ${name} → ${res.status}`);
        }
        await api('PATCH', `/appScreenshots/${shot.id}`, {
            data: { type: 'appScreenshots', id: shot.id, attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') } },
        });
        ids.push(shot.id);
    }
    // Keep the file name order.
    await api('PATCH', `/appScreenshotSets/${set.id}/relationships/appScreenshots`, { data: ids.map(id => ({ type: 'appScreenshots', id })) });
    const removed = sets.filter(s => s.removed).map(s => s.attributes.screenshotDisplayType);
    const others = sets.filter(s => s.id !== set.id && !s.removed).map(s => s.attributes.screenshotDisplayType);
    return `${loc.attributes.locale}: ${ids.length} from ${dir}${removed.length ? `, old sets removed: ${removed.join(', ')}` : ''}${others.length ? `, other sets kept: ${others.join(', ')}` : ''}`;
}

if (SCREENSHOTS) {
    const done = [];
    for (const loc of locs) done.push(await replaceScreenshots(loc));
    // Apple processes each picture; the submission waits until all are ready.
    for (let i = 0; i < 60; i++) {
        const states = [];
        for (const loc of locs) {
            const sets = (await api('GET', `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?limit=50&include=appScreenshots`)).included ?? [];
            states.push(...sets.filter(x => x.type === 'appScreenshots').map(x => x.attributes.assetDeliveryState?.state));
        }
        const failed = states.filter(s => s === 'FAILED').length;
        if (failed) throw new Error(`${failed} screenshots failed Apple's processing.`);
        if (states.every(s => s === 'COMPLETE')) break;
        await new Promise(r => setTimeout(r, 5000));
    }
    console.log(`::notice::Screenshots replaced: ${done.join(' · ')}`);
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

// Shows the App Store subscriptions and their introductory offers (the free
// trial) and, with TRIAL, replaces the monthly plan's free trial in every
// country. Apple applies it without an app review.
//
// Reads KEY_ID, ISSUER_ID, KEY_PATH (the .p8) from the environment, and
// TRIAL: empty to only show, or the new free trial's length: THREE_DAYS,
// ONE_WEEK, TWO_WEEKS, ONE_MONTH, TWO_MONTHS, THREE_MONTHS, SIX_MONTHS or ONE_YEAR.
// START_DATE (optional, YYYY-MM-DD): the day the new trial starts; until then
// the current one stays, ending the day before.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.on('uncaughtException', e => {
    console.log(`::error::${String(e.stack ?? e).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exit(1);
});

const BUNDLE = 'com.fitnesslife.app';
const HOST = 'https://api.appstoreconnect.apple.com';
const { KEY_ID, ISSUER_ID, KEY_PATH, TRIAL = '', START_DATE = '' } = process.env;

function token() {
    const now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${part({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' })}`;
    const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
    return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function api(method, path, body) {
    for (let attempt = 1; ; attempt++) {
        const res = await fetch(path.startsWith('http') ? path : `${HOST}${path}`, {
            method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
        });
        if (res.status >= 500 && attempt < 4) {
            await new Promise(r => setTimeout(r, 2000 * attempt));
            continue;
        }
        const json = res.status === 204 ? {} : await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`${method} ${path} → ${res.status}\n${(json.errors ?? []).map(e => `- ${e.title}: ${e.detail ?? ''}`).join('\n')}`);
        return json;
    }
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
const territoryOf = o => o.relationships?.territory?.data?.id ?? '?';
const offersOf = sub => all(`/v1/subscriptions/${sub.id}/introductoryOffers?include=territory&limit=200`);
const summary = offers => {
    const kinds = {};
    for (const o of offers) {
        const a = o.attributes;
        const k = `${a.offerMode} ${a.duration} x${a.numberOfPeriods}${a.startDate ? ` from ${a.startDate}` : ''}${a.endDate ? ` until ${a.endDate}` : ''}`;
        kinds[k] = (kinds[k] ?? 0) + 1;
    }
    return Object.entries(kinds).map(([k, n]) => `${k}: ${n} countries`).join('\n') || 'no introductory offer';
};

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const subs = [];
for (const group of await all(`/v1/apps/${app.id}/subscriptionGroups?limit=50`))
    subs.push(...await all(`/v1/subscriptionGroups/${group.id}/subscriptions?limit=50`));
for (const sub of subs) {
    sub.offers = await offersOf(sub);
    notice(`${sub.attributes.productId} (${sub.attributes.subscriptionPeriod}, ${sub.attributes.state}):\n${summary(sub.offers)}`);
}

if (TRIAL.trim()) {
    const monthly = subs.find(s => s.attributes.subscriptionPeriod === 'ONE_MONTH');
    if (!monthly) throw new Error('No monthly subscription found.');
    const start = START_DATE.trim();
    const dayBefore = start ? new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : '';
    const territories = (await all('/v1/territories?limit=200')).map(t => t.id);
    const failed = [];
    for (const territory of territories) {
        try {
            for (const old of monthly.offers.filter(o => territoryOf(o) === territory)) {
                const a = old.attributes;
                if (a.offerMode === 'FREE_TRIAL' && a.duration === TRIAL && (a.startDate ?? '') === start) continue;
                // Starting later: the current trial runs until the day before.
                if (start && (!a.startDate || a.startDate < start) && (!a.endDate || a.endDate >= start))
                    await api('PATCH', `/v1/subscriptionIntroductoryOffers/${old.id}`, { data: { type: 'subscriptionIntroductoryOffers', id: old.id, attributes: { endDate: dayBefore } } });
                else if (!start || (a.startDate ?? '') >= start)
                    await api('DELETE', `/v1/subscriptionIntroductoryOffers/${old.id}`);
            }
            if (monthly.offers.some(o => territoryOf(o) === territory && o.attributes.offerMode === 'FREE_TRIAL' && o.attributes.duration === TRIAL && (o.attributes.startDate ?? '') === start)) continue;
            await api('POST', '/v1/subscriptionIntroductoryOffers', {
                data: {
                    type: 'subscriptionIntroductoryOffers',
                    attributes: { offerMode: 'FREE_TRIAL', duration: TRIAL, numberOfPeriods: 1, ...(start ? { startDate: start } : {}) },
                    relationships: {
                        subscription: { data: { type: 'subscriptions', id: monthly.id } },
                        territory: { data: { type: 'territories', id: territory } },
                    },
                },
            });
        } catch (e) {
            failed.push(`${territory}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`);
        }
    }
    if (failed.length) console.log(`::warning::${failed.length} countries not changed:%0A${failed.slice(0, 40).join('%0A')}`);
    notice(`After the change, ${monthly.attributes.productId}:\n${summary(await offersOf(monthly))}`);
}

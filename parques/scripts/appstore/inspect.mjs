/** Muestra cómo está la app en App Store Connect (solo lectura). */
import { all, get } from './asc.mjs';

const BUNDLE = process.env.BUNDLE_ID || 'parques.app';
const show = (label, v) => console.log(`\n=== ${label}\n${JSON.stringify(v, null, 1).slice(0, 4000)}`);

const apps = await get(`/v1/apps?filter[bundleId]=${BUNDLE}`);
const app = apps.data[0];
if (!app) throw new Error('No encontré la app ' + BUNDLE);
show('app', { id: app.id, ...app.attributes });

const infos = await all(`/v1/apps/${app.id}/appInfos?include=primaryCategory,ageRatingDeclaration`);
for (const i of infos) {
  show('appInfo ' + i.id, { state: i.attributes.appStoreState ?? i.attributes.state, attrs: i.attributes, rel: Object.keys(i.relationships ?? {}) });
  const locs = await all(`/v1/appInfos/${i.id}/appInfoLocalizations`);
  show('appInfoLocalizations', locs.map((l) => ({ id: l.id, ...l.attributes })));
  try {
    const ar = await get(`/v1/appInfos/${i.id}/ageRatingDeclaration`);
    show('ageRatingDeclaration', { id: ar.data.id, ...ar.data.attributes });
  } catch (e) {
    console.log('ageRating:', e.message);
  }
}

const versions = await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`);
show('versions', versions.map((v) => ({ id: v.id, ...v.attributes })));
for (const v of versions.slice(0, 2)) {
  const locs = await all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
  show('versionLocalizations ' + v.attributes.versionString, locs.map((l) => ({ id: l.id, locale: l.attributes.locale, desc: (l.attributes.description ?? '').slice(0, 40), keywords: l.attributes.keywords, supportUrl: l.attributes.supportUrl })));
  for (const l of locs) {
    const sets = await all(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets`);
    show('screenshotSets ' + l.attributes.locale, sets.map((s) => ({ id: s.id, type: s.attributes.screenshotDisplayType })));
  }
  try {
    const b = await get(`/v1/appStoreVersions/${v.id}/build`);
    show('build en versión', b.data ? { id: b.data.id, ...b.data.attributes } : null);
  } catch (e) {
    console.log('build:', e.message);
  }
  try {
    const rd = await get(`/v1/appStoreVersions/${v.id}/appStoreReviewDetail`);
    show('reviewDetail', rd.data ? { id: rd.data.id, ...rd.data.attributes, contactEmail: rd.data.attributes.contactEmail ? '(hay)' : null, contactPhone: rd.data.attributes.contactPhone ? '(hay)' : null } : null);
  } catch (e) {
    console.log('reviewDetail:', e.message);
  }
}

const builds = await get(`/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=3`);
show('builds', builds.data.map((b) => ({ id: b.id, version: b.attributes.version, state: b.attributes.processingState, encryption: b.attributes.usesNonExemptEncryption, expired: b.attributes.expired })));

const iaps = await all(`/v1/apps/${app.id}/inAppPurchasesV2?limit=50`);
show('IAPs', iaps.map((i) => ({ id: i.id, productId: i.attributes.productId, name: i.attributes.name, type: i.attributes.inAppPurchaseType, state: i.attributes.state })));

try {
  const ps = await get(`/v1/apps/${app.id}/appPriceSchedule`);
  show('priceSchedule', ps.data);
} catch (e) {
  console.log('priceSchedule:', e.message);
}
try {
  const av = await get(`/v1/apps/${app.id}/appAvailabilityV2`);
  show('availability', av.data);
} catch (e) {
  console.log('availability:', e.message);
}

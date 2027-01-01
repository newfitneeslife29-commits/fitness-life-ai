/**
 * Llena la ficha de Parqués Colombia en App Store Connect y, con --submit, la envía a revisión.
 * Idempotente: se puede correr varias veces. Textos en es-MX (idioma principal de la app).
 */
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { all, get, patch, post, del } from './asc.mjs';

const SUBMIT = process.argv.includes('--submit');
const BUNDLE = 'parques.app';
const SERVER = 'https://parques-server-production.up.railway.app';
const SHOTS = ['1-inicio.png', '2-partida.png', '3-tienda.png', '4-pase.png'].map((f) => new URL(`../../store-assets/app-store/${f}`, import.meta.url));

const TEXT = {
  name: 'Parqués Colombia',
  subtitle: 'El parqués de siempre, online',
  promo: '¡Llegó la temporada navideña! Juega parqués online con gente de toda Colombia, gana monedas en las mesas y estrena tableros de Navidad.',
  keywords: 'parques,parchis,ludo,dados,juego de mesa,colombia,fichas,online,amigos,clasico,familia,multijugador',
  copyright: '2026 Parqués Colombia',
  description: `¡El parqués de toda la vida, ahora en tu celular! Juega con personas de verdad en línea, con tus amigos o contra la máquina, con las reglas colombianas de siempre.

REGLAS DE AQUÍ
• Sales de la cárcel con par: tienes 3 intentos.
• Par = otra tirada. Tres pares seguidos… ¡pa' la cárcel!
• Capturar y coronar te dan otra tirada.
• Si no capturas cuando podías, ¡te soplan!
• Seguros, salidas y llegada con el número exacto.

JUEGA COMO QUIERAS
• Partida rápida online contra personas de verdad.
• Mesas privadas con código para jugar con tus amigos.
• Parejas 2 vs 2, Modo Rápido y partidas de 6 jugadores contra la máquina.
• Varias personas en el mismo celular.
• Torneo relámpago, copas semanales y ranking por país y amigos.

MESAS Y PREMIOS
Entra a mesas de Barrio, Ciudad, Capital y Leyenda con monedas virtuales, gana y sube de nivel. Reto del día, modo Historia por las regiones de Colombia, misiones, logros, liga semanal y pase de batalla.

HECHO EN COLOMBIA
Tableros pintados con escenarios del Caribe, el Eje Cafetero, los Llanos y mucho más; fichas, dados y avatares bien nuestros; música de cumbia, vallenato y salsa; frases de la Costa, paisas, rolas y de todas las regiones.

CON TUS PARCEROS
Clubes, chat con frases y emotes, mensajes a amigos e invitaciones por WhatsApp.

¿Nuevo en el parqués? Dadito, nuestra mascota, te enseña a jugar paso a paso.

Las monedas y gemas son virtuales: no tienen valor en dinero ni se pueden cambiar por dinero. El juego es gratis e incluye compras opcionales.`,
  reviewNotes: `No se necesita cuenta: al abrir la app se crea un jugador de invitado. Para jugar: toca JUGAR (partida contra la máquina) o "Partida rápida" (online; si no hay personas, la mesa se completa con la máquina en 10 segundos).
Compras: Tienda → recarga de monedas/gemas, Pase VIP, paquetes y Pase de batalla (15 productos consumibles). Las monedas y gemas son virtuales y no se pueden cambiar por dinero.
Eliminar cuenta: Ajustes → Cuenta → Eliminar mi cuenta.
Las "apuestas" de las mesas usan solo monedas virtuales del juego.`,
};

const step = (m) => console.log(`\n▶ ${m}`);
const warn = (m) => console.log(`::warning::${m}`);
const ok = (m) => console.log(`  ✔ ${m}`);

const app = (await get(`/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
if (!app) throw new Error('No encontré la app');

// 1. Información de la app: nombre, subtítulo, privacidad, categorías.
step('Información de la app');
const info = (await all(`/v1/apps/${app.id}/appInfos`)).find((i) => (i.attributes.appStoreState ?? i.attributes.state) !== 'READY_FOR_SALE');
const infoLoc = (await all(`/v1/appInfos/${info.id}/appInfoLocalizations`)).find((l) => l.attributes.locale === 'es-MX');
await patch(`/v1/appInfoLocalizations/${infoLoc.id}`, {
  data: { type: 'appInfoLocalizations', id: infoLoc.id, attributes: { name: TEXT.name, subtitle: TEXT.subtitle, privacyPolicyUrl: `${SERVER}/privacidad` } },
});
ok('nombre, subtítulo y política de privacidad');
await patch(`/v1/appInfos/${info.id}`, {
  data: {
    type: 'appInfos',
    id: info.id,
    relationships: {
      primaryCategory: { data: { type: 'appCategories', id: 'GAMES' } },
      primarySubcategoryOne: { data: { type: 'appCategories', id: 'GAMES_BOARD' } },
      primarySubcategoryTwo: { data: { type: 'appCategories', id: 'GAMES_FAMILY' } },
    },
  },
});
ok('categoría Juegos → Juegos de mesa / Familiares');

await patch(`/v1/apps/${app.id}`, { data: { type: 'apps', id: app.id, attributes: { contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' } } });
ok('declaración de contenido de terceros: no usa');

// 2. Clasificación por edad (respuestas reales del juego).
step('Clasificación por edad');
const age = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
const enumNone = [
  'alcoholTobaccoOrDrugUseOrReferences', 'contests', 'gunsOrOtherWeapons', 'horrorOrFearThemes', 'matureOrSuggestiveThemes',
  'medicalOrTreatmentInformation', 'profanityOrCrudeHumor', 'sexualContentGraphicAndNudity', 'sexualContentOrNudity',
  'violenceCartoonOrFantasy', 'violenceRealistic', 'violenceRealisticProlongedGraphicOrSadistic',
];
const ageAttrs = Object.fromEntries(enumNone.filter((k) => k in age.attributes).map((k) => [k, 'NONE']));
Object.assign(ageAttrs, {
  gamblingSimulated: 'INFREQUENT_OR_MILD', // mesas con entrada en monedas virtuales
  gambling: false,
  unrestrictedWebAccess: false,
});
const bools = {
  lootBox: true, // cofres con premios al azar
  messagingAndChat: true, // chat, mensajes y clubes
  userGeneratedContent: true, // nombres, fotos de perfil y mensajes
  advertising: false,
  parentalControls: false,
  ageAssurance: false,
  healthOrWellnessTopics: false,
  socialMedia: false,
  socialMediaAgeRestricted: false,
  sharedLocation: false,
  datingAndRelationships: false,
};
for (const [k, v] of Object.entries(bools)) if (k in age.attributes) ageAttrs[k] = v;
// Si Apple rechaza un campo (tipo distinto), se quita y se reintenta: el resto queda guardado.
for (let tries = 0; tries < 12; tries++) {
  try {
    await patch(`/v1/ageRatingDeclarations/${age.id}`, { data: { type: 'ageRatingDeclarations', id: age.id, attributes: ageAttrs } });
    ok('guardada');
    break;
  } catch (e) {
    const bad = (e.body?.errors ?? []).map((x) => x.source?.pointer?.split('/').pop()).filter((k) => k && k in ageAttrs);
    if (!bad.length) throw e;
    for (const k of bad) {
      warn(`edad: Apple no aceptó ${k}=${JSON.stringify(ageAttrs[k])} (${e.message.slice(0, 160)})`);
      delete ageAttrs[k];
    }
  }
}

// 3. Versión: cadena igual a la de la compilación más reciente, textos y compilación.
step('Versión y compilación');
const builds = (await get(`/v1/builds?filter[app]=${app.id}&filter[processingState]=VALID&sort=-uploadedDate&limit=1&include=preReleaseVersion`));
const build = builds.data[0];
const pre = builds.included?.find((x) => x.type === 'preReleaseVersions');
const verString = pre?.attributes.version ?? '1.0';
let version = (await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`)).find((v) => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(v.attributes.appStoreState));
if (!version) throw new Error('No hay una versión editable en App Store Connect');
await patch(`/v1/appStoreVersions/${version.id}`, {
  data: { type: 'appStoreVersions', id: version.id, attributes: { versionString: verString, copyright: TEXT.copyright, releaseType: 'AFTER_APPROVAL' } },
});
ok(`versión ${verString}`);
if (build) {
  if (build.attributes.usesNonExemptEncryption === null) {
    await patch(`/v1/builds/${build.id}`, { data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } });
  }
  await patch(`/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
  ok(`compilación ${build.attributes.version} elegida`);
}
const vLoc = (await all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).find((l) => l.attributes.locale === 'es-MX');
await patch(`/v1/appStoreVersionLocalizations/${vLoc.id}`, {
  data: {
    type: 'appStoreVersionLocalizations',
    id: vLoc.id,
    attributes: { description: TEXT.description, keywords: TEXT.keywords, promotionalText: TEXT.promo, supportUrl: `${SERVER}/soporte` },
  },
});
ok('descripción, palabras clave, texto promocional y soporte');

// 4. Capturas (iPhone 6,9": 1320×2868 → APP_IPHONE_67).
step('Capturas');
const sets = await all(`/v1/appStoreVersionLocalizations/${vLoc.id}/appScreenshotSets`);
let set = sets.find((s) => s.attributes.screenshotDisplayType === 'APP_IPHONE_67');
if (!set) {
  set = (await post('/v1/appScreenshotSets', {
    data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: 'APP_IPHONE_67' }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: vLoc.id } } } },
  })).data;
}
for (const old of await all(`/v1/appScreenshotSets/${set.id}/appScreenshots`)) await del(`/v1/appScreenshots/${old.id}`);
for (const file of SHOTS) {
  const bytes = readFileSync(file);
  const name = file.pathname.split('/').pop();
  const shot = (await post('/v1/appScreenshots', {
    data: { type: 'appScreenshots', attributes: { fileName: name, fileSize: statSync(file).size }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } } },
  })).data;
  for (const op of shot.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
    const r = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
    if (!r.ok) throw new Error(`Subida de ${name} falló: ${r.status}`);
  }
  await patch(`/v1/appScreenshots/${shot.id}`, {
    data: { type: 'appScreenshots', id: shot.id, attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') } },
  });
  ok(name);
}

// 5. Datos para el revisor de Apple.
step('Información para la revisión');
const rev = {
  contactFirstName: process.env.REVIEW_FIRST_NAME || null,
  contactLastName: process.env.REVIEW_LAST_NAME || null,
  contactPhone: process.env.REVIEW_PHONE || null,
  contactEmail: process.env.REVIEW_EMAIL || null,
  demoAccountRequired: false,
  notes: TEXT.reviewNotes,
};
const existing = (await get(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data;
if (!rev.contactEmail || !rev.contactPhone || !rev.contactFirstName) {
  // Apple exige el contacto en cada cambio: sin él no se toca y se avisa abajo.
} else if (existing) {
  const attrs = Object.fromEntries(Object.entries(rev).filter(([, v]) => v !== null));
  await patch(`/v1/appStoreReviewDetails/${existing.id}`, { data: { type: 'appStoreReviewDetails', id: existing.id, attributes: attrs } });
} else {
  await post('/v1/appStoreReviewDetails', {
    data: { type: 'appStoreReviewDetails', attributes: Object.fromEntries(Object.entries(rev).filter(([, v]) => v !== null)), relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } },
  });
}
if (rev.contactEmail && rev.contactPhone && rev.contactFirstName) ok('contacto y notas para el revisor');
if (!rev.contactEmail || !rev.contactPhone || !rev.contactFirstName) warn('Faltan los datos de contacto para Apple (variables PARQUES_REVIEW_*). Sin ellos no se puede enviar a revisión.');

// 6. Precio gratis y disponibilidad en todos los países.
step('Precio y disponibilidad');
try {
  let manual = [];
  try {
    manual = await all(`/v1/appPriceSchedules/${app.id}/manualPrices`);
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  if (!manual.length) {
    const points = await all(`/v1/apps/${app.id}/appPricePoints?filter[territory]=USA&limit=200`);
    const free = points.find((p) => Number(p.attributes.customerPrice) === 0);
    await post('/v1/appPriceSchedules', {
      data: {
        type: 'appPriceSchedules',
        relationships: {
          app: { data: { type: 'apps', id: app.id } },
          baseTerritory: { data: { type: 'territories', id: 'USA' } },
          manualPrices: { data: [{ type: 'appPrices', id: '${p0}' }] },
        },
      },
      included: [{ type: 'appPrices', id: '${p0}', attributes: { startDate: null }, relationships: { appPricePoint: { data: { type: 'appPricePoints', id: free.id } } } }],
    });
  }
  ok('gratis');
} catch (e) {
  warn('Precio: ' + e.message);
}
try {
  let has = true;
  try {
    await get(`/v1/apps/${app.id}/appAvailabilityV2`);
  } catch {
    has = false;
  }
  if (!has) {
    const terr = await all('/v1/territories?limit=200');
    await post('/v2/appAvailabilities', {
      data: {
        type: 'appAvailabilities',
        attributes: { availableInNewTerritories: true },
        relationships: {
          app: { data: { type: 'apps', id: app.id } },
          territoryAvailabilities: { data: terr.map((t) => ({ type: 'territoryAvailabilities', id: `\${t-${t.id}}` })) },
        },
      },
      included: terr.map((t) => ({
        type: 'territoryAvailabilities',
        id: `\${t-${t.id}}`,
        attributes: { available: true },
        relationships: { territory: { data: { type: 'territories', id: t.id } } },
      })),
    });
  }
  // Países excluidos (por defecto China continental: allí los juegos necesitan licencia oficial).
  const exclude = (process.env.EXCLUDE_TERRITORIES || 'CHN').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const avId = (await get(`/v1/apps/${app.id}/appAvailabilityV2`)).data.id;
  const tas = await all(`/v2/appAvailabilities/${avId}/territoryAvailabilities?include=territory&limit=200`);
  let removed = [];
  for (const ta of tas) {
    const terr = ta.relationships?.territory?.data?.id;
    const want = !exclude.includes(terr);
    if (ta.attributes.available !== want) {
      await patch(`/v1/territoryAvailabilities/${ta.id}`, { data: { type: 'territoryAvailabilities', id: ta.id, attributes: { available: want } } });
      if (!want) removed.push(terr);
    }
  }
  ok(`disponible en ${tas.length - exclude.length} países${exclude.length ? ' (sin ' + exclude.join(', ') + ')' : ''}${removed.length ? ' · quitado ahora: ' + removed.join(', ') : ''}`);
} catch (e) {
  warn('Disponibilidad: ' + e.message);
}

// 7. Enviar a revisión (versión + las compras que aún no se han enviado).
if (SUBMIT) {
  step('Envío a revisión');
  const iaps = await all(`/v1/apps/${app.id}/inAppPurchasesV2?limit=50`);
  for (const i of iaps.filter((x) => x.attributes.state === 'READY_TO_SUBMIT')) {
    try {
      await post('/v1/inAppPurchaseSubmissions', { data: { type: 'inAppPurchaseSubmissions', relationships: { inAppPurchaseV2: { data: { type: 'inAppPurchases', id: i.id } } } } });
      ok(`compra ${i.attributes.productId}`);
    } catch (e) {
      warn(`compra ${i.attributes.productId}: ${e.message.slice(0, 200)}`);
    }
  }
  const sub = (await post('/v1/reviewSubmissions', {
    data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: app.id } } } },
  })).data;
  await post('/v1/reviewSubmissionItems', {
    data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } }, appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } },
  });
  await patch(`/v1/reviewSubmissions/${sub.id}`, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } });
  ok('¡Enviada a revisión de Apple!');
}
console.log('\nListo.');

#!/usr/bin/env node
// In-App Event from appstore/event/event.json.
//   check            validate the text and images (no network)
//   status           list the app's in-app events
//   create           create the event as a draft (or update the draft with the
//                    same referenceName): text, schedule, card + details images
// The draft is sent to App Review by `product-pages.mjs submit` together with
// the app version and product pages (Apple allows one open submission per app).
import fs from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Asc } from './asc.mjs';

const BUNDLE_ID = 'dev.matchgolf.app';
const DIR = new URL('../../appstore/event/', import.meta.url);
const HOUR = 3600_000;
const DAY = 24 * HOUR;
// Apple's limits for event text.
const LIMITS = { referenceName: 64, name: 30, shortDescription: 50, longDescription: 120 };
const EDITABLE = new Set(['DRAFT', 'READY_FOR_REVIEW', 'REJECTED']);

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 1, 4) !== 'PNG') throw new Error(`${basename(file)} is not a PNG`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

export function loadEvent() {
  const cfg = JSON.parse(fs.readFileSync(new URL('event.json', DIR), 'utf8'));
  const problems = [];
  for (const [key, max] of Object.entries(LIMITS)) {
    if (!cfg[key]) problems.push(`${key} is missing`);
    else if (cfg[key].length > max) problems.push(`${key} is ${cfg[key].length} chars (max ${max})`);
  }
  const images = { cardImage: [1920, 1080], detailsImage: [1080, 1920] };
  for (const [key, [w, h]] of Object.entries(images)) {
    const file = fileURLToPath(new URL(cfg[key] || 'missing', DIR));
    if (!fs.existsSync(file)) { problems.push(`${key} file not found`); continue; }
    const s = pngSize(file);
    if (s.width !== w || s.height !== h) problems.push(`${key} is ${s.width}x${s.height} (needs ${w}x${h})`);
    cfg[`${key}Path`] = file;
  }
  // Apple won't review an event without a link that opens it in the app.
  if (!/^[a-z][a-z0-9+.-]*:\/\/./i.test(cfg.deepLink || '')) problems.push('deepLink is missing (e.g. matchgolf://play)');
  const BADGES = ['LIVE_EVENT', 'PREMIERE', 'CHALLENGE', 'COMPETITION', 'NEW_SEASON', 'MAJOR_UPDATE', 'SPECIAL_EVENT', 'IN_GAME_OFFER', 'TRY_BEFORE_YOU_BUY_OFFER', 'NOW_ON_SALE_OFFER'];
  if (!BADGES.includes(cfg.badge)) problems.push(`badge must be one of ${BADGES.join(', ')}`);
  const days = cfg.days ?? 21;
  if (days < 1 || days > 31) problems.push(`days is ${days} (Apple allows up to 31)`);
  if (problems.length) throw new Error(problems.join('\n'));
  return { ...cfg, days };
}

// Starts a day out so App Review (usually under a day) finishes first.
export function schedule(now = Date.now(), days = 21) {
  const start = new Date(Math.ceil((now + DAY) / HOUR) * HOUR);
  const end = new Date(start.getTime() + days * DAY);
  return { publishStart: start.toISOString(), eventStart: start.toISOString(), eventEnd: end.toISOString() };
}

async function territories(asc, appId) {
  try {
    const avail = (await asc.get(`/v1/apps/${appId}/appAvailabilityV2`)).data;
    const list = await asc.all(`/v2/appAvailabilities/${avail.id}/territoryAvailabilities?limit=200&include=territory`);
    const ids = list.filter((t) => t.attributes.available).map((t) => t.relationships?.territory?.data?.id).filter(Boolean);
    if (ids.length) return ids;
  } catch (e) {
    console.log(`Territory list (v2) not available: ${e.message.split('\n')[0]}`);
  }
  const old = await asc.all(`/v1/apps/${appId}/availableTerritories?limit=200`);
  return old.map((t) => t.id);
}

async function replaceImage(asc, locId, type, file) {
  const shots = await asc.all(`/v1/appEventLocalizations/${locId}/appEventScreenshots`);
  for (const s of shots.filter((x) => x.attributes.appEventAssetType === type)) {
    await asc.del(`/v1/appEventScreenshots/${s.id}`);
  }
  const bytes = fs.readFileSync(file);
  const shot = (await asc.post('/v1/appEventScreenshots', {
    data: {
      type: 'appEventScreenshots',
      attributes: { fileName: basename(file), fileSize: bytes.length, appEventAssetType: type },
      relationships: { appEventLocalization: { data: { type: 'appEventLocalizations', id: locId } } },
    },
  })).data;
  for (const op of shot.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders || []).map((h) => [h.name, h.value]));
    const res = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
    if (!res.ok) throw new Error(`Upload of ${basename(file)} failed: ${res.status}`);
  }
  await asc.patch(`/v1/appEventScreenshots/${shot.id}`, {
    data: { type: 'appEventScreenshots', id: shot.id, attributes: { uploaded: true } },
  });
  console.log(`  ${type}: ${basename(file)}`);
}

async function create(asc, appId, cfg) {
  const app = (await asc.get(`/v1/apps/${appId}`)).data;
  const locale = app.attributes.primaryLocale;
  const events = await asc.all(`/v1/apps/${appId}/appEvents`);
  let ev = events.find((e) => e.attributes.referenceName === cfg.referenceName);
  if (ev && !EDITABLE.has(ev.attributes.eventState)) {
    console.log(`"${cfg.referenceName}" is ${ev.attributes.eventState}; left alone.`);
    return ev;
  }
  const when = schedule(Date.now(), cfg.days);
  const attributes = {
    referenceName: cfg.referenceName,
    badge: cfg.badge,
    purpose: cfg.purpose,
    priority: cfg.priority || 'HIGH',
    purchaseRequirement: 'NO_COST_ASSOCIATED',
    primaryLocale: locale,
    deepLink: cfg.deepLink,
    territorySchedules: [{ territories: await territories(asc, appId), ...when }],
  };
  if (ev) {
    await asc.patch(`/v1/appEvents/${ev.id}`, { data: { type: 'appEvents', id: ev.id, attributes } });
    console.log(`Updated draft event "${cfg.referenceName}".`);
  } else {
    ev = (await asc.post('/v1/appEvents', {
      data: { type: 'appEvents', attributes, relationships: { app: { data: { type: 'apps', id: appId } } } },
    })).data;
    console.log(`Created event "${cfg.referenceName}".`);
  }
  console.log(`  ${when.eventStart} to ${when.eventEnd}, ${attributes.territorySchedules[0].territories.length} territories, ${locale}`);

  const text = { name: cfg.name, shortDescription: cfg.shortDescription, longDescription: cfg.longDescription };
  const locs = await asc.all(`/v1/appEvents/${ev.id}/localizations`);
  let loc = locs.find((l) => l.attributes.locale === locale);
  if (loc) {
    await asc.patch(`/v1/appEventLocalizations/${loc.id}`, { data: { type: 'appEventLocalizations', id: loc.id, attributes: text } });
  } else {
    loc = (await asc.post('/v1/appEventLocalizations', {
      data: {
        type: 'appEventLocalizations',
        attributes: { locale, ...text },
        relationships: { appEvent: { data: { type: 'appEvents', id: ev.id } } },
      },
    })).data;
  }
  await replaceImage(asc, loc.id, 'EVENT_CARD', cfg.cardImagePath);
  await replaceImage(asc, loc.id, 'EVENT_DETAILS_PAGE', cfg.detailsImagePath);
  return ev;
}

async function status(asc, appId) {
  const events = await asc.all(`/v1/apps/${appId}/appEvents`);
  if (!events.length) return console.log('No in-app events.');
  for (const e of events) {
    const s = e.attributes.territorySchedules?.[0];
    console.log(`Event "${e.attributes.referenceName}": ${e.attributes.eventState}${s ? ` (${s.eventStart} to ${s.eventEnd})` : ''}`);
  }
}

async function main() {
  const [cmd = 'status'] = process.argv.slice(2);
  const cfg = loadEvent();
  if (cmd === 'check') return console.log(`Event OK: "${cfg.name}", ${cfg.days} days.`);
  const asc = new Asc();
  const appId = await asc.appId(BUNDLE_ID);
  if (cmd === 'create') await create(asc, appId, cfg);
  else if (cmd !== 'status') throw new Error(`Unknown command ${cmd}. Use check, status or create.`);
  return status(asc, appId);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

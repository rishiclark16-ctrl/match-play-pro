#!/usr/bin/env node
// App Store listing text and free promotion tools.
//   show   print name, subtitle, keywords, promo text per version, plus
//          in-app events, nominations and product page tests (read-only)
//   promo  set appstore/listing.json promotionalText on the LIVE version
//          (Apple allows this any time, no review)
// Subtitle and keywords are set on the next release by
// `product-pages.mjs submit --with-app` (Apple locks them on a live version).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Asc } from './asc.mjs';

const BUNDLE_ID = 'dev.matchgolf.app';
const CFG = new URL('../../appstore/listing.json', import.meta.url);

export function loadListing() {
  const cfg = JSON.parse(fs.readFileSync(CFG, 'utf8'));
  const problems = [];
  if (cfg.subtitle && cfg.subtitle.length > 30) problems.push(`subtitle is ${cfg.subtitle.length} chars (max 30)`);
  if (cfg.keywords && cfg.keywords.length > 100) problems.push(`keywords are ${cfg.keywords.length} chars (max 100)`);
  if (cfg.keywords && / ,|, /.test(cfg.keywords)) problems.push('keywords: no spaces around commas (they count)');
  if (cfg.promotionalText && cfg.promotionalText.length > 170) problems.push(`promotionalText is ${cfg.promotionalText.length} chars (max 170)`);
  if (problems.length) throw new Error(problems.join('\n'));
  return cfg;
}

async function tryGet(asc, label, path) {
  try {
    return (await asc.all(path));
  } catch (e) {
    console.log(`${label}: not available (${e.message.split('\n')[0]})`);
    return null;
  }
}

async function show(asc, appId) {
  const infos = await asc.all(`/v1/apps/${appId}/appInfos`);
  for (const info of infos) {
    const locs = await asc.all(`/v1/appInfos/${info.id}/appInfoLocalizations`);
    for (const l of locs) {
      console.log(`App info (${info.attributes.appStoreState || info.attributes.state}) ${l.attributes.locale}: name "${l.attributes.name}", subtitle "${l.attributes.subtitle || ''}"`);
    }
  }
  const versions = await asc.all(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS`);
  for (const v of versions.slice(0, 2)) {
    const locs = await asc.all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
    for (const l of locs) {
      console.log(`Version ${v.attributes.versionString} (${v.attributes.appStoreState}) ${l.attributes.locale}`);
      console.log(`  keywords: ${l.attributes.keywords || ''}`);
      console.log(`  promo: ${l.attributes.promotionalText || ''}`);
    }
  }
  const events = await tryGet(asc, 'In-app events', `/v1/apps/${appId}/appEvents`);
  if (events) console.log(`In-app events: ${events.length ? events.map((e) => `${e.attributes.referenceName} (${e.attributes.eventState})`).join(', ') : 'none'}`);
  const noms = await tryGet(asc, 'Featuring nominations', `/v1/nominations?filter[state]=SUBMITTED`);
  if (noms) console.log(`Featuring nominations: ${noms.length ? noms.map((n) => `${n.attributes.name} (${n.attributes.state})`).join(', ') : 'none'}`);
  const live = versions.find((v) => v.attributes.appStoreState === 'READY_FOR_SALE');
  if (live) {
    const exps = await tryGet(asc, 'Product page tests', `/v1/appStoreVersions/${live.id}/appStoreVersionExperimentsV2`);
    if (exps) console.log(`Product page tests: ${exps.length ? exps.map((x) => `${x.attributes.name} (${x.attributes.state})`).join(', ') : 'none'}`);
  }
}

async function promo(asc, appId, cfg) {
  const versions = await asc.all(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS`);
  // The live version plus any newer one, so the text survives the next release.
  const liveIdx = versions.findIndex((v) => v.attributes.appStoreState === 'READY_FOR_SALE');
  const targets = versions.slice(0, liveIdx + 1);
  for (const v of targets) {
    try {
      const locs = await asc.all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
      for (const l of locs) {
        await asc.patch(`/v1/appStoreVersionLocalizations/${l.id}`, {
          data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { promotionalText: cfg.promotionalText } },
        });
      }
      console.log(`Set promotional text on ${v.attributes.versionString}.`);
    } catch (e) {
      console.log(`Couldn't set promotional text on ${v.attributes.versionString} (${v.attributes.appStoreState}): ${e.message.split('\n')[0]}`);
    }
  }
}

// Featuring nomination from appstore/nomination.json. Creates a draft (or
// updates the draft with the same name), then submits it when --submit.
async function nominate(asc, appId, doSubmit) {
  const n = JSON.parse(fs.readFileSync(new URL('../../appstore/nomination.json', import.meta.url), 'utf8'));
  const drafts = await asc.all('/v1/nominations?filter[state]=DRAFT');
  let nom = drafts.find((d) => d.attributes.name === n.name);
  const attributes = {
    name: n.name, type: n.type, description: n.description, notes: n.notes,
    publishStartDate: n.publishStartDate, deviceFamilies: ['IPHONE', 'IPAD'],
    hasInAppEvents: false, preOrderEnabled: false,
  };
  if (nom) {
    // Apple requires `submitted` (or `archived`) on every update.
    await asc.patch(`/v1/nominations/${nom.id}`, {
      data: { type: 'nominations', id: nom.id, attributes: { ...attributes, submitted: doSubmit } },
    });
    console.log(doSubmit ? `Submitted the nomination "${n.name}" to Apple.` : `Updated draft nomination "${n.name}".`);
    return;
  } else {
    nom = (await asc.post('/v1/nominations', {
      data: {
        type: 'nominations',
        attributes: { ...attributes, submitted: false },
        relationships: { relatedApps: { data: [{ type: 'apps', id: appId }] } },
      },
    })).data;
    console.log(`Created draft nomination "${n.name}".`);
  }
  if (doSubmit) {
    await asc.patch(`/v1/nominations/${nom.id}`, { data: { type: 'nominations', id: nom.id, attributes: { submitted: true } } });
    console.log('Submitted the nomination to Apple.');
  }
}

async function main() {
  const cmd = process.argv[2] || 'show';
  const cfg = loadListing();
  if (cmd === 'check') return console.log('Listing OK.');
  const asc = new Asc();
  const appId = await asc.appId(BUNDLE_ID);
  if (cmd === 'show') return show(asc, appId);
  if (cmd === 'nominate') return nominate(asc, appId, process.argv.includes('--submit'));
  if (cmd === 'promo') { await promo(asc, appId, cfg); return show(asc, appId); }
  throw new Error(`Unknown command ${cmd}. Use show, check, promo or nominate [--submit].`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}

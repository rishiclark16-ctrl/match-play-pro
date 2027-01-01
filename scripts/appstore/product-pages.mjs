#!/usr/bin/env node
import fs from 'node:fs';
// Syncs appstore/product-pages.json to App Store Connect Custom Product Pages.
//
//   node scripts/appstore/product-pages.mjs status          list pages, state and links
//   node scripts/appstore/product-pages.mjs sync [--dry-run] create/update pages + screenshots
//   node scripts/appstore/product-pages.mjs sync --submit    ...then send every draft page to App Review
//   node scripts/appstore/product-pages.mjs submit [--with-app]  one submission: all draft pages (+ the app
//                                                    version, with APP_BUILD_NUMBER attached)
//   node scripts/appstore/product-pages.mjs prepare       open (or create) APP_VERSION and attach
//                                                    APP_BUILD_NUMBER, without submitting
//
// Pages are matched by name. A page whose current version is already live or in
// review gets a new draft version; it is never edited in place.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Asc } from './asc.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const BUNDLE_ID = 'dev.matchgolf.app';
const SHOTS_DIR = join(ROOT, 'ios/App/fastlane/screenshots/en-US');
// Pages with "set": "betting" keep the money-led screenshots, out of the main listing's folder.
const SETS = { main: SHOTS_DIR, betting: join(ROOT, 'appstore/screenshots-betting') };
// File-name tag → App Store display type.
const DEVICES = { iPhone69: 'APP_IPHONE_67', iPadPro13: 'APP_IPAD_PRO_3GEN_129' };
const EDITABLE = new Set(['PREPARE_FOR_SUBMISSION', 'REJECTED', 'DEVELOPER_REJECTED']);

export function loadConfig(path = join(ROOT, 'appstore/product-pages.json')) {
  const cfg = JSON.parse(readFileSync(path, 'utf8'));
  const problems = [];
  const names = new Set();
  for (const p of cfg.pages) {
    if (!p.name || p.name.length > 30) problems.push(`"${p.name}": name must be 1-30 characters`);
    if (names.has(p.name)) problems.push(`"${p.name}": duplicate name`);
    names.add(p.name);
    if ((p.promotionalText || '').length > 170) problems.push(`"${p.name}": promotional text over 170 characters`);
    if (!Array.isArray(p.screenshots) || p.screenshots.length < 1 || p.screenshots.length > 10) {
      problems.push(`"${p.name}": needs 1-10 screenshots`);
    }
    const dir = SETS[p.set ?? 'main'];
    if (!dir) { problems.push(`"${p.name}": unknown screenshot set "${p.set}"`); continue; }
    const files = readdirSync(dir).filter((f) => f.endsWith('.png'));
    p.files = {};
    for (const [tag, type] of Object.entries(DEVICES)) {
      p.files[type] = (p.screenshots || []).map((n) => {
        const f = files.find((x) => x.includes(`_${tag}_`) && x.startsWith(String(n).padStart(2, '0') + '_'));
        if (!f) problems.push(`"${p.name}": no ${tag} screenshot number ${n}`);
        return f && join(dir, f);
      });
    }
  }
  if (cfg.pages.length > 70) problems.push('App Store Connect allows at most 70 custom product pages');
  if (problems.length) throw new Error('product-pages.json:\n  ' + problems.join('\n  '));
  return cfg;
}

async function listPages(asc, appId) {
  const pages = await asc.all(`/v1/apps/${appId}/appCustomProductPages?limit=200`);
  for (const p of pages) {
    p.versions = await asc.all(`/v1/appCustomProductPages/${p.id}/appCustomProductPageVersions?limit=50`);
  }
  return pages;
}

// The draft a page is being edited in, if any; otherwise its newest version.
// Version numbers can be missing or equal, so prefer the editable draft
// explicitly — otherwise sync and submit can pick different versions.
const latest = (versions) =>
  versions.find((v) => EDITABLE.has(v.attributes.state)) ||
  [...versions].sort((a, b) => Number(b.attributes.version || 0) - Number(a.attributes.version || 0))[0];

async function createPage(asc, appId, cfg, page) {
  const res = await asc.post('/v1/appCustomProductPages', {
    data: {
      type: 'appCustomProductPages',
      attributes: { name: page.name },
      relationships: {
        app: { data: { type: 'apps', id: appId } },
        appCustomProductPageVersions: { data: [{ type: 'appCustomProductPageVersions', id: '${version}' }] },
      },
    },
    included: [
      {
        type: 'appCustomProductPageVersions',
        id: '${version}',
        relationships: {
          appCustomProductPageLocalizations: {
            data: [{ type: 'appCustomProductPageLocalizations', id: '${localization}' }],
          },
        },
      },
      {
        type: 'appCustomProductPageLocalizations',
        id: '${localization}',
        attributes: { locale: cfg.locale, promotionalText: page.promotionalText },
      },
    ],
  });
  return res.data;
}

async function editableVersion(asc, remote) {
  const v = latest(remote.versions);
  if (v && EDITABLE.has(v.attributes.state)) return v;
  const res = await asc.post('/v1/appCustomProductPageVersions', {
    data: {
      type: 'appCustomProductPageVersions',
      relationships: { appCustomProductPage: { data: { type: 'appCustomProductPages', id: remote.id } } },
    },
  });
  return res.data;
}

async function localization(asc, cfg, versionId, promotionalText) {
  const locs = await asc.all(`/v1/appCustomProductPageVersions/${versionId}/appCustomProductPageLocalizations`);
  let loc = locs.find((l) => l.attributes.locale === cfg.locale);
  if (!loc) {
    loc = (
      await asc.post('/v1/appCustomProductPageLocalizations', {
        data: {
          type: 'appCustomProductPageLocalizations',
          attributes: { locale: cfg.locale, promotionalText },
          relationships: {
            appCustomProductPageVersion: { data: { type: 'appCustomProductPageVersions', id: versionId } },
          },
        },
      })
    ).data;
  } else if (promotionalText !== undefined && loc.attributes.promotionalText !== promotionalText) {
    // No promotionalText in the config: keep whatever App Store Connect has.
    await asc.patch(`/v1/appCustomProductPageLocalizations/${loc.id}`, {
      data: { type: 'appCustomProductPageLocalizations', id: loc.id, attributes: { promotionalText } },
    });
  }
  return loc;
}

async function syncScreenshots(asc, locId, page) {
  const sets = await asc.all(`/v1/appCustomProductPageLocalizations/${locId}/appScreenshotSets`);
  for (const [type, files] of Object.entries(page.files)) {
    let set;
    // A page can hold more than one set of a type (left by stopped uploads).
    for (const old of sets.filter((s) => s.attributes.screenshotDisplayType === type)) {
      // Delete the whole set rather than its screenshots one by one: a stopped
      // upload can leave screenshots Apple won't list or delete, and the set
      // then hits the 10-screenshot limit (409 "Too many screenshots").
      await asc.del(`/v1/appScreenshotSets/${old.id}`);
    }
    {
      set = (
        await asc.post('/v1/appScreenshotSets', {
          data: {
            type: 'appScreenshotSets',
            attributes: { screenshotDisplayType: type },
            relationships: {
              appCustomProductPageLocalization: { data: { type: 'appCustomProductPageLocalizations', id: locId } },
            },
          },
        })
      ).data;
    }
    // Apple can hand back a set that already holds screenshots; clear it.
    const left = await asc.all(`/v1/appScreenshotSets/${set.id}/appScreenshots`);
    if (left.length) {
      console.log(`    ${type}: set ${set.id} came back with ${left.length} screenshots; deleting them`);
      for (const s of left) await asc.del(`/v1/appScreenshots/${s.id}`);
    }
    for (const f of files) await asc.uploadScreenshot(set.id, f);
    console.log(`    ${type}: ${files.length} screenshots`);
  }
}

// One App Review submission holding every draft custom product page and,
// with withApp, the editable app version (build attached, release type set).
// Apple allows one open submission per app, so everything goes in together.
// The App Store version being released: the open one (or APP_VERSION's),
// created when the last one is live, with build APP_BUILD_NUMBER attached.
// Used on its own (`prepare`) so screenshots can be uploaded to a new
// version before it is submitted (Apple Watch screenshots, for one).
async function openVersion(asc, appId, env = process.env) {
  // Filter here, not in the query: Apple's appStoreState filter missed an
  // open 3.2.1 version.
  const OPEN = new Set(['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED']);
  const versions = (await asc.all(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS`))
    .filter((x) => OPEN.has(x.attributes.appStoreState));
  let v = versions.find((x) => x.attributes.versionString === env.APP_VERSION) || versions[0];
  // No version open (the last one is live): create the one being built.
  if (!v && env.APP_VERSION) {
    v = (await asc.post('/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'IOS', versionString: env.APP_VERSION },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    })).data;
    console.log(`Created app version ${env.APP_VERSION}.`);
  }
  if (!v) throw new Error('No app version is open for editing.');
  if (env.APP_BUILD_NUMBER) {
    const q = `filter[app]=${appId}&filter[version]=${encodeURIComponent(env.APP_BUILD_NUMBER)}` +
      `&filter[preReleaseVersion.version]=${encodeURIComponent(v.attributes.versionString)}`;
    const build = (await asc.get(`/v1/builds?${q}`)).data?.[0];
    if (!build) throw new Error(`Build ${env.APP_BUILD_NUMBER} of ${v.attributes.versionString} not found.`);
    await asc.patch(`/v1/appStoreVersions/${v.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
    console.log(`Attached build ${env.APP_BUILD_NUMBER} to ${v.attributes.versionString}.`);
  }
  return v;
}

async function submit(asc, appId, { withApp = false, env = process.env } = {}) {
  const items = [];
  if (withApp) {
    const v = await openVersion(asc, appId, env);
    // "What's New" on every language the listing already has (the listing is
    // en-CA, so tools that assume en-US fail).
    const notes = (env.RELEASE_NOTES || '').trim();
    if (notes) {
      const locs = await asc.all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
      for (const l of locs) {
        await asc.patch(`/v1/appStoreVersionLocalizations/${l.id}`, {
          data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { whatsNew: notes } },
        });
      }
      console.log(`Set "What's New" on ${locs.map((l) => l.attributes.locale).join(', ')}.`);
    }
    // Description from appstore/description.txt (Apple only accepts it on a
    // version that is open for editing, so it ships with the next release).
    const descPath = new URL('../../appstore/description.txt', import.meta.url);
        if (fs.existsSync(descPath)) {
      const description = fs.readFileSync(descPath, 'utf8').trim();
      const locs = await asc.all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
      for (const l of locs) {
        await asc.patch(`/v1/appStoreVersionLocalizations/${l.id}`, {
          data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { description } },
        });
      }
      console.log(`Set the description on ${locs.map((l) => l.attributes.locale).join(', ')}.`);
    }
    // Subtitle (app info) and keywords (version) from appstore/listing.json.
    const listingPath = new URL('../../appstore/listing.json', import.meta.url);
    if (fs.existsSync(listingPath)) {
      const { subtitle, keywords } = JSON.parse(fs.readFileSync(listingPath, 'utf8'));
      if (keywords) {
        const locs = await asc.all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
        for (const l of locs) {
          await asc.patch(`/v1/appStoreVersionLocalizations/${l.id}`, {
            data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { keywords } },
          });
        }
        console.log('Set keywords.');
      }
      if (subtitle) {
        const infos = await asc.all(`/v1/apps/${appId}/appInfos`);
        const editing = infos.filter((i) => !/READY_FOR_(SALE|DISTRIBUTION)/.test(i.attributes.appStoreState || i.attributes.state || ''));
        for (const info of editing) {
          for (const l of await asc.all(`/v1/appInfos/${info.id}/appInfoLocalizations`)) {
            await asc.patch(`/v1/appInfoLocalizations/${l.id}`, {
              data: { type: 'appInfoLocalizations', id: l.id, attributes: { subtitle } },
            });
          }
        }
        console.log(editing.length ? 'Set subtitle.' : 'Subtitle not set: no app info open for editing.');
      }
    }
    // Age rating answers Apple adds over time (e.g. socialMedia). Only the
    // owner decides these; they are passed in as JSON, never guessed.
    if (env.AGE_RATING_JSON) {
      const attributes = JSON.parse(env.AGE_RATING_JSON);
      // The declaration hangs off the app info record being edited (not the
      // live one), not off the version.
      const infos = await asc.all(`/v1/apps/${appId}/appInfos`);
      const editing = infos.filter((i) => !/READY_FOR_(SALE|DISTRIBUTION)/.test(i.attributes.appStoreState || i.attributes.state || ''));
      for (const info of editing.length ? editing : infos) {
        const decl = (await asc.get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
        await asc.patch(`/v1/ageRatingDeclarations/${decl.id}`, {
          data: { type: 'ageRatingDeclarations', id: decl.id, attributes },
        });
        console.log(`Age rating updated on app info ${info.id}: ${JSON.stringify(attributes)}`);
      }
    }
    const releaseType = env.AUTOMATIC_RELEASE === 'false' ? 'MANUAL' : 'AFTER_APPROVAL';
    await asc.patch(`/v1/appStoreVersions/${v.id}`, {
      data: { type: 'appStoreVersions', id: v.id, attributes: { releaseType } },
    });
    items.push({ appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } }, label: `App ${v.attributes.versionString}` });
  }
  for (const p of await listPages(asc, appId)) {
    const v = latest(p.versions);
    if (v && EDITABLE.has(v.attributes.state)) {
      items.push({
        appCustomProductPageVersion: { data: { type: 'appCustomProductPageVersions', id: v.id } },
        label: `Page "${p.attributes.name}"`,
      });
    }
  }
  // Draft in-app events (scripts/appstore/event.mjs create) go in the same
  // submission: with the app on a release, or on their own (submit-pages)
  // when the release has already gone to review.
  for (const e of await asc.all(`/v1/apps/${appId}/appEvents`).catch(() => [])) {
    if (['DRAFT', 'READY_FOR_REVIEW'].includes(e.attributes.eventState)) {
      items.push({ appEvent: { data: { type: 'appEvents', id: e.id } }, label: `Event "${e.attributes.referenceName}"` });
    }
  }
  const open = await asc.all(`/v1/apps/${appId}/reviewSubmissions?filter[state]=READY_FOR_REVIEW&filter[platform]=IOS`);
  if (!items.length) {
    // Items from an earlier, interrupted run can sit in an unsent submission.
    if (!open[0]) return console.log('Nothing to submit.');
    await asc.patch(`/v1/reviewSubmissions/${open[0].id}`, {
      data: { type: 'reviewSubmissions', id: open[0].id, attributes: { submitted: true } },
    });
    return console.log(`Sent the waiting submission ${open[0].id} to App Review.`);
  }

  const sub =
    open[0] ||
    (
      await asc.post('/v1/reviewSubmissions', {
        data: {
          type: 'reviewSubmissions',
          attributes: { platform: 'IOS' },
          relationships: { app: { data: { type: 'apps', id: appId } } },
        },
      })
    ).data;
  let skipped = 0;
  for (const { label, ...rel } of items) {
    try {
      await asc.post('/v1/reviewSubmissionItems', {
        data: {
          type: 'reviewSubmissionItems',
          relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } }, ...rel },
        },
      });
      console.log(`  + ${label}`);
    } catch (e) {
      if (/already/i.test(e.message)) console.log(`  = ${label} (already in the submission)`);
      else if (rel.appCustomProductPageVersion && /screenshot missing/i.test(e.message)) {
        console.log(`  ! ${label} left out: it has no screenshots yet. Add them, then submit it on its own.`);
        skipped++;
      } else if (rel.appCustomProductPageVersion && /being processed|upload is in progress|not in valid state/i.test(e.message)) {
        // A screenshot still processing, or stuck "upload in progress", must
        // not hold up the app or an event. Re-upload it (product-pages) and
        // submit the page on its own later.
        console.log(`  ! ${label} left out: a screenshot is still processing or stuck uploading. Run product-pages, then submit-pages.`);
        skipped++;
      } else if (rel.appEvent) {
        // An incomplete event must never hold up the app release.
        console.log(`  ! ${label} left out: ${e.message.split('\n').slice(0, 3).join(' / ')}`);
        skipped++;
      } else throw e;
    }
  }
  if (skipped === items.length) {
    // Apple refuses to send an empty submission; leave it for the next run.
    return console.log('Nothing left to send: every item was left out (see above).');
  }
  await asc.patch(`/v1/reviewSubmissions/${sub.id}`, {
    data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } },
  });
  console.log(`Sent ${items.length - skipped} item(s) to App Review.`);
}

// Takes product pages back out of a submission that was never sent, so they
// can be edited again (e.g. to replace a screenshot whose upload got stuck).
async function unsubmit(asc, appId) {
  const open = await asc.all(`/v1/apps/${appId}/reviewSubmissions?filter[state]=READY_FOR_REVIEW&filter[platform]=IOS`);
  if (!open[0]) return console.log('No unsent submission.');
  const items = await asc.all(`/v1/reviewSubmissions/${open[0].id}/items?include=appCustomProductPageVersion`);
  for (const it of items) {
    if (!it.relationships?.appCustomProductPageVersion?.data) continue;
    await asc.del(`/v1/reviewSubmissionItems/${it.id}`);
    console.log(`  - removed ${it.relationships.appCustomProductPageVersion.data.id}`);
  }
}

async function status(asc, appId) {
  const versions = await asc.all(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS`);
  for (const v of versions) console.log(`App ${v.attributes.versionString}: ${v.attributes.appStoreState}`);
  const subs = await asc.all(`/v1/apps/${appId}/reviewSubmissions?filter[platform]=IOS&limit=5`);
  for (const s of subs.slice(0, 5)) console.log(`Review submission ${s.id}: ${s.attributes.state} (submitted ${s.attributes.submittedDate ?? '-'})`);
  for (const e of await asc.all(`/v1/apps/${appId}/appEvents`).catch(() => [])) {
    console.log(`Event "${e.attributes.referenceName}": ${e.attributes.eventState}`);
  }
  const pages = await listPages(asc, appId);
  if (!pages.length) return console.log('No custom product pages yet.');
  for (const p of pages) {
    const v = latest(p.versions);
    console.log(`- ${p.attributes.name}: ${v?.attributes.state ?? 'no version'}${p.attributes.visible ? ' (visible)' : ''}`);
    if (p.attributes.url) console.log(`    ${p.attributes.url}`);
  }
}

async function sync(asc, appId, cfg, { dryRun, doSubmit }) {
  const remote = dryRun ? [] : await listPages(asc, appId);
  for (const page of cfg.pages) {
    let r = remote.find((p) => p.attributes.name === page.name);
    console.log(`${r ? 'Update' : 'Create'} "${page.name}" — screenshots ${page.screenshots.join(', ')}`);
    if (dryRun) continue;
    const cur = r && latest(r.versions);
    if (cur && !EDITABLE.has(cur.attributes.state) && !/ACCEPTED|APPROVED|READY_FOR_DISTRIBUTION|REPLACED_WITH_NEW_VERSION/.test(cur.attributes.state)) {
      console.log(`    skipped: waiting for review (${cur.attributes.state})`);
      continue;
    }
    if (!r) {
      r = await createPage(asc, appId, cfg, page);
      r.versions = await asc.all(`/v1/appCustomProductPages/${r.id}/appCustomProductPageVersions`);
    }
    const version = await editableVersion(asc, r);
    const loc = await localization(asc, cfg, version.id, page.promotionalText);
    await syncScreenshots(asc, loc.id, page);
  }
  const extra = remote.filter((p) => !cfg.pages.some((c) => c.name === p.attributes.name));
  for (const p of extra) console.log(`Note: "${p.attributes.name}" is in App Store Connect but not in the config (left alone).`);
  if (doSubmit && !dryRun) await submit(asc, appId);
}

async function main() {
  const [cmd = 'status', ...flags] = process.argv.slice(2);
  const dryRun = flags.includes('--dry-run');
  const cfg = loadConfig();
  if (cmd === 'check' || (cmd === 'sync' && dryRun)) {
    console.log(`Config OK: ${cfg.pages.length} pages.`);
    if (cmd === 'check') return;
  }
  const asc = dryRun ? null : new Asc();
  const appId = dryRun ? null : await asc.appId(BUNDLE_ID);
  if (!dryRun && cfg.locale === 'auto') {
    cfg.locale = (await asc.get(`/v1/apps/${appId}`)).data.attributes.primaryLocale;
    console.log(`Using the app's primary locale: ${cfg.locale}`);
  }
  if (cmd === 'status') return status(asc, appId);
  if (cmd === 'sync') {
    await sync(asc, appId, cfg, { dryRun, doSubmit: flags.includes('--submit') });
    if (!dryRun) await status(asc, appId);
    return;
  }
  if (cmd === 'submit') {
    await submit(asc, appId, { withApp: flags.includes('--with-app') });
    return status(asc, appId);
  }
  if (cmd === 'prepare') {
    const v = await openVersion(asc, appId);
    return console.log(`App version ${v.attributes.versionString} is open for editing (${v.attributes.appStoreState}).`);
  }
  if (cmd === 'unsubmit') {
    await unsubmit(asc, appId);
    return status(asc, appId);
  }
  throw new Error(`Unknown command ${cmd}. Use status, check, sync, prepare, submit or unsubmit.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

#!/usr/bin/env node
// Read-only: lists the app's subscriptions and their Offer Codes (the launch promo codes),
// with how many codes each has and whether they are active.
//   node scripts/appstore/offers.mjs
import { Asc } from './asc.mjs';

const asc = new Asc();
const appId = await asc.appId('dev.matchgolf.app');
const groups = await asc.all(`/v1/apps/${appId}/subscriptionGroups`);
let total = 0;
for (const g of groups) {
  console.log(`Group: ${g.attributes.referenceName}`);
  for (const s of await asc.all(`/v1/subscriptionGroups/${g.id}/subscriptions`)) {
    const a = s.attributes;
    console.log(`  ${a.name} (${a.productId}): ${a.state}`);
    const offers = await asc.all(`/v1/subscriptions/${s.id}/offerCodes`).catch((e) => { console.log(`    offer codes: ${e.message}`); return []; });
    if (!offers.length) console.log('    no offer codes');
    for (const o of offers) {
      total++;
      const oa = o.attributes;
      console.log(`    Offer "${oa.name}": ${oa.active ? 'active' : 'INACTIVE'} | ${oa.offerMode} ${oa.duration} x${oa.numberOfPeriods} | customers ${(oa.customerEligibilities || []).join(',')}`);
      const custom = await asc.all(`/v1/subscriptionOfferCodes/${o.id}/customCodes`).catch(() => []);
      for (const c of custom) console.log(`      custom code ${c.attributes.customCode}: ${c.attributes.active ? 'active' : 'inactive'}, ${c.attributes.numberOfCodes} uses, expires ${c.attributes.expirationDate || 'never'}`);
      const one = await asc.all(`/v1/subscriptionOfferCodes/${o.id}/oneTimeUseCodes`).catch(() => []);
      for (const c of one) console.log(`      one-time batch: ${c.attributes.numberOfCodes} codes, ${c.attributes.active ? 'active' : 'inactive'}, expires ${c.attributes.expirationDate}`);
    }
  }
}
console.log(`${total} offer code(s) in all.`);

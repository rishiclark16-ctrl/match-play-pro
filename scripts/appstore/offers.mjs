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

// node scripts/appstore/offers.mjs create  (env OFFER_CODE): adds a free-year Pro Annual offer
// for people who have never subscribed (NEW), with a custom code of 500 uses. Idempotent by name.
if (process.argv[2] === 'create') {
  const code = (process.env.OFFER_CODE || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,64}$/.test(code)) throw new Error('OFFER_CODE must be 4-64 letters/digits');
  const sub = (await asc.all(`/v1/subscriptionGroups/${groups[0].id}/subscriptions`)).find((s) => s.attributes.productId === 'dev.matchgolf.pro_annual');
  const name = 'Free Pro (new)';
  let offer = (await asc.all(`/v1/subscriptions/${sub.id}/offerCodes`)).find((o) => o.attributes.name === name);
  if (!offer) {
    const prices = await asc.all(`/v1/subscriptions/${sub.id}/prices?include=territory&limit=200`);
    const terr = [...new Set(prices.map((p) => p.relationships?.territory?.data?.id).filter(Boolean))];
    console.log(`Territories: ${terr.length}`);
    const included = terr.map((t, i) => ({
      type: 'subscriptionOfferCodePrices', id: `\${p${i}}`,
      relationships: { territory: { data: { type: 'territories', id: t } } },
    }));
    offer = (await asc.post('/v1/subscriptionOfferCodes', {
      data: {
        type: 'subscriptionOfferCodes',
        attributes: { name, customerEligibilities: ['NEW'], offerEligibility: 'STACK_WITH_INTRO_OFFERS', offerMode: 'FREE_TRIAL', duration: 'ONE_YEAR', numberOfPeriods: 1 },
        relationships: {
          subscription: { data: { type: 'subscriptions', id: sub.id } },
          prices: { data: included.map((p) => ({ type: p.type, id: p.id })) },
        },
      },
      included,
    })).data;
    console.log(`Created offer "${name}" (${offer.id})`);
  }
  const existing = await asc.all(`/v1/subscriptionOfferCodes/${offer.id}/customCodes`).catch(() => []);
  if (existing.some((c) => c.attributes.customCode === code)) console.log(`Code ${code} already exists.`);
  else {
    await asc.post('/v1/subscriptionOfferCodeCustomCodes', {
      data: { type: 'subscriptionOfferCodeCustomCodes', attributes: { customCode: code, numberOfCodes: 500 },
        relationships: { offerCode: { data: { type: 'subscriptionOfferCodes', id: offer.id } } } },
    });
    console.log(`Created code ${code} (500 uses). Redeem: https://apps.apple.com/redeem?ctx=offercodes&id=6758272932&code=${code}`);
  }
}

#!/usr/bin/env node
// Lists the team's signing certificates (and can revoke the ones CI made).
//   node scripts/appstore/certs.mjs list
//   node scripts/appstore/certs.mjs revoke-ci   revoke Development certs created through the API
//                                               (what cloud-signed CI builds create), never Distribution
import { Asc } from './asc.mjs';

const asc = new Asc();
const certs = await asc.all('/v1/certificates?limit=200');
const rows = certs.map((c) => ({
  id: c.id,
  type: c.attributes.certificateType,
  name: c.attributes.name,
  display: c.attributes.displayName,
  platform: c.attributes.platform,
  expires: c.attributes.expirationDate?.slice(0, 10),
}));
const cmd = process.argv[2] || 'list';
console.log(`${rows.length} certificate(s):`);
for (const r of rows) console.log(`- ${r.type} | ${r.display || r.name} | expires ${r.expires} | ${r.id}`);

if (cmd === 'revoke-ci') {
  const ci = rows.filter((r) => /DEVELOPMENT/.test(r.type) && /created via api/i.test(`${r.name} ${r.display}`));
  console.log(`Revoking ${ci.length} CI-created development certificate(s).`);
  for (const r of ci) {
    await asc.del(`/v1/certificates/${r.id}`);
    console.log(`  revoked ${r.id}`);
  }
}

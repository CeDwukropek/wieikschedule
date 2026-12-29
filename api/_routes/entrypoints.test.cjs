const test=require('node:test'),assert=require('node:assert/strict');
// Vercel loads each function with require(): a dependency that is ESM only (as jose 6 under firebase-admin 14)
// crashes every API call on Node versions without require(esm), before any handler runs.
for(const area of ['my-plan','schedule','plan-items','calendar-sync'])
  test(`api/${area} loads with require`,()=>{assert.equal(typeof require(`../${area}/[action].js`),'function');});
test('firebase-admin and its token check load with require',()=>{
  assert.equal(typeof require('../_lib/firebaseAdmin').getFirebaseAdminAuth,'function');
  require('jwks-rsa');
});

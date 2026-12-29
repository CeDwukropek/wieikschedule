const test=require('node:test'),assert=require('node:assert/strict');
const settingsLib=require('../../_lib/userSettings');
// A tiny stand-in for the Supabase query builder: user_settings rows by user_id.
function fakeDb(rows=new Map(),{missing=false}={}){
  const writes=[];
  const db={rows,writes,from(table){
    assert.equal(table,'user_settings');
    const query={select(){return query;},eq(_column,value){query.id=value;return query;},
      async maybeSingle(){return missing?{data:null,error:{code:'PGRST205'}}:{data:rows.get(query.id)||null,error:null};},
      async upsert(row){if(missing)return {error:{code:'42P01'}};writes.push(row);rows.set(row.user_id,{settings:row.settings,updated_at:row.updated_at});return {error:null};}};
    return query;
  }};
  return db;
}
function fakeLegacy(doc=null,{fail=false}={}){
  const store={doc,writes:[],read:async()=>{if(fail)throw new Error('offline');return store.doc;},
    write:async(uid,settings,at)=>{store.writes.push({uid,settings,at});store.doc={settings,at};}};
  return store;
}
function use(store){Object.assign(settingsLib.legacyStore,store);}
const original={...settingsLib.legacyStore};
test.afterEach(()=>Object.assign(settingsLib.legacyStore,original));
const at=iso=>Date.parse(iso);

test('first read copies Firestore settings into Supabase, keeping their time',async()=>{
  const db=fakeDb();use(fakeLegacy({settings:{viewMode:'week'},at:at('2026-12-01T10:00:00Z')}));
  const result=await settingsLib.readSettings(db,'user-1','uid-1',{legacy:true});
  assert.deepEqual(result,{settings:{viewMode:'week'},updated_at:'2026-12-01T10:00:00.000Z'});
  assert.deepEqual(db.writes,[{user_id:'user-1',settings:{viewMode:'week'},updated_at:'2026-12-01T10:00:00.000Z'}]);
});
test('a newer Firestore copy (written by an old app) wins; an older one is ignored',async()=>{
  const rows=new Map([['user-1',{settings:{viewMode:'day'},updated_at:'2026-12-10T10:00:00Z'}]]);
  let db=fakeDb(rows);use(fakeLegacy({settings:{viewMode:'week'},at:at('2026-12-11T10:00:00Z')}));
  assert.deepEqual((await settingsLib.readSettings(db,'user-1','uid-1',{legacy:true})).settings,{viewMode:'week'});
  assert.equal(db.writes.length,1);
  db=fakeDb(new Map([['user-1',{settings:{viewMode:'day'},updated_at:'2026-12-12T10:00:00Z'}]]));
  assert.deepEqual((await settingsLib.readSettings(db,'user-1','uid-1',{legacy:true})).settings,{viewMode:'day'});
  assert.equal(db.writes.length,0);
});
test('a failed Firestore read never answers "nothing saved"',async()=>{
  use(fakeLegacy(null,{fail:true}));
  await assert.rejects(settingsLib.readSettings(fakeDb(),'user-1','uid-1',{legacy:true}),{code:'SETTINGS_UNAVAILABLE'});
  const rows=new Map([['user-1',{settings:{viewMode:'day'},updated_at:'2026-12-12T10:00:00Z'}]]);
  assert.deepEqual((await settingsLib.readSettings(fakeDb(rows),'user-1','uid-1',{legacy:true})).settings,{viewMode:'day'});
});
test('without the bridge Firestore is not touched',async()=>{
  use({read:async()=>assert.fail('must not read'),write:async()=>assert.fail('must not write')});
  assert.deepEqual(await settingsLib.readSettings(fakeDb(),'user-1','uid-1',{legacy:false}),{settings:null,updated_at:null});
  await settingsLib.saveSettings(fakeDb(),'user-1','uid-1',{settings:{a:1}},{legacy:false});
});
test('a save goes to Supabase and the same instant to Firestore, so the next read keeps Supabase',async()=>{
  const db=fakeDb(),legacy=fakeLegacy();use(legacy);
  const {updated_at}=await settingsLib.saveSettings(db,'user-1','uid-1',{settings:{currentSchedule:'x'}},{legacy:true});
  assert.equal(db.writes[0].updated_at,updated_at);assert.equal(legacy.writes[0].at,Date.parse(updated_at));
  db.writes.length=0;
  assert.deepEqual((await settingsLib.readSettings(db,'user-1','uid-1',{legacy:true})).settings,{currentSchedule:'x'});
  assert.equal(db.writes.length,0);
});
test('a failed Firestore mirror does not fail the save; before the migration Firestore is the store',async()=>{
  use(fakeLegacy(null));settingsLib.legacyStore.write=async()=>{throw new Error('offline');};
  await settingsLib.saveSettings(fakeDb(),'user-1','uid-1',{settings:{a:1}},{legacy:true});
  await assert.rejects(settingsLib.saveSettings(fakeDb(new Map(),{missing:true}),'user-1','uid-1',{settings:{a:1}},{legacy:true}),{code:'SETTINGS_UNAVAILABLE'});
  const legacy=fakeLegacy({settings:{b:2},at:at('2026-12-01T00:00:00Z')});use(legacy);
  const db=fakeDb(new Map(),{missing:true});
  assert.deepEqual((await settingsLib.readSettings(db,'user-1','uid-1',{legacy:true})).settings,{b:2});
  await settingsLib.saveSettings(db,'user-1','uid-1',{settings:{c:3}},{legacy:true});
  assert.deepEqual(legacy.doc.settings,{c:3});
});
test('settings must be one bounded object',async()=>{
  for(const settings of [null,[],'x',7])
    await assert.rejects(settingsLib.saveSettings(fakeDb(),'user-1','uid-1',{settings},{legacy:false}),{code:'INVALID_SETTINGS'});
  await assert.rejects(settingsLib.saveSettings(fakeDb(),'user-1','uid-1',{settings:{big:'x'.repeat(settingsLib.MAX_BYTES)}},{legacy:false}),{code:'SETTINGS_TOO_LARGE'});
});

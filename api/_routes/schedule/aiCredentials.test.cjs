const test=require('node:test'),assert=require('node:assert/strict');
process.env.SCHEDULE_TOOL_SECRET=process.env.SCHEDULE_TOOL_SECRET||'synthetic-secret-synthetic-secret-0123456789';
const credentials=require('../../_lib/aiCredentials');
function fakeDb(rows=new Map()){
  const db={rows,upserts:[],from(table){
    assert.equal(table,'ai_credentials');
    const query={select(){return query;},eq(_c,value){query.id=value;return query;},
      async maybeSingle(){return {data:rows.get(query.id)||null,error:null};},
      async upsert(row,options){db.upserts.push({row,options});
        if(!(options?.ignoreDuplicates&&rows.has(row.user_id)))rows.set(row.user_id,row);return {error:null};}};
    return query;
  }};
  return db;
}
const original={...credentials.legacyStore};
test.afterEach(()=>Object.assign(credentials.legacyStore,original));
const ctx=db=>({db,userId:'user-1'});

test('a Firestore record is copied with its key still encrypted and still decrypts',async()=>{
  const encrypted=credentials.encrypt('uid-1','sk-synthetic');
  credentials.legacyStore.read=async uid=>{assert.equal(uid,'uid-1');return {provider:'n8n',model:'m',encrypted_key:encrypted};};
  const db=fakeDb();
  const found=await credentials.read('uid-1',ctx(db));
  assert.equal(credentials.decrypt('uid-1',found.encrypted_key),'sk-synthetic');
  assert.deepEqual(db.rows.get('user-1').encrypted_key,encrypted);
  credentials.legacyStore.read=async()=>assert.fail('Firestore is not asked again');
  assert.equal(credentials.decrypt('uid-1',(await credentials.read('uid-1',ctx(db))).encrypted_key),'sk-synthetic');
});
test('nothing in Firestore stores the defaults once',async()=>{
  credentials.legacyStore.read=async()=>({});
  const db=fakeDb();
  assert.deepEqual(credentials.publicSettings(await credentials.read('uid-1',ctx(db))),credentials.publicSettings({}));
  assert.equal(db.rows.get('user-1').provider,'n8n');assert.equal(db.rows.get('user-1').encrypted_key,null);
});
test('a failed Firestore read is an error, not "no key"',async()=>{
  credentials.legacyStore.read=async()=>{throw new Error('offline');};
  await assert.rejects(credentials.read('uid-1',ctx(fakeDb())),{code:'AI_SETTINGS_UNAVAILABLE'});
});
test('a save keeps the copied key unless a new one is given or it is removed',async()=>{
  const encrypted=credentials.encrypt('uid-1','sk-old');
  credentials.legacyStore.read=async()=>({provider:'n8n',encrypted_key:encrypted});
  const db=fakeDb();
  assert.equal((await credentials.save('uid-1',{provider:'odysseus'},ctx(db))).has_api_key,true);
  assert.deepEqual(db.rows.get('user-1').encrypted_key,encrypted);
  await credentials.save('uid-1',{provider:'n8n',api_key:'sk-new'},ctx(db));
  assert.equal(credentials.decrypt('uid-1',db.rows.get('user-1').encrypted_key),'sk-new');
  assert.equal((await credentials.save('uid-1',{provider:'n8n',remove_api_key:true},ctx(db))).has_api_key,false);
  assert.equal(db.rows.get('user-1').encrypted_key,null);
});

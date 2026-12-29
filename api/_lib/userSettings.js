"use strict";
// A signed-in person's app settings (group sets, view options, colours) live in Supabase `user_settings`.
// They used to live in Firestore `userSettings/{firebaseUid}`; this module bridges the two while old copies of the
// app may still be open on phones (they read and write Firestore directly, and a phone keeps a page for days):
// - a read takes the newer of the two copies and copies a newer Firestore copy into Supabase;
// - a write also goes to Firestore, so an old copy of the app still sees the change live.
// LEGACY_FIRESTORE_SETTINGS=off ends the bridge (no Firestore reads or writes) once old copies are gone.
const {getFirebaseAdminAuth}=require('./firebaseAdmin');
const {getUserIdByFirebaseUid}=require('./users');
const {fail,databaseError}=require('./schedule');
const MAX_BYTES=200000;
const STAGING=()=>process.env.SCHEDULE_ENVIRONMENT==='staging';
const legacyOn=()=>!STAGING()&&process.env.LEGACY_FIRESTORE_SETTINGS!=='off';
// Before the migration is applied the table does not exist yet; Firestore then stays the only store.
const missingTable=error=>Boolean(error)&&(error.code==='42P01'||error.code==='PGRST205');

function firestore() {
  getFirebaseAdminAuth();
  return require('firebase-admin/firestore');
}
function plainObject(value){return Boolean(value)&&typeof value==='object'&&!Array.isArray(value);}
function millis(value){
  if(!value)return 0;
  if(typeof value.toMillis==='function')return value.toMillis();
  const time=Date.parse(value);return Number.isFinite(time)?time:0;
}
async function readLegacy(firebaseUid){
  const {getFirestore}=firestore();
  const snapshot=await getFirestore().collection('userSettings').doc(firebaseUid).get();
  const data=snapshot.exists?snapshot.data():null;
  return plainObject(data?.settings)?{settings:data.settings,at:millis(data.updatedAt)}:null;
}
async function writeLegacy(firebaseUid,settings,at){
  const {getFirestore,Timestamp}=firestore();
  await getFirestore().collection('userSettings').doc(firebaseUid).set({settings,updatedAt:Timestamp.fromMillis(at)});
}
// Replaced in tests.
const legacyStore={read:readLegacy,write:writeLegacy};
async function readRow(db,userId){
  if(!userId)return {row:null};
  const {data,error}=await db.from('user_settings').select('settings,updated_at').eq('user_id',userId).maybeSingle();
  if(missingTable(error))return {row:null,missing:true};
  databaseError(error);
  return {row:data?{settings:data.settings,at:millis(data.updated_at)}:null};
}
async function writeRow(db,userId,settings,at){
  const {error}=await db.from('user_settings').upsert({user_id:userId,settings,updated_at:new Date(at).toISOString()},{onConflict:'user_id'});
  if(missingTable(error))return false;
  databaseError(error);return true;
}

// The current settings of an account: {settings, updated_at} (settings null when nothing was ever saved).
// A Firestore copy that is newer (written by an old copy of the app) wins and is copied into Supabase.
async function readSettings(db,userId,firebaseUid,{legacy=legacyOn()}={}){
  const [own,old]=await Promise.all([
    readRow(db,userId),
    legacy?legacyStore.read(firebaseUid).then(value=>({value}),error=>({error})):Promise.resolve({value:null}),
  ]);
  if(old.error){
    // Without either copy a reply of "nothing saved" would let the app overwrite the settings with defaults.
    if(!own.row)fail(503,'SETTINGS_UNAVAILABLE','Ustawienia są chwilowo niedostępne.');
    console.error('Firestore settings read failed:',old.error?.message||old.error);
  }
  let best=own.row;
  if(old.value&&(!best||old.value.at>best.at)){
    best=old.value;
    if(userId&&!own.missing)await writeRow(db,userId,best.settings,best.at||Date.now()).catch(error=>console.error('Settings copy failed:',error?.message||error));
  }
  return {settings:best?best.settings:null,updated_at:best&&best.at?new Date(best.at).toISOString():null};
}

function validSettings(value){
  if(!plainObject(value))fail(422,'INVALID_SETTINGS','Nieprawidłowe ustawienia.');
  let size=0;
  try{size=Buffer.byteLength(JSON.stringify(value));}catch{fail(422,'INVALID_SETTINGS','Nieprawidłowe ustawienia.');}
  if(size>MAX_BYTES)fail(413,'SETTINGS_TOO_LARGE','Ustawienia są zbyt duże.');
  return value;
}
// Replaces the whole map, so removed group sets disappear too.
async function saveSettings(db,userId,firebaseUid,body,{legacy=legacyOn()}={}){
  const settings=validSettings(body?.settings);
  const at=Date.now();
  const [stored,mirrored]=await Promise.allSettled([
    writeRow(db,userId,settings,at),
    legacy?legacyStore.write(firebaseUid,settings,at):Promise.resolve(true),
  ]);
  if(stored.status==='rejected')throw stored.reason;
  if(mirrored.status==='rejected'){
    // Supabase is the store; the Firestore copy only keeps old copies of the app up to date.
    if(!stored.value)fail(503,'SETTINGS_UNAVAILABLE','Nie udało się zapisać ustawień.');
    console.error('Firestore settings mirror failed:',mirrored.reason?.message||mirrored.reason);
  }
  if(!stored.value&&!legacy)fail(503,'SETTINGS_UNAVAILABLE','Nie udało się zapisać ustawień.');
  return {updated_at:new Date(at).toISOString()};
}

// For the calendar feed, which knows the account only by its Firebase uid.
async function settingsByFirebaseUid(db,firebaseUid){
  const userId=await getUserIdByFirebaseUid(db,firebaseUid);
  return (await readSettings(db,userId,firebaseUid)).settings||{};
}

module.exports={legacyStore,readSettings,saveSettings,settingsByFirebaseUid,validSettings,missingTable,MAX_BYTES};

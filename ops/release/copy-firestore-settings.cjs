#!/usr/bin/env node
"use strict";
// Copies every account's settings (Firestore userSettings) and AI settings with the still encrypted key
// (Firestore scheduleAiCredentials) into Supabase user_settings / ai_credentials. Firestore is only read.
// Safe to run more than once and while the app is in use: it uses the same rules as the API, so a Supabase copy
// that is newer than Firestore is kept, and an account already copied is skipped.
//   node ops/release/copy-firestore-settings.cjs            # counts only, writes nothing
//   node ops/release/copy-firestore-settings.cjs --write    # copies
// Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY.
const path=require('node:path');
const api=path.join(__dirname,'..','..','api','_lib');
const {getFirebaseAdminAuth}=require(path.join(api,'firebaseAdmin'));
const {getSupabaseAdminClient}=require(path.join(api,'supabaseAdmin'));
const {getUserIdByFirebaseUid,resolveUserIdByFirebaseUid}=require(path.join(api,'users'));
const userSettings=require(path.join(api,'userSettings'));
const aiCredentials=require(path.join(api,'aiCredentials'));

async function main(){
  const write=process.argv.includes('--write');
  getFirebaseAdminAuth();
  const {getFirestore}=require('firebase-admin/firestore');
  const firestore=getFirestore(),db=getSupabaseAdminClient();
  const {error}=await db.from('user_settings').select('user_id',{head:true,count:'exact'});
  if(error)throw new Error('Supabase user_settings is not ready (apply 20261230_user_settings first): '+error.message);
  const credentials=process.env.SCHEDULE_ENVIRONMENT==='staging'?'scheduleAiStagingCredentials':'scheduleAiCredentials';
  const summary={settings:{found:0,copied:0,kept:0,failed:0},ai:{found:0,copied:0,kept:0,failed:0}};
  for(const [kind,collection] of [['settings','userSettings'],['ai',credentials]]){
    const refs=await firestore.collection(collection).listDocuments();
    for(const ref of refs){
      const uid=ref.id,count=summary[kind];count.found+=1;
      try{
        const existing=await getUserIdByFirebaseUid(db,uid);
        const table=kind==='settings'?'user_settings':'ai_credentials';
        const before=existing?(await db.from(table).select('updated_at').eq('user_id',existing).maybeSingle()).data:null;
        if(!write){if(before)count.kept+=1;else count.copied+=1;continue;}
        const userId=existing||await resolveUserIdByFirebaseUid(db,uid);
        if(kind==='settings')await userSettings.readSettings(db,userId,uid,{legacy:true});
        else await aiCredentials.read(uid,{db,userId});
        const after=(await db.from(table).select('updated_at').eq('user_id',userId).maybeSingle()).data;
        if(after&&(!before||before.updated_at!==after.updated_at))count.copied+=1;else count.kept+=1;
      }catch(cause){count.failed+=1;console.error(`${kind} ${uid.slice(0,6)}…: ${cause?.message||cause}`);}
    }
  }
  console.log(JSON.stringify({mode:write?'write':'dry-run (counts only; --write copies)',...summary},null,2));
  if(summary.settings.failed||summary.ai.failed)process.exitCode=1;
}
main().catch(error=>{console.error(error?.message||error);process.exit(1);});

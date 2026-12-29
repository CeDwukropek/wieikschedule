"use strict";
// The class as a person sees it: the university plan, a starosta's change for the whole group
// (group_schedule_overrides) and, on top, the person's own private change, which wins. The same rule as the app's
// src/features/my-plan/effectiveSchedule.js: a class the group cancelled is gone unless the person changed it
// privately; a private cancellation stays visible only to calendar mirrors (includeCancelled).
const CHANGE_FIELDS='event_id,action,patch,reason,revision';

async function groupChangesOf(db,faculties){
  const result=[];
  for(let offset=0;;offset+=1000){
    const {data,error}=await db.from('group_schedule_overrides').select(CHANGE_FIELDS).in('faculty',faculties)
      .order('event_id').range(offset,offset+999);
    if(error){const failure=new Error('Prywatny plan jest chwilowo niedostępny.');failure.statusCode=503;failure.code='SCHEDULE_UNAVAILABLE';throw failure;}
    result.push(...(data||[]));
    if(!data||data.length<1000)return result;
  }
}
// null when the class is not shown; otherwise the row with both changes applied and, when the group changed it,
// group_change {action, reason, revision}.
function effectiveRow(row,override,change,{includeCancelled=false}={}){
  if(override?.action==='cancel'&&!includeCancelled)return null;
  if(!override&&change?.action==='cancel')return null;
  return {...row,...(change?.action==='modify'?change.patch||{}:{}),...(override?.patch||{}),
    ...(change?{group_change:{action:change.action,reason:change.reason??null,revision:change.revision}}:{})};
}
module.exports={groupChangesOf,effectiveRow};

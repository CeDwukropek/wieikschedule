"use strict";
// Absences: one's own attendance marks and limits, and limits a starosta suggests for a group.
const schedule=require('./schedule');
const {pages}=require('./scheduleQueries');
const {myRoles}=require('./planItems');
const {fail,keys,text,uuid}=schedule;
const MAX_LIMIT=30,MAX_FACULTIES=9;

function faculties(query){
  const list=[...new Set(String(query?.faculties||'').split(',').map(value=>value.trim()).filter(Boolean))];
  if(list.length>MAX_FACULTIES)fail(422,'INVALID_ARGUMENTS','Zbyt wiele planów naraz.');
  for(const faculty of list)text(faculty,256,true);
  return list;
}
function limitValue(value){
  if(value===null)return null;
  if(!Number.isInteger(value)||value<0||value>MAX_LIMIT)fail(422,'INVALID_LIMIT',`Limit musi wynosić od 0 do ${MAX_LIMIT}.`);
  return value;
}
// A starosta of the plan, of that group, or an admin may suggest a group's limit (as for group entries).
function canSuggest(roles,faculty,group){
  return roles.some(role=>role.role==='admin'||(role.faculty===faculty&&(role.role==='starosta'||(role.role==='group_starosta'&&role.group===group))));
}

async function listAbsences(ctx,query){
  const shown=faculties(query);
  const [marks,limits,groupLimits]=await Promise.all([
    pages(ctx.db.from('attendance').select('event_id,status,faculty,subject,class_type,group,date,start_time')
      .eq('user_id',ctx.userId).order('date').order('event_id')),
    pages(ctx.db.from('absence_limits').select('faculty,subject,max_absences').eq('user_id',ctx.userId).order('faculty').order('subject')),
    shown.length?pages(ctx.db.from('group_absence_limits').select('faculty,group,subject,max_absences')
      .in('faculty',shown).order('faculty').order('group').order('subject')):[],
  ]);
  return {marks,limits,group_limits:groupLimits};
}

// Marks one class occurrence as attended or missed; null removes the mark. The class's subject, kind and time are
// read from the plan, never taken from the caller.
async function markAttendance(ctx,body){
  keys(body,['event_id','status']);uuid(body.event_id);
  if(body.status!==null&&!['absent','present'].includes(body.status))fail(422,'INVALID_STATUS','Nieznany stan obecności.');
  if(body.status===null){
    const {error}=await ctx.db.from('attendance').delete().eq('user_id',ctx.userId).eq('event_id',body.event_id);
    schedule.databaseError(error);
    return {mark:null};
  }
  const {data:event,error:readError}=await ctx.db.from('events').select('id,faculty,subject,type,group,date,start_time')
    .eq('id',body.event_id).maybeSingle();
  schedule.databaseError(readError);
  if(!event)fail(404,'NOT_FOUND','Nie znaleziono tych zajęć w planie.');
  const mark={user_id:ctx.userId,event_id:event.id,status:body.status,faculty:event.faculty,subject:String(event.subject||'').trim()||'Przedmiot',
    class_type:event.type||null,group:event.group||null,date:event.date,start_time:event.start_time||null,updated_at:new Date().toISOString()};
  const {error}=await ctx.db.from('attendance').upsert(mark);
  schedule.databaseError(error);
  const {user_id:_user,updated_at:_updated,...shown}=mark;
  return {mark:shown};
}

// One's own limit of a subject (max: null removes it), or with a group, the limit suggested to that group.
async function saveLimit(ctx,body){
  keys(body,['faculty','subject','group','max']);
  text(body.faculty,256,true);text(body.subject,512,true);
  const max=limitValue(body.max);
  if(body.group!==undefined){
    text(body.group,128,true);
    if(!canSuggest(await myRoles(ctx),body.faculty,body.group))fail(403,'FORBIDDEN','Tylko starosta może proponować limit grupie.');
    const {data:known,error:knownError}=await ctx.db.from('events').select('id').eq('faculty',body.faculty).eq('subject',body.subject).limit(1);
    schedule.databaseError(knownError);
    if(!known?.length)fail(422,'UNKNOWN_SUBJECT','Ten przedmiot nie występuje w planie.');
    const where=ctx.db.from('group_absence_limits');
    const {error}=max===null
      ?await where.delete().eq('faculty',body.faculty).eq('group',body.group).eq('subject',body.subject)
      :await where.upsert({faculty:body.faculty,group:body.group,subject:body.subject,max_absences:max,set_by:ctx.userId,updated_at:new Date().toISOString()});
    schedule.databaseError(error);
    return {limit:max===null?null:{faculty:body.faculty,group:body.group,subject:body.subject,max_absences:max}};
  }
  const where=ctx.db.from('absence_limits');
  const {error}=max===null
    ?await where.delete().eq('user_id',ctx.userId).eq('faculty',body.faculty).eq('subject',body.subject)
    :await where.upsert({user_id:ctx.userId,faculty:body.faculty,subject:body.subject,max_absences:max,updated_at:new Date().toISOString()});
  schedule.databaseError(error);
  return {limit:max===null?null:{faculty:body.faculty,subject:body.subject,max_absences:max}};
}

module.exports={listAbsences,markAttendance,saveLimit,canSuggest,MAX_LIMIT};

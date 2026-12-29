"use strict";
// The schedule agent's tools for changing classes for the whole group (DB 20261031_group_schedule_changes), offered to
// those who hold a plan role. An admin reaches every plan and group, a starosta their plan, a group starosta their
// group: the same rule as plan_can_write, which apply_group_schedule_changes checks again when the change is saved.
// The agent never writes: prepare_group_changes returns a preview with the revisions it saw; the person confirms it
// in the app, which saves it through the regular group-apply endpoint.
const crypto=require('node:crypto');
const schedule=require('./schedule');
const {sign,verify}=require('./toolSecret');
const {pages,clock}=require('./scheduleQueries');
const {normalize,eventKind,resolveSubject,belongsToUser,KINDS}=require('./scheduleSearch');
const {myRoles}=require('./planItems');
const {fail,keys,text}=schedule;

const FIELDS='id,faculty,date,start_time,duration_min,subject,instructor,room,group,type,status';
const CHANGE_FIELDS='event_id,action,patch,reason,revision';
const SHOWN=['date','start_time','duration_min','room','instructor'];
const MAX_CHANGES=40,MAX_DAYS=31,PREVIEW_HOURS=2;
const pick=row=>row?Object.fromEntries(SHOWN.map(key=>[key,row[key]??null])):null;
const groupOf=row=>String(row?.group||'').trim()||null;
const isDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const plusDays=(date,days)=>{const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);};

const isAdmin=roles=>roles.some(role=>role.role==='admin');
const canWrite=(roles,faculty,group)=>roles.some(role=>role.role==='admin'||(role.role==='starosta'&&role.faculty===faculty)
  ||(role.role==='group_starosta'&&role.faculty===faculty&&role.group===(String(group||'').trim()||null)));
const canReach=(roles,faculty)=>roles.some(role=>role.role==='admin'||role.faculty===faculty);

// Which group tools a person may be offered: any plan role.
async function groupAgentRoles(ctx){return myRoles(ctx);}

async function changesOf(ctx,ids){
  const result=new Map();
  for(let index=0;index<ids.length;index+=200){
    const rows=await pages(ctx.db.from('group_schedule_overrides').select(CHANGE_FIELDS).in('event_id',ids.slice(index,index+200)).order('event_id'));
    rows.forEach(row=>result.set(row.event_id,row));
  }
  return result;
}

// Classes of any plan and group the person may change, as the group has them now (university plan and the group's
// change). Unlike the personal tools it does not stop at the groups chosen in the app.
async function findPlanClasses(ctx,selection,args,now=new Date()){
  keys(args,['faculty','query','kind','group','date_from','date_to','limit','offset']);
  const roles=await myRoles(ctx);
  if(!roles.length)fail(403,'FORBIDDEN','Zajęcia dla grup zmieniają tylko admin i starostowie.');
  const faculty=String(text(args.faculty,256)||selection?.faculty||'').trim();
  if(!faculty)fail(422,'INVALID_FACULTY','Podaj plan (kierunek).');
  if(!canReach(roles,faculty))fail(403,'FORBIDDEN','Nie możesz zmieniać zajęć w tym planie.');
  text(args.query,256);text(args.group,64);
  if(args.kind!=null&&!KINDS.includes(args.kind))fail(422,'INVALID_KIND','Wybierz poprawny rodzaj zajęć.');
  const from=args.date_from??clock(now).date;
  if(!isDate(from)||(args.date_to!=null&&!isDate(args.date_to)))fail(422,'INVALID_DATE','Podaj daty w formacie RRRR-MM-DD.');
  const to=args.date_to??plusDays(from,13);
  const span=(Date.parse(to)-Date.parse(from))/86400000;
  if(span<0||span>=MAX_DAYS)fail(422,'INVALID_RANGE',`Jedno zapytanie obejmuje do ${MAX_DAYS} dni.`);
  const limit=args.limit??50,offset=args.offset??0;
  if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0)fail(422,'INVALID_PAGE','Nieprawidłowa strona wyników.');
  let rows=await pages(ctx.db.from('events').select(FIELDS).eq('faculty',faculty)
    .or('status.is.null,status.eq.aktywne,status.eq.wolne').gte('date',from).lte('date',to).order('id'));
  let subject=null;
  if(args.query?.trim()){
    const resolved=resolveSubject(rows,args.query,args.kind);
    if(resolved.status!=='resolved')return resolved;
    subject=resolved.subject;
    rows=rows.filter(row=>normalize(row.subject)===normalize(subject));
  }
  if(args.kind)rows=rows.filter(row=>eventKind(row.type)===args.kind);
  if(args.group?.trim())rows=rows.filter(row=>belongsToUser(row,{group:args.group.trim()}));
  rows=rows.filter(row=>canWrite(roles,row.faculty,row.group))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.start_time.localeCompare(b.start_time)||a.id.localeCompare(b.id));
  const page=rows.slice(offset,offset+limit),changes=await changesOf(ctx,page.map(row=>row.id));
  return {status:'ok',faculty,date_from:from,date_to:to,...(subject?{subject}:{}),total:rows.length,
    next_offset:rows.length>offset+limit?offset+limit:null,
    classes:page.map(row=>{const change=changes.get(row.id)||null;
      return {...row,group_change:change&&{action:change.action,patch:change.patch||{},reason:change.reason??null,revision:change.revision}};})};
}

// A preview of changes for everyone who has the classes: cancel (with an optional note), modify or restore.
async function prepareGroupChanges(ctx,args,{allowed=['cancel','modify','restore']}={},now=new Date()){
  keys(args,['changes']);
  if(!Array.isArray(args.changes)||!args.changes.length||args.changes.length>MAX_CHANGES)
    fail(422,'INVALID_CHANGES',`Przygotuj od 1 do ${MAX_CHANGES} zmian naraz.`);
  const requested=args.changes.map(change=>{
    keys(change,['event_id','action','patch','reason']);schedule.uuid(change.event_id);
    if(!['cancel','modify','restore'].includes(change.action))fail(422,'INVALID_ACTION','Wybierz: odwołanie, zmianę albo przywrócenie.');
    if(!allowed.includes(change.action))fail(403,'INTENT_REQUIRED','Ta operacja nie pasuje do wybranego trybu rozmowy.');
    return change;
  });
  const ids=requested.map(change=>change.event_id);
  if(new Set(ids).size!==ids.length)fail(422,'INVALID_CHANGES','Te same zajęcia pojawiają się dwa razy.');
  const roles=await myRoles(ctx);
  if(!roles.length)fail(403,'FORBIDDEN','Zajęcia dla grup zmieniają tylko admin i starostowie.');
  const sources=new Map((await pages(ctx.db.from('events').select(FIELDS).in('id',ids).order('id'))).map(row=>[row.id,row]));
  const current=await changesOf(ctx,ids);
  const label=row=>`${row.subject} ${row.date} ${String(row.start_time).slice(0,5)}${groupOf(row)?` (${groupOf(row)})`:''}`;
  const items=[],changes=[];
  for(const request of requested){
    const row=sources.get(request.event_id);
    if(!row)fail(404,'NOT_FOUND','Nie znaleziono tych zajęć w planie.');
    if(!canWrite(roles,row.faculty,row.group))fail(403,'FORBIDDEN',`Nie możesz zmieniać zajęć: ${label(row)}.`);
    const previous=current.get(row.id)||null;
    const before=previous?.action==='cancel'?null:pick({...row,...(previous?.patch||{})});
    let change;
    if(request.action==='restore'){
      if(!previous)fail(404,'NOT_FOUND',`Tych zajęć nikt nie zmienił dla grupy: ${label(row)}.`);
      if(request.patch&&Object.keys(request.patch).length)fail(422,'INVALID_DELETE','Przywrócenie nie przyjmuje zmian pól.');
      change={event_id:row.id,operation:'delete',revision:previous.revision};
    }else{
      if(!['aktywne','wolne'].includes(row.status??'aktywne'))fail(422,'CLASS_INACTIVE','Te zajęcia są odwołane przez uczelnię.');
      const valid=schedule.validateChange({event_id:row.id,operation:'upsert',action:request.action,
        patch:request.action==='cancel'?{}:request.patch||{},reason:request.reason??null});
      change={event_id:row.id,operation:'upsert',action:valid.action,patch:valid.patch,reason:valid.reason?.trim()||null,revision:previous?.revision??null};
    }
    changes.push(change);
    items.push({event_id:row.id,faculty:row.faculty,subject:row.subject,type:row.type??null,group:groupOf(row),action:request.action,
      original:pick(row),before,after:request.action==='cancel'?null:request.action==='restore'?pick(row):pick({...row,...change.patch}),
      reason:change.reason??null});
  }
  const count=changes.length;
  const proposal={type:'group_changes',id:crypto.randomUUID(),admin:isAdmin(roles),
    expires_at:new Date(now.getTime()+PREVIEW_HOURS*3600000).toISOString(),changes,items};
  return {status:'prepared',
    message:`Przygotowałem podgląd ${count===1?'zmiany':'zmian'} dla grupy (${count}). Zatwierdź w aplikacji — nic nie zostało zapisane.`,
    proposal:{...proposal,signature:sign(signedPreview(ctx.userId,proposal))}};
}
// The signature covers what is saved (changes) and what the card shows (items), for this person only, so a preview
// passed back through the agent's server cannot show one change and save another.
const signedPreview=(userId,proposal)=>JSON.stringify(['group-changes-preview-v1',userId,proposal.id,proposal.expires_at,
  proposal.changes,proposal.items]);
// The changes of a preview exactly as the tool prepared them; group-apply then saves them like changes by hand.
function verifiedPreviewChanges(ctx,body,now=new Date()){
  keys(body,['proposal']);
  const proposal=body.proposal;
  if(!proposal||proposal.type!=='group_changes'||!Array.isArray(proposal.changes)||!Array.isArray(proposal.items)
    ||!verify(signedPreview(ctx.userId,proposal),proposal.signature))
    fail(422,'INVALID_PREVIEW','Ten podgląd nie pochodzi z narzędzi planu albo należy do innego konta.');
  if(!(Date.parse(proposal.expires_at)>now.getTime()))fail(409,'PREVIEW_EXPIRED','Podgląd wygasł. Poproś agenta o nowy.');
  return proposal.changes;
}
module.exports={findPlanClasses,prepareGroupChanges,verifiedPreviewChanges,groupAgentRoles,canWrite};

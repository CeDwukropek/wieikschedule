"use strict";
// The schedule agent's tools for absences (DB 20261229_absences): reading one's absences against the limits, and a
// PREVIEW of marks ("Byłem" / "Nie byłem") and limits that the person confirms in the app. The agent never writes:
// prepare_changes returns a signed preview; absences-confirm-agent saves exactly that, through the same functions
// as the buttons in the app (markAttendance, saveLimit).
const crypto=require('node:crypto');
const schedule=require('./schedule');
const {sign,verify}=require('./toolSecret');
const {loadPlan}=require('./scheduleQueries');
const {normalize,resolveSubject,belongsToPlan,KINDS}=require('./scheduleSearch');
const absences=require('./absences');
const {myRoles}=require('./planItems');
const {fail,keys,text}=schedule;

const MAX_MARKS=20,MAX_LIMITS=10,PREVIEW_HOURS=2;
const STATUS_LABELS={absent:'Nie byłem',present:'Byłem',clear:'Bez oznaczenia'};
const same=(a,b)=>String(a||'').trim()===String(b||'').trim();
const hhmm=value=>String(value||'').slice(0,5);
const day=date=>new Date(date+'T12:00:00Z').toLocaleDateString('pl-PL',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const faculties=selection=>[...new Set([selection.faculty,...(selection.external||[]).map(item=>item.faculty)])];
const absencesWord=count=>count===1?'nieobecność':'nieobecności';

// Per subject: one's absences, one's own limit and the limit a starosta suggested to one of one's groups. The same
// rule as the app's src/features/absences/absencesLogic.js summarize().
function summarize({marks,limits,groupLimits,classes}){
  const rows=new Map();
  const row=(faculty,subject)=>{
    const key=faculty+'\u0000'+String(subject).trim();
    if(!rows.has(key))rows.set(key,{faculty,subject:String(subject).trim(),groups:new Set(),absent:[],present:0,limit:null,suggested:null});
    return rows.get(key);
  };
  for(const entry of classes)if(entry.group)row(entry.faculty,entry.subject).groups.add(String(entry.group).trim());
  for(const mark of marks){
    const target=row(mark.faculty,mark.subject);
    if(mark.group)target.groups.add(mark.group);
    if(mark.status==='absent')target.absent.push(mark);else target.present+=1;
  }
  for(const limit of limits)row(limit.faculty,limit.subject).limit=limit.max_absences;
  for(const limit of groupLimits){
    const target=rows.get(limit.faculty+'\u0000'+String(limit.subject).trim());
    if(target&&target.groups.has(limit.group)&&target.suggested===null)target.suggested={max:limit.max_absences,group:limit.group};
  }
  return [...rows.values()].map(entry=>{
    const count=entry.absent.length,limit=entry.limit;
    const level=limit===null?'none':count>limit?'over':count===limit?'at':count===limit-1?'near':'ok';
    return {faculty:entry.faculty,subject:entry.subject,absent_count:count,present_count:entry.present,limit,
      suggested_limit:entry.suggested,remaining:limit===null?null:Math.max(0,limit-count),level,
      absences:entry.absent.sort((a,b)=>a.date.localeCompare(b.date)).map(mark=>({event_id:mark.event_id,date:mark.date,
        start_time:mark.start_time,class_type:mark.class_type,group:mark.group}))};
  });
}
function line(entry){
  const limit=entry.limit===null?'bez limitu'+(entry.suggested_limit?` (starosta proponuje ${entry.suggested_limit.max})`:'')
    :`limit ${entry.limit}, zostało ${entry.remaining}`;
  const warning=entry.level==='over'?' — PRZEKROCZONY LIMIT':entry.level==='at'?' — limit wykorzystany':entry.level==='near'?' — została jedna':'';
  const dates=entry.absences.length?`: ${entry.absences.map(mark=>day(mark.date)).join(', ')}`:'';
  return `- **${entry.subject}** — ${entry.absent_count} ${absencesWord(entry.absent_count)}, ${limit}${warning}${dates}`;
}

async function readState(ctx,selection,load){
  const [data,state]=await Promise.all([load(ctx,selection),absences.listAbsences(ctx,{faculties:faculties(selection).join(',')})]);
  const own=data.events.filter(row=>belongsToPlan(row,selection));
  return {data,own,state};
}

// absences.get_summary: one subject (query) or every subject with absences or a limit.
async function absenceSummary(ctx,selection,args,{load=loadPlan}={}){
  keys(args,['query','kind']);
  text(args.query,256);
  if(args.kind!=null&&!KINDS.includes(args.kind))fail(422,'INVALID_KIND','Wybierz poprawny rodzaj zajęć.');
  const {data,own,state}=await readState(ctx,selection,load);
  let subject=null;
  if(args.query?.trim()){
    const resolved=resolveSubject(data.source.filter(row=>faculties(selection).includes(row.faculty)),args.query,args.kind);
    if(resolved.status!=='resolved')return resolved;
    subject=resolved.subject;
  }
  const all=summarize({marks:state.marks,limits:state.limits,groupLimits:state.group_limits,
    classes:own.filter(row=>!subject||normalize(row.subject)===normalize(subject))});
  const subjects=all.filter(entry=>subject?normalize(entry.subject)===normalize(subject):entry.absent_count>0||entry.limit!==null);
  if(subject&&!subjects.length)subjects.push({faculty:selection.faculty,subject,absent_count:0,present_count:0,limit:null,
    suggested_limit:null,remaining:null,level:'none',absences:[]});
  subjects.sort((a,b)=>['over','at','near','ok','none'].indexOf(a.level)-['over','at','near','ok','none'].indexOf(b.level)
    ||b.absent_count-a.absent_count||a.subject.localeCompare(b.subject,'pl'));
  return {status:subjects.length?'found':'no_absences',subjects,
    message:subjects.length?'Twoje nieobecności\n\n'+subjects.map(line).join('\n')
      :'Nie masz zapisanych nieobecności ani limitów. Oznacz zajęcia jako „Nie byłem” w aplikacji albo poproś mnie o to.'};
}

function readArgs(args){
  keys(args,['marks','limits']);
  const marks=args.marks??[],limits=args.limits??[];
  if(!Array.isArray(marks)||!Array.isArray(limits)||marks.length>MAX_MARKS||limits.length>MAX_LIMITS||!marks.length&&!limits.length)
    fail(422,'INVALID_CHANGES',`Podaj od 1 do ${MAX_MARKS} oznaczeń lub do ${MAX_LIMITS} limitów.`);
  for(const mark of marks){
    keys(mark,['event_id','status']);schedule.uuid(mark.event_id);
    if(!['absent','present','clear'].includes(mark.status))fail(422,'INVALID_STATUS','Oznaczenie: absent, present albo clear.');
  }
  if(new Set(marks.map(mark=>mark.event_id)).size!==marks.length)fail(422,'INVALID_CHANGES','Te same zajęcia pojawiają się dwa razy.');
  for(const limit of limits){
    keys(limit,['subject','kind','max','use_suggested','for_group']);
    text(limit.subject,256,true);text(limit.for_group,128);
    if(limit.kind!=null&&!KINDS.includes(limit.kind))fail(422,'INVALID_KIND','Wybierz poprawny rodzaj zajęć.');
    if(limit.use_suggested!=null&&typeof limit.use_suggested!=='boolean')fail(422,'INVALID_LIMIT','Nieprawidłowy limit.');
    if(limit.use_suggested&&(limit.max!==undefined||limit.for_group))fail(422,'INVALID_LIMIT','Podaj albo limit, albo użyj propozycji starosty.');
    if(!limit.use_suggested&&limit.max!==null&&(!Number.isInteger(limit.max)||limit.max<0||limit.max>absences.MAX_LIMIT))
      fail(422,'INVALID_LIMIT',`Limit musi wynosić od 0 do ${absences.MAX_LIMIT} (null usuwa limit).`);
  }
  return {marks,limits};
}

// absences.prepare_changes: a preview of marks of one's own classes and of limits (one's own, the starosta's
// suggestion taken over, or a starosta suggesting a limit to a group).
async function prepareAbsenceChanges(ctx,selection,rawArgs,{load=loadPlan,now=new Date()}={}){
  const args=readArgs(rawArgs);
  const {data,own,state}=await readState(ctx,selection,load);
  const byId=new Map(own.map(row=>[row.id,row]));
  const markOf=new Map(state.marks.map(mark=>[mark.event_id,mark]));
  const marks=args.marks.map(request=>{
    const row=byId.get(request.event_id);
    if(!row)fail(404,'NOT_IN_PLAN','Tych zajęć nie ma w Twoim planie. Znajdź je najpierw narzędziem planu.');
    if(row.status==='wolne')fail(422,'DAY_OFF','Dnia wolnego nie można oznaczyć.');
    const previous=markOf.get(row.id)?.status||null;
    const status=request.status==='clear'?null:request.status;
    return {event_id:row.id,status,previous,faculty:row.faculty,subject:String(row.subject||'').trim(),type:row.type??null,
      group:String(row.group||'').trim()||null,date:row.date,start_time:row.start_time,
      label:`${day(row.date)}, ${hhmm(row.start_time)} · ${row.type||'zajęcia'}`,unchanged:previous===status};
  });
  const roles=args.limits.some(limit=>limit.for_group)?await myRoles(ctx):[];
  const summary=summarize({marks:state.marks,limits:state.limits,groupLimits:state.group_limits,classes:own});
  const limits=args.limits.map(request=>{
    const resolved=resolveSubject(data.source.filter(row=>faculties(selection).includes(row.faculty)),request.subject,request.kind);
    if(resolved.status!=='resolved')fail(422,'SUBJECT_UNRESOLVED',resolved.message||'Nie rozpoznałem przedmiotu. Doprecyzuj nazwę.');
    const sample=data.source.find(row=>normalize(row.subject)===normalize(resolved.subject)&&faculties(selection).includes(row.faculty));
    const faculty=sample.faculty,subject=String(sample.subject).trim();
    const entry=summary.find(item=>item.faculty===faculty&&same(item.subject,subject));
    if(request.for_group){
      const group=request.for_group.trim();
      if(!absences.canSuggest(roles,faculty,group))fail(403,'FORBIDDEN','Limit dla grupy może zaproponować tylko starosta.');
      const previous=state.group_limits.find(item=>item.faculty===faculty&&item.group===group&&same(item.subject,subject));
      return {faculty,subject,group,max:request.max,previous:previous?.max_absences??null,
        unchanged:(previous?.max_absences??null)===request.max};
    }
    let max=request.max;
    if(request.use_suggested){
      if(!entry?.suggested_limit)fail(422,'NO_SUGGESTION',`Starosta nie zaproponował limitu dla przedmiotu ${subject}.`);
      max=entry.suggested_limit.max;
    }
    const previous=entry?.limit??null;
    return {faculty,subject,group:null,max,previous,absent_count:entry?.absent_count??0,
      from_suggestion:Boolean(request.use_suggested),unchanged:previous===max};
  });
  for(const limit of limits)if(limits.filter(other=>other.faculty===limit.faculty&&same(other.subject,limit.subject)&&other.group===limit.group).length>1)
    fail(422,'INVALID_CHANGES','Ten sam limit pojawia się dwa razy.');
  if([...marks,...limits].every(item=>item.unchanged))
    return {status:'unchanged',message:'Wszystko jest już zapisane tak, jak prosisz. Nie ma czego zatwierdzać.'};
  const proposal={type:'absences',id:crypto.randomUUID(),expires_at:new Date(now.getTime()+PREVIEW_HOURS*3600000).toISOString(),
    marks:marks.filter(item=>!item.unchanged),limits:limits.filter(item=>!item.unchanged)};
  const parts=[proposal.marks.length&&`${proposal.marks.length} ${proposal.marks.length===1?'oznaczenie':'oznaczeń'}`,
    proposal.limits.length&&`${proposal.limits.length} ${proposal.limits.length===1?'limit':'limitów'}`].filter(Boolean).join(' i ');
  return {status:'prepared',
    message:`Przygotowałem podgląd: ${parts}. Zatwierdź go w aplikacji — nic nie zostało zapisane.`
      +(proposal.marks.some(item=>item.status==='absent')?' Jeśli chcesz odrobić te zajęcia, mogę poszukać terminów u innych grup.':''),
    proposal:{...proposal,signature:sign(signed(ctx.userId,proposal))}};
}
const signed=(userId,proposal)=>JSON.stringify(['absences-preview-v1',userId,proposal.id,proposal.expires_at,
  proposal.marks.map(item=>[item.event_id,item.status,item.subject,item.date,item.start_time,item.label]),
  proposal.limits.map(item=>[item.faculty,item.subject,item.group,item.max])]);

// Saves a preview exactly as prepared, through the same functions as the buttons in the app.
async function confirmAbsenceChanges(ctx,body,now=new Date()){
  keys(body,['proposal']);
  const proposal=body.proposal;
  if(!proposal||proposal.type!=='absences'||!Array.isArray(proposal.marks)||!Array.isArray(proposal.limits)
    ||!verify(signed(ctx.userId,proposal),proposal.signature))
    fail(422,'INVALID_PREVIEW','Ten podgląd nie pochodzi z narzędzi planu albo należy do innego konta.');
  if(!(Date.parse(proposal.expires_at)>now.getTime()))fail(409,'PREVIEW_EXPIRED','Podgląd wygasł. Poproś agenta o nowy.');
  const marks=[],limits=[];
  for(const item of proposal.marks)marks.push((await absences.markAttendance(ctx,{event_id:item.event_id,status:item.status})).mark);
  for(const item of proposal.limits)limits.push((await absences.saveLimit(ctx,{faculty:item.faculty,subject:item.subject,
    ...(item.group?{group:item.group}:{}),max:item.max})).limit);
  return {marks,limits};
}
module.exports={absenceSummary,prepareAbsenceChanges,confirmAbsenceChanges,summarize};

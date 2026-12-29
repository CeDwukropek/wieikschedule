process.env.SCHEDULE_TOOL_SECRET='test-secret-test-secret-test-secret-123';
const test=require('node:test'),assert=require('node:assert/strict');
const agent=require('../../_lib/absenceAgent');
const {queryPlan}=require('../../_lib/scheduleQueries');
const {availableTools,dispatch}=require('../../_lib/scheduleTools');

const USER='00000000-0000-4000-8000-000000000001';
const id=n=>`00000000-0000-4000-8000-0000000000${String(n).padStart(2,'0')}`;
const SUBJECT='Metrologia';
const row=(n,date,group,type='Laboratorium',extra={})=>({id:id(n),date,group,type,subject:SUBJECT,start_time:'09:15:00',duration_min:90,
  faculty:'EiAs3',status:'aktywne',room:'12',instructor:'Test',...extra});
const rows=[row(1,'2026-12-01','Lk1'),row(2,'2026-12-08','Lk1'),row(3,'2026-12-10','Lk2'),row(4,'2026-12-09','W','Wykład'),
  row(5,'2026-12-10','Lk3',undefined,{start_time:'11:00:00'}),row(6,'2026-12-10','C1','Ćwiczenia',{subject:'Fizyka',start_time:'09:00:00'}),
  row(7,'2026-12-11','W','Wykład',{subject:'Fizyka',start_time:'09:00:00'}),row(8,'2026-12-11','Lk4',undefined,{start_time:'09:15:00'})];
const selection={faculty:'EiAs3',groups:{Lk:'Lk1',C:'C1'}};
const plan={source:rows,events:rows,bounds:{date_from:'2026-12-01',date_to:'2026-12-31'}};
const load=async()=>plan;

// Answers the absences tables; records writes.
function fakeDb(tables){
  const writes=[];
  const from=table=>{
    const call={table,filters:{}};
    const rowsOf=()=>(tables[table]||[]).filter(item=>Object.entries(call.filters).every(([key,value])=>Array.isArray(value)?value.includes(item[key]):item[key]===value));
    const builder={select(){return builder;},eq(key,value){call.filters[key]=value;return builder;},in(key,value){call.filters[key]=value;return builder;},
      order(){return builder;},limit(){return builder;},range(){return Promise.resolve({data:rowsOf(),error:null});},
      maybeSingle(){return Promise.resolve({data:rowsOf()[0]||null,error:null});},
      delete(){call.op='delete';writes.push(call);return builder;},
      upsert(value){writes.push({table,op:'upsert',row:value});return Promise.resolve({error:null});},
      then(resolve){return Promise.resolve({data:rowsOf(),error:null}).then(resolve);}};
    return builder;
  };
  return {db:{from},writes};
}
const mark=(n,date,status='absent')=>({event_id:id(n),status,faculty:'EiAs3',subject:SUBJECT,class_type:'Laboratorium',group:'Lk1',date,start_time:'09:15:00'});

test('summary per subject: absences, own limit, the starosta\'s suggestion for one\'s group and what is left',async()=>{
  const {db}=fakeDb({attendance:[mark(1,'2026-12-01'),mark(2,'2026-12-08','present')].map(item=>({...item,user_id:USER})),
    absence_limits:[{user_id:USER,faculty:'EiAs3',subject:SUBJECT,max_absences:2}],
    group_absence_limits:[{faculty:'EiAs3',group:'Lk1',subject:SUBJECT,max_absences:3},{faculty:'EiAs3',group:'Lk2',subject:SUBJECT,max_absences:1}]});
  const ctx={db,userId:USER};
  const one=await agent.absenceSummary(ctx,selection,{query:'metrologii'},{load});
  assert.equal(one.status,'found');
  const [entry]=one.subjects;
  assert.equal(entry.subject,SUBJECT);assert.equal(entry.absent_count,1);assert.equal(entry.present_count,1);
  assert.equal(entry.limit,2);assert.equal(entry.remaining,1);assert.equal(entry.level,'near');
  // Only the suggestion for one's own group counts.
  assert.deepEqual(entry.suggested_limit,{max:3,group:'Lk1'});
  assert.match(one.message,/Metrologia.*1 nieobecność.*limit 2, zostało 1/);
  const all=await agent.absenceSummary(ctx,selection,{},{load});
  assert.deepEqual(all.subjects.map(item=>item.subject),[SUBJECT]);
  const none=await agent.absenceSummary({db:fakeDb({}).db,userId:USER},selection,{},{load});
  assert.equal(none.status,'no_absences');
});

test('a preview marks only one\'s own classes, takes over the suggestion and is saved exactly as signed',async()=>{
  const tables={events:rows,attendance:[],absence_limits:[],
    group_absence_limits:[{faculty:'EiAs3',group:'Lk1',subject:SUBJECT,max_absences:3}]};
  const {db,writes}=fakeDb(tables);
  const ctx={db,userId:USER};
  const now=new Date('2026-12-29T10:00:00Z');
  const prepared=await agent.prepareAbsenceChanges(ctx,selection,{marks:[{event_id:id(2),status:'absent'}],
    limits:[{subject:'metrologia',use_suggested:true}]},{load,now});
  assert.equal(prepared.status,'prepared');
  const {proposal}=prepared;
  assert.equal(proposal.type,'absences');
  assert.deepEqual(proposal.marks.map(item=>[item.event_id,item.status,item.previous]),[[id(2),'absent',null]]);
  assert.deepEqual(proposal.limits.map(item=>[item.subject,item.max,item.group,item.from_suggestion]),[[SUBJECT,3,null,true]]);
  assert.equal(writes.length,0,'preparing never writes');
  // Another group's class is not in one's plan.
  await assert.rejects(agent.prepareAbsenceChanges(ctx,selection,{marks:[{event_id:id(3),status:'absent'}]},{load,now}),{code:'NOT_IN_PLAN'});
  // A limit for a group needs a starosta.
  tables.user_plan_roles=[];
  await assert.rejects(agent.prepareAbsenceChanges(ctx,selection,{limits:[{subject:SUBJECT,max:2,for_group:'Lk1'}]},{load,now}),{code:'FORBIDDEN'});
  // A changed preview is refused; the signed one is saved through the same functions as the app's buttons.
  await assert.rejects(agent.confirmAbsenceChanges(ctx,{proposal:{...proposal,limits:[{...proposal.limits[0],max:30}]}},now),{code:'INVALID_PREVIEW'});
  await assert.rejects(agent.confirmAbsenceChanges(ctx,{proposal},new Date('2026-12-29T13:00:00Z')),{code:'PREVIEW_EXPIRED'});
  const saved=await agent.confirmAbsenceChanges(ctx,{proposal},now);
  assert.equal(saved.marks[0].status,'absent');assert.equal(saved.marks[0].subject,SUBJECT);
  assert.deepEqual(saved.limits[0],{faculty:'EiAs3',subject:SUBJECT,max_absences:3});
  assert.deepEqual(writes.map(item=>[item.table,item.op]),[['attendance','upsert'],['absence_limits','upsert']]);
});

test('nothing to confirm when everything is already as asked; no suggestion is reported, not guessed',async()=>{
  const {db}=fakeDb({attendance:[{...mark(2,'2026-12-08'),user_id:USER}],absence_limits:[],group_absence_limits:[]});
  const ctx={db,userId:USER};
  const same=await agent.prepareAbsenceChanges(ctx,selection,{marks:[{event_id:id(2),status:'absent'}]},{load});
  assert.equal(same.status,'unchanged');assert.equal(same.proposal,undefined);
  await assert.rejects(agent.prepareAbsenceChanges(ctx,selection,{limits:[{subject:SUBJECT,use_suggested:true}]},{load}),{code:'NO_SUGGESTION'});
  await assert.rejects(agent.prepareAbsenceChanges(ctx,selection,{limits:[{subject:SUBJECT,max:31}]},{load}),{code:'INVALID_LIMIT'});
  await assert.rejects(agent.prepareAbsenceChanges(ctx,selection,{}, {load}),{code:'INVALID_CHANGES'});
});

test('makeup after a missed class: same subject and kind at other groups in the 14 days after it, lecture clashes marked',async()=>{
  const now=new Date('2026-12-07T07:00:00Z');
  const result=await queryPlan({},selection,'schedule.find_makeup_options',{missed_event_id:id(2)},now,load);
  assert.equal(result.status,'found');assert.equal(result.subject,SUBJECT);assert.equal(result.kind,'laboratory');
  assert.equal(result.missed_event_id,id(2));
  assert.equal(result.date_from,'2026-12-08');assert.equal(result.date_to,'2026-12-22');
  const byId=Object.fromEntries(result.slots.map(slot=>[slot.event_id,slot.conflict_status]));
  // Lk2 at 09:15 clashes with one's Fizyka exercises; Lk3 at 11:00 is free; Lk4 clashes only with a lecture.
  assert.deepEqual(byId,{[id(3)]:'conflict',[id(5)]:'free',[id(8)]:'lecture'});
  assert.equal((await queryPlan({},selection,'schedule.find_makeup_options',{missed_event_id:id(3)},now,load)).status,'missed_class_not_found');
  // Without the missed class the subject is still required.
  await assert.rejects(queryPlan({},selection,'schedule.find_makeup_options',{},now,load),error=>error.statusCode===422);
});

test('absence tools: reading in any reading intent, a preview only in auto, both need the signed selection',async()=>{
  const names=claims=>availableTools(claims).map(tool=>tool.name);
  assert.ok(names({intent:'auto',selection}).includes('absences.prepare_changes'));
  assert.ok(names({intent:'auto',selection}).includes('absences.get_summary'));
  assert.ok(names({intent:'query',selection}).includes('absences.get_summary'));
  assert.ok(!names({intent:'query',selection}).includes('absences.prepare_changes'));
  assert.ok(!names({intent:'auto'}).some(name=>name.startsWith('absences.')));
  await assert.rejects(dispatch({intent:'query',selection,sub:USER},'absences.prepare_changes',{marks:[]}),{code:'INTENT_REQUIRED'});
  await assert.rejects(dispatch({intent:'auto',sub:USER},'absences.get_summary',{}),{code:'SELECTION_REQUIRED'});
});

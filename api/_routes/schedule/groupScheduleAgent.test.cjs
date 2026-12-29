const test=require('node:test'),assert=require('node:assert/strict');
process.env.SCHEDULE_TOOL_SECRET='synthetic-test-master-secret-'.repeat(3);
const {findPlanClasses,prepareGroupChanges,verifiedPreviewChanges,canWrite}=require('../../_lib/groupScheduleAgent');
const {issueContext,readContext,dispatch,availableTools}=require('../../_lib/scheduleTools');
const {applyGroupChanges}=require('../../_lib/groupSchedule');
function chainDb(tables){
  return {from(table){
    const query={table,ops:[]};
    const chain=new Proxy({},{get(_,key){
      if(key==='then'){const first=query.ops.find(op=>op[0]==='range')?.[1]===0;
        const result={data:first?tables[table](query):[],error:null};return (resolve,reject)=>Promise.resolve(result).then(resolve,reject);}
      return (...args)=>{query.ops.push([key,...args]);return chain;};
    }});
    return chain;
  }};
}
const A='00000000-0000-0000-0000-0000000000aa',B='00000000-0000-0000-0000-0000000000bb',C='00000000-0000-0000-0000-0000000000cc';
const events=[
  {id:A,faculty:'EiAs3',date:'2026-12-16',start_time:'08:00:00',duration_min:90,subject:'Analiza obwodów',instructor:'X',room:'A1',group:'L1',type:'laboratorium',status:'aktywne'},
  {id:B,faculty:'EiAs3',date:'2026-12-17',start_time:'10:00:00',duration_min:90,subject:'Analiza obwodów',instructor:'X',room:'A1',group:'L7',type:'laboratorium',status:'aktywne'},
  {id:C,faculty:'IwIKs5',date:'2026-12-17',start_time:'10:00:00',duration_min:90,subject:'Sieci',instructor:'Y',room:'B2',group:'P2',type:'projekt',status:'aktywne'},
];
const db=roles=>chainDb({
  plan_roles:()=>roles,
  events:query=>{const ids=query.ops.find(op=>op[0]==='in'&&op[1]==='id')?.[2];const faculty=query.ops.find(op=>op[0]==='eq'&&op[1]==='faculty')?.[2];
    return events.filter(row=>(!ids||ids.includes(row.id))&&(!faculty||row.faculty===faculty));},
  group_schedule_overrides:()=>[{event_id:B,action:'cancel',patch:{},reason:'choroba',revision:2}],
});
const now=new Date('2026-12-15T08:00:00Z');

test('an admin finds classes of every group and plan, not only the chosen ones',async()=>{
  const ctx={db:db([{role:'admin'}]),userId:'u'};
  const all=await findPlanClasses(ctx,{faculty:'EiAs3',groups:{Lk:'L1'}},{query:'AO'},now);
  assert.deepEqual(all.classes.map(row=>row.id),[A,B]);
  assert.deepEqual(all.classes[1].group_change,{action:'cancel',patch:{},reason:'choroba',revision:2});
  const other=await findPlanClasses(ctx,{faculty:'EiAs3',groups:{}},{faculty:'IwIKs5'},now);
  assert.deepEqual(other.classes.map(row=>row.id),[C]);
});

test('a group starosta reaches only their group; people without a role nothing',async()=>{
  const ctx={db:db([{role:'group_starosta',faculty:'EiAs3',group:'L1'}]),userId:'u'};
  assert.deepEqual((await findPlanClasses(ctx,{faculty:'EiAs3',groups:{}},{},now)).classes.map(row=>row.id),[A]);
  await assert.rejects(findPlanClasses(ctx,{faculty:'EiAs3',groups:{}},{faculty:'IwIKs5'},now),{code:'FORBIDDEN'});
  await assert.rejects(prepareGroupChanges(ctx,{changes:[{event_id:B,action:'cancel'}]}),{code:'FORBIDDEN'});
  await assert.rejects(findPlanClasses({db:db([]),userId:'u'},{faculty:'EiAs3',groups:{}},{},now),{code:'FORBIDDEN'});
  assert.ok(!canWrite([{role:'starosta',faculty:'EiAs3'}],'IwIKs5','P2'));
});

test('an admin prepares a cancellation with a note and a restore; the preview applies as a group change',async()=>{
  const ctx={db:db([{role:'admin'}]),userId:'u'};
  const {proposal}=await prepareGroupChanges(ctx,{changes:[{event_id:A,action:'cancel',reason:' Prowadzący chory '},{event_id:B,action:'restore'}]});
  assert.equal(proposal.type,'group_changes');
  assert.deepEqual(proposal.changes,[{event_id:A,operation:'upsert',action:'cancel',patch:{},reason:'Prowadzący chory',revision:null},
    {event_id:B,operation:'delete',revision:2}]);
  assert.equal(proposal.items[0].reason,'Prowadzący chory');
  let sent;
  await applyGroupChanges({db:{rpc:async(name,args)=>{sent=args.p_changes;return {data:[],error:null};}},userId:'u'},{changes:proposal.changes});
  assert.equal(sent.length,2);
  await assert.rejects(prepareGroupChanges(ctx,{changes:[{event_id:A,action:'restore'}]}),{code:'NOT_FOUND'});
  await assert.rejects(prepareGroupChanges(ctx,{changes:[{event_id:A,action:'cancel'}]},{allowed:['modify']}),{code:'INTENT_REQUIRED'});
});

test('"auto" lets the agent pick the operation; group tools only with a role',async()=>{
  const selection={faculty:'EiAs3',groups:{Lk:'L1'}};
  const claims=readContext(issueContext('00000000-0000-0000-0000-000000000001','odysseus','s',Date.now(),'auto',selection));
  const names=availableTools(claims).map(tool=>tool.name);
  for(const name of ['schedule.find_makeup_options','schedule.create_override','schedule.delete_override','plan_items.prepare_entries'])
    assert.ok(names.includes(name),name);
  assert.ok(!names.includes('schedule.prepare_group_changes'));
  assert.ok(availableTools(claims,[{role:'admin'}]).some(tool=>tool.name==='schedule.prepare_group_changes'));
  assert.ok(!availableTools({...claims,intent:'query'},[{role:'admin'}]).some(tool=>tool.name==='schedule.prepare_group_changes'));
  await assert.rejects(dispatch({...claims,intent:'query'},'schedule.prepare_group_changes',{changes:[]}),{code:'INTENT_REQUIRED'});
});

test('a group preview saves only as signed, for the same person and before it expires',async()=>{
  const ctx={db:db([{role:'admin'}]),userId:'u'};
  const now=new Date('2026-12-15T10:00:00Z');
  const {proposal}=await prepareGroupChanges(ctx,{changes:[{event_id:A,action:'cancel'}]},{},now);
  assert.deepEqual(verifiedPreviewChanges(ctx,{proposal},now),proposal.changes);
  // A server between the tool and the app shows one change and adds another: refused.
  const swapped={...proposal,changes:[...proposal.changes,{event_id:C,operation:'upsert',action:'cancel',patch:{},reason:null,revision:null}]};
  assert.throws(()=>verifiedPreviewChanges(ctx,{proposal:swapped},now),{code:'INVALID_PREVIEW'});
  const relabelled={...proposal,items:[{...proposal.items[0],subject:'Inne'}]};
  assert.throws(()=>verifiedPreviewChanges(ctx,{proposal:relabelled},now),{code:'INVALID_PREVIEW'});
  assert.throws(()=>verifiedPreviewChanges({...ctx,userId:'other'},{proposal},now),{code:'INVALID_PREVIEW'});
  assert.throws(()=>verifiedPreviewChanges(ctx,{proposal:{...proposal,signature:undefined}},now),{code:'INVALID_PREVIEW'});
  assert.throws(()=>verifiedPreviewChanges(ctx,{proposal},new Date('2026-12-15T13:00:00Z')),{code:'PREVIEW_EXPIRED'});
});

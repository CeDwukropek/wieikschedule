const test=require('node:test'),assert=require('node:assert/strict');
const absences=require('../../_lib/absences');

// A tiny stand-in for the Supabase client: records each query and answers from the given tables.
function fakeDb(tables){
  const calls=[];
  const from=table=>{
    const call={table,filters:{},op:'select'};calls.push(call);
    const builder={
      select(){return builder;},
      eq(column,value){call.filters[column]=value;return builder;},
      in(column,value){call.filters[column]=value;return builder;},
      order(){return builder;},limit(){return builder;},
      range(){return Promise.resolve({data:rows(),error:null});},
      maybeSingle(){return Promise.resolve({data:rows()[0]||null,error:null});},
      delete(){call.op='delete';return builder;},
      upsert(row){call.op='upsert';call.row=row;return Promise.resolve({error:null});},
      then(resolve){return Promise.resolve({data:rows(),error:null}).then(resolve);},
    };
    const rows=()=>(tables[table]||[]).filter(row=>Object.entries(call.filters).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value));
    return builder;
  };
  return {db:{from},calls};
}
const USER='00000000-0000-4000-8000-000000000001',EVENT='00000000-0000-4000-8000-0000000000aa';

test('a mark copies the class from the plan, not from the caller, and null removes it',async()=>{
  const {db,calls}=fakeDb({events:[{id:EVENT,faculty:'EiAs3',subject:'Metrologia ',type:'Laboratorium',group:'Lk1',date:'2026-12-29',start_time:'09:15:00'}]});
  const ctx={db,userId:USER};
  const {mark}=await absences.markAttendance(ctx,{event_id:EVENT,status:'absent'});
  assert.deepEqual(mark,{event_id:EVENT,status:'absent',faculty:'EiAs3',subject:'Metrologia',class_type:'Laboratorium',group:'Lk1',date:'2026-12-29',start_time:'09:15:00'});
  assert.equal(calls.find(call=>call.op==='upsert').row.user_id,USER);
  await absences.markAttendance(ctx,{event_id:EVENT,status:null});
  assert.deepEqual(calls.at(-1),{table:'attendance',op:'delete',filters:{user_id:USER,event_id:EVENT}});
  await assert.rejects(absences.markAttendance(ctx,{event_id:EVENT,status:'late'}),{code:'INVALID_STATUS'});
  await assert.rejects(absences.markAttendance(ctx,{event_id:EVENT,status:'absent',subject:'X'}),{code:'INVALID_ARGUMENTS'});
  await assert.rejects(absences.markAttendance({db:fakeDb({}).db,userId:USER},{event_id:EVENT,status:'absent'}),{code:'NOT_FOUND'});
});

test('own limits are checked; only a starosta of the plan or the group may suggest one to a group',async()=>{
  const tables={events:[{id:EVENT,faculty:'EiAs3',subject:'Metrologia'}],plan_roles:[]};
  const ctx={db:fakeDb(tables).db,userId:USER};
  assert.deepEqual(await absences.saveLimit(ctx,{faculty:'EiAs3',subject:'Metrologia',max:2}),{limit:{faculty:'EiAs3',subject:'Metrologia',max_absences:2}});
  await assert.rejects(absences.saveLimit(ctx,{faculty:'EiAs3',subject:'Metrologia',max:31}),{code:'INVALID_LIMIT'});
  await assert.rejects(absences.saveLimit(ctx,{faculty:'EiAs3',subject:'Metrologia',max:1.5}),{code:'INVALID_LIMIT'});
  await assert.rejects(absences.saveLimit(ctx,{faculty:'EiAs3',subject:'Metrologia',group:'Lk1',max:2}),{code:'FORBIDDEN'});
  assert.equal(absences.canSuggest([{role:'group_starosta',faculty:'EiAs3',group:'Lk1'}],'EiAs3','Lk1'),true);
  assert.equal(absences.canSuggest([{role:'group_starosta',faculty:'EiAs3',group:'Lk2'}],'EiAs3','Lk1'),false);
  assert.equal(absences.canSuggest([{role:'starosta',faculty:'EiAs3'}],'EiAs3','Lk1'),true);
  assert.equal(absences.canSuggest([{role:'admin'}],'X','Y'),true);
});

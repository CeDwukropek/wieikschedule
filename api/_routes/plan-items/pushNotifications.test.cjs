const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const webPush=require('../../_lib/webPush');
const push=require('../../_lib/pushNotifications');

const ME='00000000-0000-4000-8000-000000000001',STAROSTA='00000000-0000-4000-8000-000000000002';
const SELECTION={faculty:'EiT1',groups:{L:'L1'}};
const person=(extra={})=>({userId:ME,selections:[SELECTION],subjects:new Set(['EiT1\nFizyka']),since:'2026-01-01T00:00:00Z',...extra});

// RFC 8291 decryption, as a browser does it: proves the payload is readable with the device's keys.
function decrypt(body,receiver,auth){
  const salt=body.subarray(0,16),idlen=body[20],sender=body.subarray(21,21+idlen),data=body.subarray(21+idlen);
  const hmac=(key,value)=>crypto.createHmac('sha256',key).update(value).digest();
  const shared=receiver.computeSecret(sender);
  const ikm=hmac(hmac(auth,shared),Buffer.concat([Buffer.from('WebPush: info\0'),receiver.getPublicKey(),sender,Buffer.from([1])]));
  const prk=hmac(salt,ikm);
  const decipher=crypto.createDecipheriv('aes-128-gcm',hmac(prk,Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0,16),
    hmac(prk,Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0,12));
  decipher.setAuthTag(data.subarray(-16));
  const plain=Buffer.concat([decipher.update(data.subarray(0,-16)),decipher.final()]);
  assert.equal(plain.at(-1),2);
  return plain.subarray(0,-1).toString();
}
function device(){
  const receiver=crypto.createECDH('prime256v1');receiver.generateKeys();const auth=crypto.randomBytes(16);
  return {receiver,auth,subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/abc',p256dh:receiver.getPublicKey('base64url'),auth:auth.toString('base64url')}};
}

test('a message is encrypted for the device and signed with the VAPID key',async()=>{
  const {receiver,auth,subscription}=device(),keys=webPush.generateVapidKeys();
  let sent;
  const result=await webPush.sendPush(subscription,{title:'Kolokwium: Fizyka'},{...keys,subject:'mailto:a@b.c'},
    {topic:'item-1',fetchImpl:async(url,options)=>{sent={url,options};return {status:201};}});
  assert.deepEqual(result,{status:201,gone:false});
  assert.equal(sent.url,subscription.endpoint);
  assert.equal(sent.options.headers['Content-Encoding'],'aes128gcm');
  assert.match(sent.options.headers.Topic,/^[A-Za-z0-9_-]{32}$/);
  assert.equal(decrypt(sent.options.body,receiver,auth),JSON.stringify({title:'Kolokwium: Fizyka'}));
  const [,jwt,k]=/^vapid t=([^,]+), k=(.+)$/.exec(sent.options.headers.Authorization);
  assert.equal(k,keys.publicKey);
  const [header,claims,signature]=jwt.split('.'),point=Buffer.from(keys.publicKey,'base64url');
  const publicKey=crypto.createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:point.subarray(1,33).toString('base64url'),y:point.subarray(33).toString('base64url')}});
  assert.ok(crypto.verify('sha256',Buffer.from(header+'.'+claims),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')));
  assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,'https://fcm.googleapis.com');
  assert.deepEqual(await webPush.sendPush(subscription,{},{...keys,subject:'x'},{fetchImpl:async()=>({status:410})}),{status:410,gone:true});
});

test('only browser push services are accepted as endpoints',()=>{
  for(const ok of ['https://fcm.googleapis.com/fcm/send/x','https://updates.push.services.mozilla.com/wpush/v2/x','https://web.push.apple.com/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x'])assert.ok(webPush.isPushEndpoint(ok),ok);
  for(const bad of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com:8443/x','https://evil.com/fcm.googleapis.com','https://push.apple.com.evil.com/x',
    'https://localhost/x','https://169.254.169.254/latest','not a url','https://user@fcm.googleapis.com/x'])assert.ok(!webPush.isPushEndpoint(bad),bad);
  const {subscription}=device();
  assert.throws(()=>push.readSubscription({endpoint:'https://evil.com/x',keys:{p256dh:subscription.p256dh,auth:subscription.auth}}),{code:'INVALID_SUBSCRIPTION'});
  assert.deepEqual(push.readSubscription({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}}),subscription);
});

const item=(extra={})=>({id:'i1',scope:'group',owner_id:null,faculty:'EiT1',subject:'Fizyka',class_type:'L',group:'L1',kind:'kolokwium',
  timing:'class',date:'2027-01-12',start_time:'10:00:00',due_time:null,title:'Kolokwium 1',details:null,...extra});

test('reminders go out at the person\'s own times, not for hidden or finished entries or other groups',()=>{
  // Default for kolokwium: the day before at 18:00 Warsaw (17:00 UTC in winter) and 60 minutes before.
  const at=Date.parse('2027-01-11T17:00:00Z'),window={from:at-30*60000,to:at};
  const base={items:[item()],states:new Map(),preferences:new Map(),people:[person()],...window};
  const [message,...rest]=push.reminderMessages(base);
  assert.equal(rest.length,0);
  assert.equal(message.key,'r:i1:2027-01-11T17:00:00.000Z');
  assert.equal(message.payload.title,'Kolokwium: Kolokwium 1 (Fizyka)');
  assert.match(message.payload.body,/12\.01.*10:00/);
  assert.equal(push.reminderMessages({...base,from:at,to:at+60000}).length,0);
  assert.equal(push.reminderMessages({...base,states:new Map([[ME+'\ni1',{progress:'done'}]])}).length,0);
  assert.equal(push.reminderMessages({...base,states:new Map([[ME+'\ni1',{hidden:true}]])}).length,0);
  assert.equal(push.reminderMessages({...base,items:[item({group:'L2'})]}).length,0);
  assert.equal(push.reminderMessages({...base,items:[item({faculty:'Other'})]}).length,0);
  assert.equal(push.reminderMessages({...base,preferences:new Map([[ME,{kolokwium:[]}]])}).length,0);
  // A personal entry reaches only its owner.
  assert.equal(push.reminderMessages({...base,items:[item({scope:'personal',owner_id:ME,group:null})]}).length,1);
  assert.equal(push.reminderMessages({...base,items:[item({scope:'personal',owner_id:STAROSTA,group:null})]}).length,0);
});

const event={id:'e1',faculty:'EiT1',date:'2027-01-12',start_time:'10:00:00',duration_min:90,subject:'Fizyka',group:'L1',type:'L',status:'aktywne'};
const change=(extra={})=>({id:1,event_id:'e1',faculty:'EiT1',event,author_id:STAROSTA,created_at:'2027-01-05T10:00:00Z',previous:null,
  current:{action:'modify',patch:{date:'2027-01-14',start_time:'12:00:00',room:'B2'},reason:'choroba'},...extra});

test('a starosta\'s change of a class reaches the group, a series as one message, never the author',()=>{
  const people=[person()],today='2027-01-05';
  const [moved]=push.groupChangeMessages({changes:[change()],people,today});
  assert.equal(moved.payload.title,'Zmiana w planie: Fizyka (L)');
  assert.match(moved.payload.body,/przeniesione na .*14\.01, 12:00, sala B2 · choroba/);
  const [cancelled]=push.groupChangeMessages({changes:[change({current:{action:'cancel',patch:{}}})],people,today});
  assert.match(cancelled.payload.body,/odwołane/);
  const series=push.groupChangeMessages({changes:[change(),change({id:2,event:{...event,id:'e2',date:'2027-01-19'}})],people,today});
  assert.equal(series.length,1);assert.equal(series[0].key,'g:1,2');assert.match(series[0].payload.body,/zmienił 2 zajęć/);
  assert.equal(push.groupChangeMessages({changes:[change({author_id:ME})],people,today}).length,0);
  assert.equal(push.groupChangeMessages({changes:[change({event:{...event,group:'L2'}})],people,today}).length,0);
  assert.equal(push.groupChangeMessages({changes:[change()],people:[person({since:'2027-01-06T00:00:00Z'})],today}).length,0);
  assert.equal(push.groupChangeMessages({changes:[change({current:{action:'cancel'}})],people,today:'2027-01-13'}).length,0);
});

test('entries a starosta adds or changes reach the group; own edits and automatic reviews do not',()=>{
  const people=[person()],today='2027-01-05';
  const row=(extra={})=>({id:10,item_id:'i1',operation:'create',actor_id:STAROSTA,created_at:'2027-01-05T10:00:00Z',item:item(),...extra});
  const [created]=push.entryChangeMessages({history:[row()],people,today});
  assert.equal(created.payload.title,'Nowy termin: Kolokwium 1 (Fizyka)');
  assert.equal(created.payload.url,'/terminy');
  const [updated]=push.entryChangeMessages({history:[row(),row({id:11,operation:'update',item:item({date:'2027-01-13'})})],people,today});
  assert.match(updated.payload.title,/^Zmieniony termin/);assert.match(updated.payload.body,/13\.01/);
  assert.equal(push.entryChangeMessages({history:[row({actor_id:ME})],people,today}).length,0);
  assert.equal(push.entryChangeMessages({history:[row({operation:'review',actor_id:null})],people,today}).length,0);
  assert.equal(push.entryChangeMessages({history:[row({item:item({scope:'personal'})})],people,today}).length,0);
  const many=push.entryChangeMessages({history:[row(),row({id:12,item_id:'i2',item:item({id:'i2',title:'Wejściówka',kind:'wejsciowka'})})],people,today});
  assert.equal(many.length,1);assert.equal(many[0].payload.title,'Starosta zmienił 2 terminów');
});

// A stand-in for the Supabase client with just what the sender uses.
function fakeDb(tables){
  const log=[];
  const from=table=>{
    const state={table,filters:[],op:'select'};
    const rows=()=>(tables[table]||[]).filter(row=>state.filters.every(check=>check(row)));
    const done=()=>{
      log.push(state);
      if(state.op==='upsert'&&table==='push_deliveries'){
        const exists=tables.push_deliveries.some(row=>row.user_id===state.row.user_id&&row.key===state.row.key);
        if(!exists)tables.push_deliveries.push({...state.row,sent_at:new Date().toISOString()});
        return {data:exists?[]:[{key:state.row.key}],error:null};
      }
      if(state.op==='delete'){const gone=rows();tables[table]=(tables[table]||[]).filter(row=>!gone.includes(row));return {data:gone,error:null};}
      if(state.op==='update'){for(const row of rows())Object.assign(row,state.row);return {data:rows(),error:null};}
      return {data:rows(),error:null};
    };
    const builder={
      select(){return builder;},order(){return builder;},
      eq(column,value){state.filters.push(row=>row[column]===value);return builder;},
      in(column,values){state.filters.push(row=>values.includes(row[column]));return builder;},
      is(column,value){state.filters.push(row=>(row[column]??null)===value);return builder;},
      gt(column,value){state.filters.push(row=>row[column]>value);return builder;},
      gte(column,value){state.filters.push(row=>row[column]>=value);return builder;},
      lt(column,value){state.filters.push(row=>row[column]<value);return builder;},
      lte(column,value){state.filters.push(row=>row[column]<=value);return builder;},
      upsert(row){state.op='upsert';state.row=row;return builder;},
      update(row){state.op='update';state.row=row;return builder;},
      delete(){state.op='delete';return builder;},
      range(){return Promise.resolve(done());},
      maybeSingle(){const result=done();return Promise.resolve({data:result.data[0]||null,error:null});},
      then(resolve,reject){return Promise.resolve(done()).then(resolve,reject);},
    };
    return builder;
  };
  return {db:{from},log,tables};
}

test('a run sends each due message once, to every device of the person, and drops devices that are gone',async()=>{
  const a=device(),b=device();
  const tables={
    push_subscriptions:[
      {id:'s1',user_id:ME,...a.subscription,selection:SELECTION,topics:['reminders','changes'],failures:0,created_at:'2026-12-01T00:00:00Z'},
      {id:'s2',user_id:ME,...b.subscription,endpoint:'https://web.push.apple.com/gone',selection:SELECTION,topics:['reminders'],failures:0,created_at:'2026-12-01T00:00:00Z'}],
    plan_items:[{...item(),deleted_at:null}],plan_item_preferences:[],plan_item_state:[],group_schedule_override_history:[],
    plan_item_history:[],event_directory:[{faculty:'EiT1',subject:'Fizyka'}],events:[],push_deliveries:[]};
  const {db}=fakeDb(tables),sent=[];
  const send=async(target,payload)=>{sent.push([target.endpoint,payload.title]);return {status:target.endpoint.includes('gone')?410:201,gone:target.endpoint.includes('gone')};};
  const now=new Date('2027-01-11T17:02:00Z');
  const first=await push.dispatch(db,{now,send,keysForSending:{}});
  assert.deepEqual(first,{subscriptions:2,messages:1,sent:1,removed:1});
  assert.deepEqual(sent.map(row=>row[0]).sort(),[a.subscription.endpoint,'https://web.push.apple.com/gone'].sort());
  assert.deepEqual(tables.push_subscriptions.map(row=>row.id),['s1']);
  const second=await push.dispatch(db,{now:new Date('2027-01-11T17:07:00Z'),send,keysForSending:{}});
  assert.equal(second.sent,0,'the same reminder is not sent again');
  assert.equal(sent.length,2);
});

test('the sender needs its own long secret',()=>{
  const saved=process.env.PUSH_DISPATCH_SECRET;
  try{
    delete process.env.PUSH_DISPATCH_SECRET;
    assert.throws(()=>push.checkDispatchSecret({headers:{authorization:'Bearer x'}}),{code:'PUSH_UNAVAILABLE'});
    process.env.PUSH_DISPATCH_SECRET='s'.repeat(40);
    assert.throws(()=>push.checkDispatchSecret({headers:{authorization:'Bearer wrong'}}),{code:'UNAUTHORIZED'});
    assert.throws(()=>push.checkDispatchSecret({headers:{}}),{code:'UNAUTHORIZED'});
    push.checkDispatchSecret({headers:{authorization:'Bearer '+'s'.repeat(40)}});
  }finally{if(saved===undefined)delete process.env.PUSH_DISPATCH_SECRET;else process.env.PUSH_DISPATCH_SECRET=saved;}
});

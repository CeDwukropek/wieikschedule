"use strict";
// Phone notifications (Web Push): reminders of kolokwia and other entries at the times set in "Przypomnienia",
// and news from the starosta (a class moved or cancelled for the group, an entry added, moved or removed).
//
// A device subscribes with the plan and groups it shows. The sender (POST /api/plan-items/push-dispatch, run every
// 5 minutes by n8n: Vercel Hobby crons run once a day) is stateless: it looks at reminder instants of the last
// 30 minutes and changes of the last hour, and push_deliveries makes sure each one goes out once.
const crypto=require('node:crypto');
const schedule=require('./schedule');
const {pages,clock}=require('./scheduleQueries');
const {belongsToPlan}=require('./scheduleSearch');
const {validateSelection}=require('./scheduleSelection');
const {entryBelongs}=require('./planItems');
const reminders=require('./planReminders');
const {isPushEndpoint,sendPush}=require('./webPush');
const {fail,keys}=schedule;

const TOPICS=['reminders','changes'];
const MAX_DEVICES=10;
const REMINDER_LOOKBACK_MS=30*60*1000,CHANGES_LOOKBACK_MS=60*60*1000;
const KIND_LABELS={kolokwium:'Kolokwium',wejsciowka:'Wejściówka',sprawozdanie:'Sprawozdanie',egzamin:'Egzamin',poprawa:'Poprawa',projekt:'Projekt',inne:'Termin'};

function vapid(){
  const publicKey=process.env.VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY;
  if(!publicKey||!privateKey)return null;
  return {publicKey,privateKey,subject:process.env.VAPID_SUBJECT||'mailto:wieikschedule@example.invalid'};
}
function requireVapid(){
  const keys=vapid();
  if(!keys)fail(503,'PUSH_UNAVAILABLE','Powiadomienia nie są jeszcze włączone na serwerze.');
  return keys;
}

// ---------- subscriptions ----------
function readSubscription(value){
  if(!value||typeof value!=='object')fail(422,'INVALID_SUBSCRIPTION','Nieprawidłowa subskrypcja powiadomień.');
  const endpoint=String(value.endpoint||''),p256dh=String(value.keys?.p256dh||''),auth=String(value.keys?.auth||'');
  if(endpoint.length>1024||!isPushEndpoint(endpoint))fail(422,'INVALID_SUBSCRIPTION','Ta przeglądarka używa nieobsługiwanej usługi powiadomień.');
  if(!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh)||!/^[A-Za-z0-9_-]{16,32}$/.test(auth))fail(422,'INVALID_SUBSCRIPTION','Nieprawidłowe klucze subskrypcji.');
  return {endpoint,p256dh,auth};
}
function readTopics(value){
  if(value===undefined)return TOPICS;
  if(!Array.isArray(value)||value.some(topic=>!TOPICS.includes(topic)))fail(422,'INVALID_TOPICS','Nieznany rodzaj powiadomień.');
  return [...new Set(value)];
}
function config(){
  const keys=vapid();
  return {enabled:Boolean(keys),public_key:keys?.publicKey||null,topics:TOPICS};
}
async function subscribe(ctx,body){
  keys(body,['subscription','selection','topics']);
  const subscription=readSubscription(body.subscription);
  const selection=validateSelection(body.selection),topics=readTopics(body.topics);
  const {data:devices,error:countError}=await ctx.db.from('push_subscriptions').select('endpoint').eq('user_id',ctx.userId);
  schedule.databaseError(countError);
  if(devices.length>=MAX_DEVICES&&!devices.some(row=>row.endpoint===subscription.endpoint))
    fail(429,'TOO_MANY_DEVICES',`Powiadomienia mogą być włączone na najwyżej ${MAX_DEVICES} urządzeniach. Wyłącz je na starym.`);
  // The endpoint is the device: signing in with another account on it moves the subscription there.
  const {error}=await ctx.db.from('push_subscriptions').upsert({user_id:ctx.userId,...subscription,selection,topics,
    failures:0,updated_at:new Date().toISOString()},{onConflict:'endpoint'});
  schedule.databaseError(error);
  return {subscribed:true,topics};
}
// Knowing the endpoint is enough to stop it (also after signing out, or from the service worker).
async function unsubscribe(db,body){
  keys(body,['endpoint']);
  if(typeof body.endpoint!=='string'||body.endpoint.length>1024)fail(422,'INVALID_SUBSCRIPTION','Nieprawidłowa subskrypcja powiadomień.');
  const {error}=await db.from('push_subscriptions').delete().eq('endpoint',body.endpoint);
  schedule.databaseError(error);
  return {subscribed:false};
}
// The browser replaced a subscription (pushsubscriptionchange): the old endpoint vouches for the new one.
async function resubscribe(db,body){
  keys(body,['old_endpoint','subscription']);
  if(typeof body.old_endpoint!=='string'||body.old_endpoint.length>1024)fail(422,'INVALID_SUBSCRIPTION','Nieprawidłowa subskrypcja powiadomień.');
  const subscription=readSubscription(body.subscription);
  const {data,error}=await db.from('push_subscriptions').update({...subscription,failures:0,updated_at:new Date().toISOString()})
    .eq('endpoint',body.old_endpoint).select('id');
  schedule.databaseError(error);
  if(!data.length)fail(404,'NOT_FOUND','Nie znaleziono subskrypcji.');
  return {subscribed:true};
}
async function sendTest(ctx,body,send=sendPush){
  keys(body,['endpoint']);
  const {data,error}=await ctx.db.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id',ctx.userId)
    .eq('endpoint',String(body.endpoint||'')).maybeSingle();
  schedule.databaseError(error);
  if(!data)fail(404,'NOT_FOUND','To urządzenie nie ma włączonych powiadomień.');
  const result=await send(data,{title:'Plan WIEiK',body:'Powiadomienia działają. Tak będą wyglądać przypomnienia i zmiany od starosty.',
    url:'/',tag:'test'},requireVapid(),{ttl:600});
  if(result.gone){await ctx.db.from('push_subscriptions').delete().eq('endpoint',data.endpoint);
    fail(410,'SUBSCRIPTION_GONE','Przeglądarka wycofała zgodę na powiadomienia. Włącz je ponownie.');}
  if(result.status>=300)fail(502,'PUSH_FAILED','Usługa powiadomień przeglądarki nie przyjęła wiadomości. Spróbuj później.');
  return {sent:true};
}

// ---------- what to send (pure, tested) ----------
const dayLabel=date=>new Intl.DateTimeFormat('pl-PL',{weekday:'short',day:'numeric',month:'numeric',timeZone:'Europe/Warsaw'})
  .format(new Date(date+'T12:00:00Z'));
const hhmm=value=>String(value||'').slice(0,5);
function when(item){
  const hour=hhmm(item.timing==='due'?item.due_time:item.start_time);
  return `${dayLabel(item.date)}${hour?(item.timing==='due'?', do ':', ')+hour:''}`;
}
function itemTitle(item){
  const label=KIND_LABELS[item.kind]||'Termin';
  return item.subject&&!String(item.title||'').toLowerCase().includes(String(item.subject).toLowerCase())
    ?`${label}: ${item.title} (${item.subject})`:`${label}: ${item.title}`;
}
// An entry shown in a device's plan (the same rule as the calendar feed, which also reads only the plan's faculties).
const shows=(item,selection,subjects)=>[selection.faculty,...(selection.external||[]).map(external=>external.faculty)].includes(item.faculty)
  &&entryBelongs(item,selection,subjects);
// Entries whose reminder instant fell in (from, to], for each subscribed person, with their own settings and state.
function reminderMessages({items,states,preferences,people,from,to}){
  const out=[];
  for(const person of people){
    const settings=reminders.effectiveReminders(preferences.get(person.userId));
    for(const item of items){
      if(item.scope==='personal'?item.owner_id!==person.userId:!person.selections.some(selection=>shows(item,selection,person.subjects)))continue;
      const state=states.get(person.userId+'\n'+item.id);
      if(state?.hidden||state?.progress==='done')continue;
      for(const instant of reminders.reminderTimes(item,settings[item.kind])){
        const at=Date.parse(instant);
        if(at<=from||at>to)continue;
        out.push({userId:person.userId,topic:'reminders',key:`r:${item.id}:${instant}`,
          payload:{title:itemTitle(item),body:when(item)+(item.details?` · ${String(item.details).slice(0,80)}`:''),url:'/terminy',tag:`item-${item.id}`}});
      }
    }
  }
  return out;
}
function describeOverride(row){
  if(!row.current)return 'wraca do planu uczelni';
  if(row.current.action==='cancel')return 'odwołane';
  const patch=row.current.patch||{},parts=[];
  if(patch.date||patch.start_time)parts.push(`przeniesione na ${dayLabel(patch.date||row.event.date)}, ${hhmm(patch.start_time||row.event.start_time)}`);
  if(patch.room!==undefined)parts.push(patch.room?`sala ${patch.room}`:'bez sali');
  if(patch.duration_min)parts.push(`${patch.duration_min} min`);
  return parts.join(', ')||'zmienione';
}
// A starosta's changes of classes; a series changed at once becomes one message per subject.
function groupChangeMessages({changes,people,today}){
  const out=[];
  for(const person of people){
    const mine=changes.filter(row=>row.event&&row.author_id!==person.userId&&Date.parse(row.created_at)>Date.parse(person.since)
      &&(row.event.date>=today||row.current?.patch?.date>=today)&&person.selections.some(selection=>belongsToPlan(row.event,selection)));
    const bySubject=new Map();
    for(const row of mine){const key=row.event.subject+'\n'+(row.event.type||'');if(!bySubject.has(key))bySubject.set(key,[]);bySubject.get(key).push(row);}
    for(const rows of bySubject.values()){
      rows.sort((a,b)=>a.event.date.localeCompare(b.event.date));
      const first=rows[0],label=`${first.event.subject}${first.event.type?` (${first.event.type})`:''}`;
      out.push({userId:person.userId,topic:'changes',key:`g:${rows.map(row=>row.id).join(',')}`.slice(0,200),
        payload:{title:`Zmiana w planie: ${label}`,url:'/plan',tag:`change-${first.event.subject}`,
          body:rows.length===1?`${dayLabel(first.event.date)}, ${hhmm(first.event.start_time)}: ${describeOverride(first)}${first.current?.reason?` · ${first.current.reason}`:''}`
            :`Starosta zmienił ${rows.length} zajęć, od ${dayLabel(first.event.date)}: ${describeOverride(first)}`}});
    }
  }
  return out;
}
const OPERATION_WORDS={create:'Nowy termin',update:'Zmieniony termin',delete:'Usunięty termin',restore:'Przywrócony termin'};
// Group entries a starosta added, changed or removed (not one's own edits, not the plan's automatic review).
function entryChangeMessages({history,people,today}){
  const out=[];
  for(const person of people){
    const mine=history.filter(row=>row.actor_id&&row.actor_id!==person.userId&&OPERATION_WORDS[row.operation]&&row.item?.scope==='group'
      &&row.item.date>=today&&Date.parse(row.created_at)>Date.parse(person.since)
      &&person.selections.some(selection=>shows(row.item,selection,person.subjects)));
    // The newest change of an entry tells what it is now.
    const latest=new Map();for(const row of mine)if(!latest.has(row.item_id)||latest.get(row.item_id).id<row.id)latest.set(row.item_id,row);
    const rows=[...latest.values()].sort((a,b)=>a.item.date.localeCompare(b.item.date));
    if(!rows.length)continue;
    const key=`e:${rows.map(row=>row.id).join(',')}`.slice(0,200);
    if(rows.length===1){
      const row=rows[0];
      out.push({userId:person.userId,topic:'changes',key,payload:{title:`${OPERATION_WORDS[row.operation]}: ${itemTitle(row.item).replace(/^[^:]+: /,'')}`,
        body:`${KIND_LABELS[row.item.kind]||'Termin'} · ${when(row.item)}`,url:'/terminy',tag:`item-${row.item_id}`}});
    }else out.push({userId:person.userId,topic:'changes',key,payload:{title:`Starosta zmienił ${rows.length} terminów`,
      body:rows.slice(0,3).map(row=>`${itemTitle(row.item)} · ${dayLabel(row.item.date)}`).join('\n'),url:'/terminy',tag:'items'}});
  }
  return out;
}

// ---------- the run ----------
function plusDays(date,days){const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);}
async function inChunks(values,size,read){
  const out=[];
  for(let index=0;index<values.length;index+=size)out.push(...await read(values.slice(index,index+size)));
  return out;
}
const ITEM_FIELDS='id,scope,owner_id,faculty,subject,class_type,group,kind,timing,date,start_time,due_time,title,details';
async function dispatch(db,{now=new Date(),send=sendPush,keysForSending=requireVapid()}={}){
  const nowMs=now.getTime(),today=clock(now).date;
  const subscriptions=await pages(db.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth,selection,topics,failures,created_at').order('id'));
  if(!subscriptions.length)return {subscriptions:0,sent:0};
  const users=[...new Set(subscriptions.map(row=>row.user_id))];
  const faculties=[...new Set(subscriptions.flatMap(row=>[row.selection.faculty,...(row.selection.external||[]).map(item=>item.faculty)]))];
  const changesSince=new Date(nowMs-CHANGES_LOOKBACK_MS).toISOString();
  const [groupItems,personalItems,preferenceRows,overrideHistory,itemHistory,subjectRows]=await Promise.all([
    inChunks(faculties,50,part=>pages(db.from('plan_items').select(ITEM_FIELDS).eq('scope','group').in('faculty',part).is('deleted_at',null)
      .gte('date',today).lte('date',plusDays(today,15)).order('id'))),
    inChunks(users,100,part=>pages(db.from('plan_items').select(ITEM_FIELDS).eq('scope','personal').in('owner_id',part).is('deleted_at',null)
      .gte('date',today).lte('date',plusDays(today,15)).order('id'))),
    inChunks(users,100,part=>pages(db.from('plan_item_preferences').select('user_id,reminders').in('user_id',part).order('user_id'))),
    pages(db.from('group_schedule_override_history').select('id,event_id,faculty,previous,current,author_id,created_at')
      .gt('created_at',changesSince).in('faculty',faculties).order('id')),
    pages(db.from('plan_item_history').select('id,item_id,operation,actor_id,item,created_at').gt('created_at',changesSince).order('id')),
    // Subjects of each plan, for entries that are for every group of a subject.
    inChunks(faculties,20,part=>pages(db.from('event_directory').select('faculty,subject').in('faculty',part).order('faculty').order('subject')))
      .catch(()=>[])]);
  const items=[...groupItems,...personalItems];
  const states=new Map((await inChunks(users,50,part=>items.length?inChunks(items.map(item=>item.id),200,ids=>pages(db.from('plan_item_state')
    .select('user_id,item_id,hidden,progress').in('user_id',part).in('item_id',ids).order('item_id'))):[]))
    .map(row=>[row.user_id+'\n'+row.item_id,row]));
  const eventIds=[...new Set(overrideHistory.map(row=>row.event_id))];
  const events=new Map((await inChunks(eventIds,200,ids=>pages(db.from('events').select('id,faculty,date,start_time,duration_min,subject,group,type,status')
    .in('id',ids).order('id')))).map(row=>[row.id,row]));
  const changes=overrideHistory.map(row=>({...row,event:events.get(row.event_id)}));
  const subjects=new Set(subjectRows.map(row=>row.faculty+'\n'+row.subject));

  const people=topic=>users.map(userId=>{
    const devices=subscriptions.filter(row=>row.user_id===userId&&row.topics.includes(topic));
    return {userId,subjects,selections:devices.map(row=>row.selection),since:devices.map(row=>row.created_at).sort()[0]};
  }).filter(person=>person.selections.length);
  const messages=[
    ...reminderMessages({items,states,preferences:new Map(preferenceRows.map(row=>[row.user_id,row.reminders])),people:people('reminders'),
      from:nowMs-REMINDER_LOOKBACK_MS,to:nowMs}),
    ...groupChangeMessages({changes,people:people('changes'),today}),
    ...entryChangeMessages({history:itemHistory,people:people('changes'),today})];

  let sent=0,removed=0;
  for(const message of messages){
    // Claimed before sending: a run that overlaps this one skips it.
    const {data:claimed,error}=await db.from('push_deliveries').upsert({user_id:message.userId,key:message.key},
      {onConflict:'user_id,key',ignoreDuplicates:true}).select('key');
    schedule.databaseError(error);
    if(!claimed.length)continue;
    for(const device of subscriptions.filter(row=>row.user_id===message.userId&&row.topics.includes(message.topic))){
      try{
        const result=await send(device,message.payload,keysForSending,{urgency:message.topic==='reminders'?'high':'normal',topic:message.payload.tag});
        if(result.gone){await db.from('push_subscriptions').delete().eq('id',device.id);removed+=1;device.topics=[];}
        else if(result.status<300){sent+=1;await db.from('push_subscriptions').update({last_sent_at:now.toISOString(),failures:0}).eq('id',device.id);}
        else await db.from('push_subscriptions').update({failures:(device.failures||0)+1}).eq('id',device.id);
      }catch(error){console.error('[push] send failed',error?.name||'ERROR');}
    }
  }
  await db.from('push_deliveries').delete().lt('sent_at',new Date(nowMs-30*24*3600*1000).toISOString());
  return {subscriptions:subscriptions.length,messages:messages.length,sent,removed};
}

// The sender's own secret (not SCHEDULE_TOOL_SECRET, which already has too many jobs).
function checkDispatchSecret(req){
  const expected=process.env.PUSH_DISPATCH_SECRET;
  if(!expected||expected.length<32)fail(503,'PUSH_UNAVAILABLE','Wysyłka powiadomień nie jest skonfigurowana.');
  const header=String(req.headers?.authorization||''),given=header.toLowerCase().startsWith('bearer ')?header.slice(7).trim():'';
  const a=crypto.createHash('sha256').update(given).digest(),b=crypto.createHash('sha256').update(expected).digest();
  if(!crypto.timingSafeEqual(a,b))fail(401,'UNAUTHORIZED','Brak dostępu.');
}

module.exports={TOPICS,config,subscribe,unsubscribe,resubscribe,sendTest,reminderMessages,groupChangeMessages,entryChangeMessages,
  dispatch,checkDispatchSecret,readSubscription};

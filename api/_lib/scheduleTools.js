"use strict";
const crypto=require('node:crypto');
const schedule=require('./schedule');
const { getSupabaseAdminClient }=require('./supabaseAdmin');
const {validateSelection}=require('./scheduleSelection');
const {SEMANTIC_TOOLS,queryPlan}=require('./scheduleQueries');
const {prepareEntries}=require('./planItemAgent');
const {findPlanClasses,prepareGroupChanges,groupAgentRoles}=require('./groupScheduleAgent');
const {absenceSummary,prepareAbsenceChanges}=require('./absenceAgent');
const {sign}=require('./toolSecret');
// "entries": adding kolokwia, deadlines and other entries (E6.7).
// "auto": the agent works out from the message what the person wants and may use any tool; every change is still
// only a preview the person confirms in the app. The other intents remain for older clients.
const INTENTS=['auto','query','makeup','reschedule','cancel','restore','entries'];
const GROUP_TOOLS=['schedule.find_plan_classes','schedule.prepare_group_changes'];
// Reading one's absences is a question like any other; a preview of marks and limits only in "auto".
const ABSENCE_TOOLS=['absences.get_summary','absences.prepare_changes'];
// Whether a context's intent allows a kind of work.
const allows=(claims,...intents)=>claims.intent==='auto'||intents.includes(claims.intent);
// Group changes a context may prepare: all of them in "auto", otherwise those matching the chosen operation.
const groupActions=claims=>claims.intent==='auto'?['cancel','modify','restore']
  :claims.intent==='reschedule'?['modify']:claims.intent==='cancel'?['cancel']:claims.intent==='restore'?['restore']:[];
function issueContext(userId,provider,sessionId,now=Date.now(),intent='query',selection) {
  if(!['n8n','odysseus'].includes(provider))schedule.fail(422,'INVALID_PROVIDER','Nieprawidłowy agent.');
  schedule.text(sessionId,128,true);
  if(!INTENTS.includes(intent))schedule.fail(422,'INVALID_INTENT','Wybierz rodzaj pomocy w czacie.');
  const payload=Buffer.from(JSON.stringify({purpose:'schedule-tools-v1',sub:userId,provider,session_id:sessionId,
    intent,...(selection?{selection:validateSelection(selection)}:{}),exp:Math.floor(now/1000)+300,nonce:crypto.randomUUID()})).toString('base64url');
  return 'wks1.'+payload+'.'+sign('wks1.'+payload);
}
function readContext(token,now=Date.now()) {
  const parts=String(token||'').split('.');
  if(parts.length!==3||parts[0]!=='wks1'||token.length>2048)schedule.fail(401,'UNAUTHORIZED','Nieprawidłowy kontekst narzędzi.');
  const expected=Buffer.from(sign(parts.slice(0,2).join('.'))), actual=Buffer.from(parts[2]);
  if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))schedule.fail(401,'UNAUTHORIZED','Nieprawidłowy kontekst narzędzi.');
  let claims;try{claims=JSON.parse(Buffer.from(parts[1],'base64url').toString());}catch{schedule.fail(401,'UNAUTHORIZED','Nieprawidłowy kontekst narzędzi.');}
  if(claims.purpose!=='schedule-tools-v1'||!Number.isInteger(claims.exp)||claims.exp<=now/1000||claims.exp>now/1000+301||!['n8n','odysseus'].includes(claims.provider))schedule.fail(401,'UNAUTHORIZED','Kontekst narzędzi wygasł.');
  if(!INTENTS.includes(claims.intent))schedule.fail(401,'UNAUTHORIZED','Nieprawidłowa intencja kontekstu.');
  schedule.uuid(claims.sub);schedule.text(claims.session_id,128,true);
  if(claims.selection)claims.selection=validateSelection(claims.selection);
  return claims;
}
async function dispatch(claims,name,args) {
  const context=()=>({db:getSupabaseAdminClient(),userId:claims.sub});
  if(SEMANTIC_TOOLS.includes(name)){
    if(!claims.selection)schedule.fail(422,'SELECTION_REQUIRED','Odśwież aplikację i wybierz plan oraz grupy przed rozmową.');
    if(name==='schedule.find_makeup_options'&&!allows(claims,'makeup'))schedule.fail(403,'INTENT_REQUIRED','Wybierz tryb odrabiania zajęć.');
    return queryPlan(context(),claims.selection,name,args);
  }
  if(name==='plan_items.prepare_entries'){
    if(!allows(claims,'entries'))schedule.fail(403,'INTENT_REQUIRED','Wybierz tryb „Dodać kolokwium lub termin”.');
    if(!claims.selection)schedule.fail(422,'SELECTION_REQUIRED','Odśwież aplikację i wybierz plan oraz grupy przed rozmową.');
    return prepareEntries(context(),claims.selection,args);
  }
  if(ABSENCE_TOOLS.includes(name)){
    if(!claims.selection)schedule.fail(422,'SELECTION_REQUIRED','Odśwież aplikację i wybierz plan oraz grupy przed rozmową.');
    if(name==='absences.get_summary'){
      if(!allows(claims,'query','makeup'))schedule.fail(403,'INTENT_REQUIRED','Zapytaj o nieobecności w zwykłej rozmowie.');
      return absenceSummary(context(),claims.selection,args||{});
    }
    if(!allows(claims))schedule.fail(403,'INTENT_REQUIRED','Oznaczanie nieobecności działa w zwykłej rozmowie.');
    return prepareAbsenceChanges(context(),claims.selection,args||{});
  }
  if(name==='schedule.find_plan_classes')return findPlanClasses(context(),claims.selection,args||{});
  if(name==='schedule.prepare_group_changes'){
    const actions=groupActions(claims);
    if(!actions.length)schedule.fail(403,'INTENT_REQUIRED','Zmiana zajęć dla grupy wymaga trybu zmiany planu.');
    return prepareGroupChanges(context(),args||{},{allowed:actions});
  }
  if(claims.selection&&['schedule.get_events','schedule.find_event'].includes(name)&&args?.faculty!==claims.selection.faculty)
    schedule.fail(403,'SELECTION_MISMATCH','Wybierz ten plan w aplikacji przed wyszukiwaniem.');
  if(name==='schedule.get_events')return schedule.getEvents(context(),args);
  if(name==='schedule.find_event')return schedule.getEvents(context(),args,true);
  if(name==='schedule.create_override') {
    if(!(claims.intent==='auto'||(claims.intent==='reschedule'&&args?.action==='modify')||(claims.intent==='cancel'&&args?.action==='cancel')))
      schedule.fail(403,'INTENT_REQUIRED','Przełożenie lub odwołanie wymaga wybrania takiej operacji w aplikacji. Odrabianie nie przesuwa zajęć.');
    schedule.keys(args,['event_id','action','patch','reason']);
    return {proposal:await schedule.propose(context(),{...args,operation:'upsert'},claims.provider,claims.session_id)};
  }
  if(name==='schedule.delete_override') {
    if(!allows(claims,'restore'))schedule.fail(403,'INTENT_REQUIRED','Przywrócenie wymaga wybrania takiej operacji w aplikacji.');
    schedule.keys(args,['event_id']);return {proposal:await schedule.propose(context(),{event_id:args.event_id,operation:'delete'},claims.provider,claims.session_id)};
  }
  schedule.fail(422,'UNKNOWN_TOOL','Nieznane narzędzie.');
}
// roles: the person's plan roles; the group tools are offered only to an admin or a starosta.
function availableTools(claims,roles=[]){
  const {tools}=require('./scheduleToolSchemas');
  return tools.filter(tool=>SEMANTIC_TOOLS.includes(tool.name)?Boolean(claims.selection)&&
    (tool.name!=='schedule.find_makeup_options'||allows(claims,'makeup')):
    ['schedule.get_events','schedule.find_event'].includes(tool.name)?!claims.selection:
    tool.name==='schedule.create_override'?allows(claims,'reschedule','cancel'):
    tool.name==='schedule.delete_override'?allows(claims,'restore'):
    tool.name==='absences.get_summary'?Boolean(claims.selection)&&allows(claims,'query','makeup'):
    tool.name==='absences.prepare_changes'?Boolean(claims.selection)&&allows(claims):
    tool.name==='schedule.find_plan_classes'?roles.length>0:
    tool.name==='schedule.prepare_group_changes'?roles.length>0&&groupActions(claims).length>0:
    tool.name==='plan_items.prepare_entries'&&allows(claims,'entries')&&Boolean(claims.selection));
}
// The roles that decide which group tools a context is offered (read when the agent asks for its tools).
async function toolRoles(claims){
  return groupAgentRoles({db:getSupabaseAdminClient(),userId:claims.sub});
}
module.exports={issueContext,readContext,dispatch,availableTools,toolRoles,GROUP_TOOLS,ABSENCE_TOOLS};

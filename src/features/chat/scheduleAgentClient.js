import {personalRequest} from '../my-plan/personalScheduleApi';
import {auth} from '../../lib/firebaseClient';
import {nativeUrl,nativeCapabilities,localToken} from './localOdysseus';
import {guessIntent} from './guessIntent';
// intent "auto": the agent works out from the message what the person wants.
export async function sendScheduleAgentMessage({message,scheduleName,sessionId,selectedGroups={},externalSelections=[],notes=null,intent:wanted='auto',history=[],signal}) {
  const {settings}=await personalRequest('ai-settings');
  const body={message,faculty:scheduleName,session_id:sessionId,history:history.slice(-16)};
  if(settings.provider==='n8n')return personalRequest('chat',body);
  if(!settings.local_endpoint)throw new Error('W menu zapisz adres swojego Odysseusa.');
  const uid=auth?.currentUser?.uid;
  const capabilities=await nativeCapabilities(settings.local_endpoint,uid,localToken(uid),signal);
  if(!capabilities.endpoints?.length)throw new Error('Odysseus nie ma dopuszczonego połączenia z modelem dla planu.');
  // Modes added later (e.g. "auto", "entries") need a matching Odysseus; an older one would refuse the context, so
  // for it the operation is guessed from the message instead.
  const known=Array.isArray(capabilities.intents)?capabilities.intents:null;
  const intent=!known||known.includes(wanted)?wanted:wanted==='auto'?guessIntent(message,known):null;
  if(!intent)throw new Error('Ten Odysseus nie obsługuje jeszcze tego trybu rozmowy. Zaktualizuj Odysseusa.');
  if(!settings.local_model)throw new Error('W ustawieniach AI połącz Odysseusa i wybierz jego model.');
  const endpoint=capabilities.endpoints.find(row=>row.id===settings.local_endpoint_id);
  if(!endpoint||!endpoint.models.includes(settings.local_model))throw new Error('Zapisany model lub połączenie jest niedostępne. W ustawieniach AI odśwież połączenie z Odysseusem i wybierz model.');
  if(externalSelections.some(item=>item.subject===undefined))throw new Error('Poczekaj na wczytanie nazw przedmiotów dodatkowych grup.');
  const {token}=await personalRequest('context',{provider:'odysseus',session_id:sessionId,intent,selection:{faculty:scheduleName,groups:selectedGroups,
    ...(externalSelections.length?{external:externalSelections.map(item=>({...item,subject:item.subject||''}))}:{})}});
  if(auth?.currentUser?.uid!==uid)throw new Error('Konto zmieniło się. Spróbuj ponownie.');
  const odyToken=localToken(uid);
  // Notes are read by the person's own Odysseus, inside the folder its owner allowed. An Odysseus without notes
  // support rejects unknown fields, so they are sent only when it says it can read notes.
  const notesFields=notes&&capabilities.notes===true?{use_notes:true,notes_cloud:Boolean(notes.cloud),notes:notes.links||[]}:{};
  const response=await fetch(nativeUrl(settings.local_endpoint,'api/schedule/chat'),{method:'POST',signal,redirect:'error',credentials:'include',headers:{'Content-Type':'application/json','X-Schedule-Context':token,...(odyToken?{Authorization:`Bearer ${odyToken}`}:{})},body:JSON.stringify({...body,groups:selectedGroups,intent,endpoint_id:settings.local_endpoint_id||'',model:settings.local_model,use_memory:settings.local_memory||false,...notesFields})});
  const data=await response.json();
  if(!response.ok||!data.ok)throw new Error(data.message||data.detail||'Agent nie odpowiedział.');
  return data;
}

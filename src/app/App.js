import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import WeekView from "../features/schedule/components/WeekView";
import DayView from "../features/schedule/components/DayView";
import AppNav from "./shell/AppNav";
import PlanHeader, { PlanDateBar } from "./shell/PlanHeader";
import TermsPage, { TermsTabs } from "./shell/TermsPage";
import SessionView from "../features/session/SessionView";
import { sessionOf } from "../features/session/sessionLogic";
import SearchSheet from "./shell/SearchSheet";
import ChatDock from "./shell/ChatDock";
import { usePage } from "./shell/usePage";
import { useSwipeNavigation } from "./shell/useSwipeNavigation";
import { useMediaQuery } from "../lib/useMediaQuery";
import PlanSkeleton, { PageSkeleton } from "./shell/PlanSkeleton";
import { usePageTransition, useSlideOnChange } from "./shell/usePlanTransitions";
import TodayPage from "../features/today/TodayPage";
import {classesOn,dayIndexOf,plusDays} from "../features/today/todayLogic";
import AbsencesPage from "../features/absences/AbsencesPage";
import MakeupPanel from "../features/absences/MakeupPanel";
import { makeupSlots } from "../features/absences/makeupLogic";
import { useAbsences } from "../features/absences/useAbsences";
import { absencesEnabled, atRisk, subjectKey as absenceKey, summarize } from "../features/absences/absencesLogic";
import "./shell/shell.css";
import { exportPlanPng, pngFileName } from "../features/schedule/export/ExportPngButton";
import {
  useSettings,
  usePersistSettings,
} from "../features/settings/useSettings";
import { useViewSettings } from "../features/settings/useViewSettings";
import { useScheduleManager } from "../features/schedule/hooks/useScheduleManager";
import { useScheduleNavigation } from "../features/schedule/hooks/useScheduleNavigation";
import { mergeEvents } from "../features/schedule/logic/mergeEvents";
import { useFirebaseAuth } from "../features/auth/useFirebaseAuth";
import { useGuestId } from "../features/auth/useGuestId";
import { useMyPlanEvents } from "../features/my-plan/useMyPlanEvents";
import {usePersonalPlan} from '../features/my-plan/usePersonalPlan';
import UndoToast from '../features/my-plan/UndoToast';
import {addEventToMyPlan} from '../features/my-plan/myPlanApi';
import {effectiveTimetables,effectiveAddedEvents} from '../features/my-plan/effectiveSchedule';
import {groupChangesEnabled,useGroupChanges} from '../features/my-plan/useGroupChanges';
import MyPlanPanel from '../features/my-plan/MyPlanPanel';
import {seriesMembers} from '../features/my-plan/seriesChanges';
import EventDetailsDialog from '../features/schedule/components/EventDetailsDialog';
import {dialogEventFromItem,ghostEvents,groupChangeItems,overlaps,parseDate,startTimeOptions} from '../features/my-plan/planEditing';
import {getWeekStart,parseDaySelection,toIsoDate} from '../utils/date';
import {usePlanItems} from '../features/plan-items/usePlanItems';
import {busyWeekendDays,filterItems,isDayOff,itemsWindow,placeItems,planItemsEnabled,upcomingItems,visibleItems,weekendWeeks} from '../features/plan-items/planItemLogic';
import PlanItemDialog from '../features/plan-items/PlanItemDialog';
import StarostaPanel from '../features/plan-items/StarostaPanel';
import {planItemsRequest} from '../features/plan-items/planItemsApi';
import {canWriteGroup,classGroup,facultyOf,makeupItem,slotTerm,subjectsOf,termsLabel,withRevisions} from '../features/plan-items/planItemEditing';
import {usePlanReminders} from '../features/plan-items/usePlanReminders';
import {reviewItems} from '../features/plan-items/planRoles';
import {useRefreshOnReturn} from '../lib/useRefreshOnReturn';
import {useToday} from '../lib/useToday';
import {usePushNotifications} from '../features/notifications/usePushNotifications';
import {lazyWithReload} from '../lib/lazyWithReload';
import {subjectNames,withSubjectColors} from '../features/schedule/logic/subjectColors';
import {notesForAgent,withSubjectNotes} from '../features/notes/subjectNotes';
import {BROWSE_MODES,browseFromSearch,browseSearch,browseTimetable,cleanRoom,roomKey,subjectKey} from '../features/browse/browseLogic';
import {useBrowse} from '../features/browse/useBrowse';
import FreeRoomsView from '../features/browse/FreeRoomsView';
const NO_EVENTS=[];
// Settings are opened rarely: their code loads with the page.
const SettingsPage=lazyWithReload(()=>import('../features/settings/SettingsPage'));

const WORKDAYS=[0,1,2,3,4],WHOLE_WEEK=[0,1,2,3,4,5,6];


export default function App() {
  const exportRef = useRef(null);
  const {page,sub,go}=usePage();
  const [searchOpen,setSearchOpen]=useState(false);
  const [chatOpen,setChatOpen]=useState(false);
  const closeChat=useCallback(()=>setChatOpen(false),[]);
  // "Eksport PNG" in the settings: the plan is shown first, then saved as a picture.
  const [pngPending,setPngPending]=useState(false);
  // Choosing a makeup on the plan after "Nie byłem": the missed class and the chosen slot of another group.
  const [makeup,setMakeup]=useState(null);
  const [makeupPick,setMakeupPick]=useState(null);
  // A question prepared for the assistant (e.g. finding a makeup).
  const [chatPrompt,setChatPrompt]=useState(null);
  const { user } = useFirebaseAuth();
  const guestId = useGuestId();
  const { savedSettings, isLoading: settingsLoading } = useSettings();
  const view = useViewSettings(savedSettings);
  const schedule = useScheduleManager(savedSettings, { settingsLoading });
  const personalEnabled=process.env.REACT_APP_PERSONAL_SCHEDULE==='true';
  const [shownItem,setShownItem]=useState(null);
  const [toast,setToast]=useState(null);
  // A new entry at a free time chosen in the grid (or with the "Dodaj termin" button).
  const [draft,setDraft]=useState(null);
  useEffect(()=>{setShownItem(null);setToast(null);setDraft(null);},[user?.uid,schedule.currentSchedule]);
  const dismissToast=useCallback(()=>setToast(null),[]);
  const personal=usePersonalPlan(user,personalEnabled);
  const faculties=useMemo(()=>[...new Set([schedule.currentSchedule,...schedule.activeExternalSelections.map(item=>item.scheduleId)].filter(Boolean))],
    [schedule.currentSchedule,schedule.activeExternalSelections]);
  // Starostas' changes of classes for the whole group, for everyone (guests too); one's own change wins.
  const groupOn=groupChangesEnabled();
  const group=useGroupChanges({enabled:groupOn,faculties});
  const tables=useMemo(()=>effectiveTimetables(schedule.loadedTimetables,personal.rows,group.changes),
    [schedule.loadedTimetables,personal.rows,group.changes]);
  const effectiveTable=tables[schedule.currentSchedule]||schedule.currentTimetable;
  const eventOptions = useMemo(
    () => ({
      schedule: effectiveTable.schedule,
      scheduleId: schedule.currentSchedule,
      groups: schedule.studentGroups,
      hideLectures: view.hideLectures,
      showAll: view.showAll,
      externalSelections: schedule.activeExternalSelections,
      timetables: tables,
    }),
    [
      effectiveTable.schedule,
      schedule.currentSchedule,
      schedule.studentGroups,
      schedule.activeExternalSelections,
      tables,
      view.hideLectures,
      view.showAll,
    ],
  );
  // Kolokwia, deadlines and other entries of the shown plans; group entries also for guests.
  const itemsOn=planItemsEnabled();
  const today=useToday();
  const itemsRange=useMemo(()=>itemsWindow(today),[today]);
  const planItems=usePlanItems({enabled:itemsOn,uid:user?.uid,faculties,window:itemsRange});
  const planReminders=usePlanReminders({enabled:itemsOn,uid:user?.uid});
  // Phone notifications follow the plan and groups shown on this device (the same selection the assistant gets).
  const pushSelection=useMemo(()=>{
    if(!schedule.currentSchedule)return null;
    const external=schedule.activeExternalSelections.map(item=>({faculty:item.scheduleId,groups:{[item.groupType]:item.groupValue},
      subject:(item.subjectKey&&tables[item.scheduleId]?.subjects?.[item.subjectKey]?.name)||''}));
    return {faculty:schedule.currentSchedule,groups:Object.fromEntries(Object.entries(schedule.studentGroups||{}).filter(([,value])=>value)),
      ...(external.length?{external}:{})};
  },[schedule.currentSchedule,schedule.studentGroups,schedule.activeExternalSelections,tables]);
  const notifications=usePushNotifications({uid:user?.uid,selection:pushSelection});
  // One's attendance and limits of absences (signed-in only).
  const absOn=absencesEnabled();
  const absences=useAbsences({enabled:absOn,uid:user?.uid,faculties});
  // Group changes, entries and one's own plan made on another device show up when the app is opened again.
  const {refresh:refreshGroup}=group,{refresh:refreshItems}=planItems,{refresh:refreshPersonal}=personal,{refresh:refreshAbsences}=absences;
  useRefreshOnReturn(useCallback(()=>{
    if(groupOn)refreshGroup();
    if(itemsOn)refreshItems();
    if(personalEnabled&&user)refreshPersonal();
    if(absOn&&user)refreshAbsences();
  },[groupOn,itemsOn,personalEnabled,user,refreshGroup,refreshItems,refreshPersonal,absOn,refreshAbsences]));
  // Every occurrence of the plan (lectures included, so an entry on a hidden lecture still shows).
  const planEvents=useMemo(()=>mergeEvents({...eventOptions,hideLectures:false,weekStart:null}),[eventOptions]);
  // Subjects of one's plan (with the groups one attends) and their absences against one's limits.
  const absenceSummary=useMemo(()=>{
    if(!absOn)return [];
    const bySubject=new Map();
    for(const ev of planEvents){
      if(!ev.title||ev.ghost)continue;
      const faculty=facultyOf(ev,schedule.currentSchedule),key=absenceKey(faculty,ev.title);
      if(!bySubject.has(key))bySubject.set(key,{faculty,subject:ev.title,groups:new Set()});
      for(const groupName of ev.groups||[])bySubject.get(key).groups.add(groupName);
    }
    return summarize({marks:absences.marks,limits:absences.limits,groupLimits:absences.group_limits,
      subjects:[...bySubject.values()].map(entry=>({...entry,groups:[...entry.groups]}))});
  },[absOn,planEvents,schedule.currentSchedule,absences.marks,absences.limits,absences.group_limits]);
  const relevantItems=useMemo(()=>visibleItems(planItems.items,planEvents,{scheduleId:schedule.currentSchedule,showAll:view.showAll}),
    [planItems.items,planEvents,schedule.currentSchedule,view.showAll]);
  const items=useMemo(()=>filterItems(relevantItems,{scope:view.entryScope,hiddenKinds:view.hiddenKinds}),
    [relevantItems,view.entryScope,view.hiddenKinds]);
  const hiddenItems=useMemo(()=>visibleItems(planItems.items,planEvents,{scheduleId:schedule.currentSchedule,showAll:view.showAll,hidden:true}),
    [planItems.items,planEvents,schedule.currentSchedule,view.showAll]);
  // Rows chosen in an agent's preview, drawn as drafts until they are saved.
  const [agentDrafts,setAgentDrafts]=useState({});
  const setDrafts=useCallback((id,drafts)=>setAgentDrafts(previous=>{
    if(!drafts.length&&!previous[id])return previous;
    const next={...previous};
    if(drafts.length)next[id]=drafts;else delete next[id];
    return next;
  }),[]);
  const placedItems=useMemo(()=>{const drafts=Object.values(agentDrafts).flat();return drafts.length?[...items,...drafts]:items;},[items,agentDrafts]);
  const weekendSet=useMemo(()=>weekendWeeks(planEvents,placedItems),[planEvents,placedItems]);
  const showWeekend=useCallback(weekStart=>view.alwaysShowWeekend||weekendSet.has(toIsoDate(weekStart)),[view.alwaysShowWeekend,weekendSet]);
  const busyWeekend=useMemo(()=>busyWeekendDays(planEvents,placedItems),[planEvents,placedItems]);
  const busyDay=useCallback(date=>busyWeekend.has(date),[busyWeekend]);
  const [openItemId,setOpenItemId]=useState(null);
  const openItem=planItems.items.find(item=>item.id===openItemId&&!item.my_state?.hidden);
  const onItemState=user&&itemsOn?planItems.setItemState:undefined;
  const navigation = useScheduleNavigation({
    minDate: effectiveTable.minDate,
    maxDate: effectiveTable.maxDate,
    showWeekend,
    busyDay,
    today,
  });
  // Browsing an instructor's or a room's plan, or free rooms, across all plans; kept in the address for sharing.
  const [browse,setBrowseState]=useState(()=>browseFromSearch(window.location.search));
  const [wantDirectory,setWantDirectory]=useState(false);
  const setBrowse=useCallback(next=>{
    setBrowseState(next);
    try{window.history.replaceState(window.history.state,'',`${window.location.pathname}${browseSearch(window.location.search,next)}${window.location.hash}`);}
    catch{/* the address is a convenience only */}
  },[]);
  const browsing=browse.mode!=='mine';
  const browseData=useBrowse({browsing,weekStart:view.viewMode==='week'?navigation.viewedWeekStart:navigation.selectedDayWeekStart,
    wantDirectory:wantDirectory||browse.mode==='free'});
  const browsed=useMemo(()=>['teacher','room','subject'].includes(browse.mode)?browseTimetable(browseData.rows,browse):null,[browseData.rows,browse]);
  // A subject's plan narrowed to some kinds of classes (e.g. only Ćwiczenia); offered when the week has more than one kind.
  const chosenKinds=browse.mode==='subject'?browse.kinds||[]:[];
  const kindChips=browse.mode==='subject'&&browsed&&!browseData.loading&&!browseData.error&&(browsed.kinds.length>1||chosenKinds.length>0);
  const chosenLabels=browsed?.kinds.filter(kind=>chosenKinds.includes(kind.key)).map(kind=>kind.label.toLowerCase())||[];
  const shownKinds=chosenLabels.length?chosenLabels.join(' i '):'zajęcia';
  const missingKinds=chosenLabels.length?'zajęć wybranego rodzaju':'zajęć';
  const browsedSubjects=useMemo(()=>browsed?withSubjectNotes(withSubjectColors(browsed.subjects,view.subjectColors),view.subjectNotes):{},[browsed,view.subjectColors,view.subjectNotes]);
  // A subject opens in the plan of the class it was picked from (several plans: all of them), else in one's own plan.
  const currentPlan=schedule.currentSchedule;
  const browseFrom=useCallback(({teacher,room,subject,plan})=>setBrowse(teacher?{mode:'teacher',key:teacher,label:teacher}
    :subject?{mode:'subject',key:subjectKey(subject),label:subject.trim().replace(/\s+/g,' '),
      plan:plan===undefined?currentPlan||null:plan&&!plan.includes(',')?plan:null}
    :{mode:'room',key:roomKey(room),label:cleanRoom(room)}),[setBrowse,currentPlan]);
  const myPlan = useMyPlanEvents({
    scheduleName: schedule.currentSchedule,
    scopeId: user?.uid || guestId,
    enabled: Boolean(user),
    viewedWeekStart: navigation.viewedWeekStart,
    selectedDayWeekStart: navigation.selectedDayWeekStart,
  });

  const addedEvents=useMemo(()=>effectiveAddedEvents(myPlan.allAddedEvents,personal.rows,group.changes),[myPlan.allAddedEvents,personal.rows,group.changes]);
  const proposals=personal.proposals;

  // Own edits are saved at once; the toast offers to restore the previous state.
  const applyChange=async change=>{
    const undo=await personal.apply(change);
    myPlan.refresh();
    const message=change.operation==='delete'?'Przywrócono plan uczelni.':change.action==='cancel'?'Odwołano zajęcia w Twoim planie.':'Zapisano zmianę w Twoim planie.';
    setToast({message,undo:async()=>{await personal.apply(undo);myPlan.refresh();}});
  };
  const applyBatchChange=async(changes,message)=>{
    const undo=await personal.applyBatch(changes);
    myPlan.refresh();
    setToast({message,undo:async()=>{await personal.applyBatch(undo);myPlan.refresh();}});
  };
  // A starosta's change for the whole group; everyone sees it, so the toast can undo it at once.
  const applyGroupChange=async(changes,message,proposal)=>{
    const undo=await group.apply(changes,proposal);
    setToast({message,undo:async()=>{await group.apply(undo);}});
  };
  // Makeup at another group: the class joins the plan (as added classes do) with a private entry on it.
  const makeUp=async(entry,candidate)=>{
    const {added_event:added,already_added:existed}=await addEventToMyPlan({eventId:candidate.event_id,scheduleName:candidate.faculty});
    let saved;
    try{saved=await planItems.save([makeupItem(entry,candidate)]);}
    catch(failure){if(!existed&&added?.id)await myPlan.removeEvent(added.id).catch(()=>{});myPlan.refresh();throw failure;}
    myPlan.refresh();personal.refresh();
    setToast({message:`Wpisano odrobienie z grupą ${candidate.group}. Zapytaj prowadzącego o zgodę.`,undo:async()=>{
      await planItems.remove(saved.map(({id,revision})=>({id,revision})));
      if(!existed&&added?.id){await myPlan.removeEvent(added.id);personal.refresh();}
    }});
  };
  const confirmProposal=async proposal=>{
    await personal.confirmProposal(proposal);
    myPlan.refresh();
    setToast({message:'Zatwierdzono propozycję agenta.'});
  };
  const removeAddedEvent=async addedEventId=>{
    const removed=myPlan.allAddedEvents.find(event=>event.added_event_id===addedEventId);
    await myPlan.removeEvent(addedEventId);
    personal.refresh();
    setToast({message:'Usunięto dopisane zajęcia z planu.',undo:removed?.event_id?async()=>{
      await addEventToMyPlan({eventId:removed.event_id,scheduleName:schedule.currentSchedule});
      myPlan.refresh();personal.refresh();
    }:undefined});
  };

  // Cancelled classes and moved-from slots are shown faded; they are not part of the plan itself.
  const showGhosts=Boolean(user&&personalEnabled&&personal.ready);
  const ghostFaculties=useMemo(()=>[schedule.currentSchedule,...schedule.activeExternalSelections.map(item=>item.scheduleId)],
    [schedule.currentSchedule,schedule.activeExternalSelections]);
  // Classes of the shown plan a starosta cancelled or moved for the group, faded like one's own (guests see them too).
  const groupGhostItems=useMemo(()=>groupOn?groupChangeItems(group.changes,schedule.loadedTimetables[schedule.currentSchedule]?.rawRows,
    schedule.currentSchedule):[],[groupOn,group.changes,schedule.loadedTimetables,schedule.currentSchedule]);
  const groupGhosts=useCallback(weekStart=>ghostEvents(groupGhostItems,{faculties:[schedule.currentSchedule],weekStart,
    hideLectures:view.hideLectures,forGroup:true,groups:schedule.studentGroups,showAll:view.showAll}),
    [groupGhostItems,schedule.currentSchedule,view.hideLectures,schedule.studentGroups,view.showAll]);
  // Only the shown view is built (each build merges the whole plan); a day in the shown week reuses the week's events.
  const isWeekView=view.viewMode==='week';
  const sameWeek=toIsoDate(navigation.selectedDayWeekStart)===toIsoDate(navigation.viewedWeekStart);
  const weekEvents = useMemo(
    () => !isWeekView&&!sameWeek?NO_EVENTS:[
      ...mergeEvents({
        ...eventOptions,
        weekStart: navigation.viewedWeekStart,
        addedEvents,
      }),
      ...(showGhosts?ghostEvents(personal.items,{faculties:ghostFaculties,weekStart:navigation.viewedWeekStart,hideLectures:view.hideLectures}):[]),
      ...groupGhosts(navigation.viewedWeekStart),
    ],
    [isWeekView, sameWeek, eventOptions, navigation.viewedWeekStart, addedEvents, showGhosts, personal.items, ghostFaculties, view.hideLectures, groupGhosts],
  );
  const dayEvents = useMemo(
    () => isWeekView?NO_EVENTS:sameWeek?weekEvents:[
      ...mergeEvents({
        ...eventOptions,
        weekStart: navigation.selectedDayWeekStart,
        addedEvents,
      }),
      ...(showGhosts?ghostEvents(personal.items,{faculties:ghostFaculties,weekStart:navigation.selectedDayWeekStart,hideLectures:view.hideLectures}):[]),
      ...groupGhosts(navigation.selectedDayWeekStart),
    ],
    [isWeekView, sameWeek, weekEvents, eventOptions, navigation.selectedDayWeekStart, addedEvents, showGhosts, personal.items, ghostFaculties, view.hideLectures, groupGhosts],
  );
  const weekPlaced=useMemo(()=>placeItems(placedItems,navigation.viewedWeekStart,weekEvents),[placedItems,navigation.viewedWeekStart,weekEvents]);
  const dayPlaced=useMemo(()=>placeItems(placedItems,navigation.selectedDayWeekStart,dayEvents),[placedItems,navigation.selectedDayWeekStart,dayEvents]);
  const slots=useMemo(()=>makeup?makeupSlots({missed:makeup.ev,date:makeup.date,eventOptions,addedEvents}):[],[makeup,eventOptions,addedEvents]);
  // While a makeup is chosen, one's own classes are dimmed, the missed one is framed and other groups' slots are added.
  const weekShown=useMemo(()=>{
    if(!makeup)return weekPlaced;
    const viewed=toIsoDate(navigation.viewedWeekStart);
    const missedId=String(makeup.ev.event_id);
    return {strip:{},events:[
      ...weekPlaced.events.map(ev=>String(ev.event_id||'')===missedId&&!ev.ghost?{...ev,missed:true}:{...ev,dim:true}),
      ...slots.filter(slot=>toIsoDate(slot.weekStart)===viewed).map(slot=>({...slot.ev,id:`makeup-${slot.ev.event_id}`,entries:undefined,
        makeup:{clash:slot.clash,selected:makeupPick===slot.ev.event_id,
          onPick:()=>setMakeupPick(previous=>previous===slot.ev.event_id?null:slot.ev.event_id)}})),
    ]};
  },[makeup,weekPlaced,slots,makeupPick,navigation.viewedWeekStart]);
  const weekDays=useMemo(()=>showWeekend(navigation.viewedWeekStart)||weekShown.events.some(ev=>ev.day>=5&&!isDayOff(ev))
    ||Object.keys(weekShown.strip).some(day=>Number(day)>=5)?WHOLE_WEEK:WORKDAYS,[showWeekend,navigation.viewedWeekStart,weekShown]);
  const reviewCount=useMemo(()=>reviewItems(planItems.items).length,[planItems.items]);
  // The next term not done yet (shown above the plan) and the missed ones (a badge on "Terminy").
  const termSummary=useMemo(()=>{
    const {upcoming,overdue}=upcomingItems(items,today);
    const open=upcoming.filter(item=>item.my_state?.progress!=='done');
    return {next:open[0]||null,more:Math.max(0,open.length-1),overdue:overdue.length};
  },[items,today]);

  // Exams ahead: the session view in Terminy, which opens first from two weeks before the first exam.
  const session=useMemo(()=>sessionOf(items,today),[items,today]);

  usePersistSettings(
    {
      viewMode: view.viewMode,
      hideLectures: view.hideLectures,
      showAll: view.showAll,
      alwaysShowWeekend: view.alwaysShowWeekend,
      entryScope: view.entryScope,
      hiddenKinds: view.hiddenKinds,
      subjectColors: view.subjectColors,
      subjectNotes: view.subjectNotes,
      notesAssistant: view.notesAssistant,
      passedClasses: view.passedClasses,
      dimPast: view.dimPast,
      currentSchedule: schedule.currentSchedule,
      scheduleGroupSets: schedule.scheduleGroupSets,
      activeGroupSetBySchedule: schedule.activeGroupSetBySchedule,
    },
    view.ready && !settingsLoading,
  );

  // Private changes made from a class's details dialog; absent for guests.
  const startTimes=useMemo(()=>startTimeOptions(effectiveTable.rawRows).filter(Boolean),[effectiveTable.rawRows]);
  const planActions=user&&personalEnabled&&personal.ready?{
    overrideFor:id=>personal.rows.find(row=>row.event_id===id),
    apply:applyChange,
    applyBatch:applyBatchChange,
    makeUp:itemsOn&&planItems.ready?makeUp:undefined,
    // The university occurrences of the class's series in its own plan (not makeup classes of other plans).
    seriesFor:ev=>seriesMembers(schedule.loadedTimetables[ev._sourceScheduleId||schedule.currentSchedule]?.rawRows||[],ev.event_id,
      id=>personal.rows.find(row=>row.event_id===id)),
    removeAdded:removeAddedEvent,
    // Changes for the whole group: only for starostas (as for group entries); the database checks it again.
    group:groupOn&&itemsOn&&planItems.ready?{
      canChange:ev=>Boolean(ev.event_id)&&canWriteGroup(planItems.roles,facultyOf(ev,schedule.currentSchedule),classGroup(ev)),
      changeFor:id=>group.changes.find(change=>String(change.event_id)===String(id))||null,
      // The class as in the university plan (the base of a change for the group).
      rowFor:ev=>(schedule.loadedTimetables[ev._sourceScheduleId||schedule.currentSchedule]?.rawRows||[])
        .find(row=>String(row.id)===String(ev.event_id))||null,
      apply:applyGroupChange,
    }:undefined,
    startTimes,
    bounds:{min:effectiveTable.minDate,max:effectiveTable.maxDate},
    conflictsFor:(eventId,{date,start,end})=>{
      const day=(parseDate(date).getDay()+6)%7;
      return mergeEvents({...eventOptions,weekStart:getWeekStart(parseDate(date)),addedEvents})
        .filter(other=>other.day===day&&String(other.event_id||'')!==String(eventId)&&overlaps(other,{start,end}))
        .map(other=>({title:other.title||other.subj,start:other.start,end:other.end,room:other.room}));
    },
  }:undefined;
  const todayIso=toIsoDate(today);
  // Adding, editing and removing entries; each write can be undone from the toast. The server checks the roles.
  const itemActions=user&&itemsOn&&planItems.ready?{
    roles:planItems.roles,items:planItems.items,scheduleId:schedule.currentSchedule,planEvents,today:todayIso,
    show:id=>planItems.setItemState(id,{hidden:false}),
    subjectsFor:faculty=>subjectsOf((tables[faculty]||(faculty===schedule.currentSchedule?effectiveTable:null))?.schedule),
    // Every group's classes of a plan (next classes of a subject and how long they last) and the colour a subject has.
    scheduleFor:faculty=>(tables[faculty]||(faculty===schedule.currentSchedule?effectiveTable:null))?.schedule||[],
    colorOf:name=>Object.values(subjects).find(subject=>subject.name===name)?.color,
    create:async entries=>{
      const saved=await planItems.save(entries);
      setToast({message:`Dodano ${termsLabel(saved.length)}.`,undo:async()=>{await planItems.remove(saved.map(({id,revision})=>({id,revision})));}});
    },
    update:async(changes,undo)=>{
      const saved=await planItems.save(changes);
      setToast({message:changes.length>1?`Zmieniono ${termsLabel(changes.length)}.`:'Zapisano zmianę terminu.',
        undo:async()=>{await planItems.save(withRevisions(undo,saved));}});
    },
    remove:async members=>{
      const done=await planItems.remove(members.map(({id,revision})=>({id,revision})));
      setToast({message:members.length>1?`Usunięto ${termsLabel(members.length)}.`:'Usunięto termin.',undo:async()=>{await planItems.remove(done,true);}});
    },
  }:undefined;
  // A role from an invite code; the entries reload so that the new rights apply at once.
  const redeemInvite=async code=>{
    const {role}=await planItemsRequest('redeem',{method:'POST',body:{code}});
    planItems.refresh();
    return role;
  };
  const groupsFor=useCallback(faculty=>(tables[faculty]||(faculty===schedule.currentSchedule?effectiveTable:null))?.schedule||[],
    [tables,schedule.currentSchedule,effectiveTable]);
  const newDraft=()=>{
    const weekStart=toIsoDate(navigation.viewedWeekStart),inWeek=todayIso>=weekStart&&todayIso<=toIsoDate(new Date(navigation.viewedWeekStart.getFullYear(),navigation.viewedWeekStart.getMonth(),navigation.viewedWeekStart.getDate()+6));
    const start=inWeek?Math.min(Math.max(new Date().getHours()+1,8),20)*60:8*60;
    setDraft({term:slotTerm(inWeek?todayIso:weekStart,start,start),faculty:schedule.currentSchedule});
  };
  const subjects=useMemo(()=>withSubjectNotes(withSubjectColors(schedule.subjects,view.subjectColors),view.subjectNotes),[schedule.subjects,view.subjectColors,view.subjectNotes]);
  // Shows the week of the missed class with other groups' classes to choose from.
  const startMakeup=(ev,date)=>{
    setBrowse({mode:'mine'});
    setMakeup({ev,date});setMakeupPick(null);
    view.setViewMode('week');
    const weeks=Math.round((getWeekStart(date)-getWeekStart(today))/(7*24*60*60*1000));
    navigation.weekSelection.onChange?.(weeks);
    go('plan');
  };
  const confirmMakeup=planActions?async slot=>{
    const faculty=slot.ev._sourceScheduleId||schedule.currentSchedule;
    const {added_event:added,already_added:existed}=await addEventToMyPlan({eventId:slot.ev.event_id,scheduleName:faculty});
    myPlan.refresh();personal.refresh();
    setMakeup(null);setMakeupPick(null);
    setToast({message:`Wpisano odrobienie z grupą ${slot.ev.groups?.join(', ')||'inną'}. Zapytaj prowadzącego o zgodę.`,
      undo:!existed&&added?.id?async()=>{await myPlan.removeEvent(added.id);personal.refresh();}:undefined});
  }:undefined;
  const markByEvent=useMemo(()=>new Map(absences.marks.map(mark=>[String(mark.event_id),mark])),[absences.marks]);
  const summaryByKey=useMemo(()=>new Map(absenceSummary.map(entry=>[entry.key,entry])),[absenceSummary]);
  const attendance=absOn&&user&&absences.ready?{
    markFor:id=>markByEvent.get(String(id))||null,
    facultyOf:ev=>facultyOf(ev,schedule.currentSchedule),
    summaryFor:(faculty,subject)=>summaryByKey.get(absenceKey(faculty,subject))||null,
    onMark:async(ev,status)=>{
      const previous=markByEvent.get(String(ev.event_id))?.status||null;
      await absences.mark(ev.event_id,status);
      setToast({message:status==='absent'?'Zapisano nieobecność.':status==='present'?'Zapisano obecność.':'Usunięto zaznaczenie.',
        undo:async()=>{await absences.mark(ev.event_id,previous);}});
    },
    onOpenPage:()=>go('absences'),
    onMissed:(ev,date)=>startMakeup(ev,date),
  }:undefined;
  const planSubjectNames=useMemo(()=>subjectNames(schedule.subjects,effectiveTable.schedule),[schedule.subjects,effectiveTable.schedule]);
  const calendarProps = {
    subjects,
    dimPast: view.dimPast,
    planActions,
    ref: exportRef,
    // Drafts from an agent's preview are not saved yet, so they have no details to open.
    onOpenItem: item=>{if(!item.draft)setOpenItemId(item.id);},
    onItemState,
    itemActions,
    onCreateAt: itemActions?term=>setDraft({term,faculty:schedule.currentSchedule}):undefined,
    onBrowse: browseFrom,
    attendance,
  };
  const termsOn=itemsOn&&planItems.available;
  // Another plan is only looked at: no private changes, entries or new terms there.
  const browseProps={subjects:browsedSubjects,dimPast:view.dimPast,ref:exportRef,onBrowse:browseFrom,
    events:browsed?.schedule||[]};
  const browseDays=view.alwaysShowWeekend||browseProps.events.some(ev=>ev.day>=5)?WHOLE_WEEK:WORKDAYS;
  const shownEvent=shownItem&&dialogEventFromItem(shownItem);

  const chatEnabled=process.env.REACT_APP_ENABLE_AI_CHAT!=="false";
  // A section that is not available here (an old link) falls back to the plan.
  const pages=['today','plan',...(termsOn?['terms']:[]),...(absOn?['absences']:[]),'settings'];
  const shownPage=pages.includes(page)?page:'today';
  useEffect(()=>{if(page!==shownPage)go(shownPage,'',{replace:true});},[page,shownPage,go]);
  // An old shared link to a browsed plan ("/?prowadzacy=…", from when the plan was the home page) still opens the plan.
  const openedBrowsing=useRef(browsing);
  useEffect(()=>{if(openedBrowsing.current&&page==='today')go('plan','',{replace:true});openedBrowsing.current=false;},[page,go]);
  // "Dziś": the classes of this week and the next (the next class may be after a weekend), with their entries.
  const [todayDetails,setTodayDetails]=useState(null);
  const todayDays=useMemo(()=>{
    if(shownPage!=='today')return [];
    const first=getWeekStart(today);
    return [first,plusDays(first,7)].flatMap(weekStart=>{
      const placed=placeItems(items,weekStart,mergeEvents({...eventOptions,weekStart,addedEvents})).events;
      return Array.from({length:7},(_,day)=>({date:plusDays(weekStart,day),classes:classesOn(placed,day)}));
    });
  },[shownPage,today,items,eventOptions,addedEvents]);
  // A day in the plan's day view (e.g. to mark an absence there).
  const showPlanDay=(date,shown={mode:'mine'})=>{
    setBrowse(shown);
    view.setViewMode('day');
    const weeks=Math.round((getWeekStart(date)-getWeekStart(today))/(7*24*60*60*1000));
    navigation.daySelection.onChange?.(`${weeks}:${dayIndexOf(date)}`);
    go('plan');
  };
  const openSearch=useCallback(()=>{setWantDirectory(true);setSearchOpen(true);},[]);
  const openAssistant=chatEnabled?()=>setChatOpen(true):undefined;
  const exportPng=()=>{setPngPending(true);go('plan');};
  useEffect(()=>{
    if(!pngPending||shownPage!=='plan')return undefined;
    const frame=requestAnimationFrame(()=>{
      setPngPending(false);
      exportPlanPng(exportRef.current,pngFileName({viewMode:view.viewMode,viewedWeekRange:navigation.weekNavigation.viewedWeekRange,
        selection:navigation.daySelection.selection,combinedOptions:navigation.daySelection.options})).catch(()=>{});
    });
    return ()=>cancelAnimationFrame(frame);
  },[pngPending,shownPage,view.viewMode,navigation.weekNavigation.viewedWeekRange,navigation.daySelection]);
  // Phones get the week/day arrows in a bar above the tabs (trial, 29.12); wide screens keep them in the header.
  const phone=useMediaQuery('(max-width: 1023px)');
  // Swiping the plan sideways changes the week (or the day): the arrows are at the top, out of the thumb's reach.
  const weekMode=view.viewMode==='week';
  const swipeRef=useSwipeNavigation({enabled:shownPage==='plan'&&browse.mode!=='free',
    onPrev:weekMode?navigation.weekNavigation.onPrevWeek:navigation.dayNavigation.onPrevDay,
    onNext:weekMode?navigation.weekNavigation.onNextWeek:navigation.dayNavigation.onNextDay,
    canPrev:weekMode?navigation.weekNavigation.canGoPrevWeek:navigation.dayNavigation.canGoPrevDay,
    canNext:weekMode?navigation.weekNavigation.canGoNextWeek:navigation.dayNavigation.canGoNextDay});
  // Page fade on a tab change; the plan slides in from the side the week or day came from.
  const mainRef=useRef(null);
  usePageTransition(mainRef,`${shownPage}/${sub}`);
  const dayIndex=weekMode?0:parseDaySelection(navigation.daySelection.selection,(today.getDay()+6)%7).dayIndex;
  const planPosition=weekMode?navigation.viewedWeekStart?.getTime?.():navigation.selectedDayWeekStart?.getTime?.()+dayIndex*864e5;
  useSlideOnChange(swipeRef,planPosition,`${view.viewMode}:${browse.mode}:${browse.key||''}:${shownPage}`);
  const groupsLabel=[schedule.currentSchedule,schedule.activeGroupSetName].filter(Boolean).join(' · ');
  const refreshAll=async()=>{
    await schedule.handleRefreshSchedule();
    myPlan.refresh();
    personal.refresh();
    group.refresh();
    planItems.refresh();
  };
  const myPlanEntry=user&&personalEnabled&&personal.ready?{count:personal.items.length,proposals:proposals.length,onOpen:()=>go('settings','zmiany')}:undefined;

  return (
    <div className={`app-shell ${chatOpen?"is-chatting":""}`}>
      <AppNav page={shownPage} onGo={target=>go(target,target==='terms'&&session.active?'sesja':'')} pages={pages} onSearch={openSearch} onAssistant={openAssistant}
        badges={{terms:{count:termSummary.overdue,tone:'alert',label:`Zaległe terminy: ${termSummary.overdue}`},
          absences:{count:atRisk(absenceSummary).length,tone:'alert',label:`Przedmioty z wykorzystanym limitem: ${atRisk(absenceSummary).length}`},
          settings:{count:proposals.length,tone:'alert',label:`Zmiany do zatwierdzenia: ${proposals.length}`}}}/>
      <main ref={mainRef} className={`app-main ${makeup&&shownPage==='plan'?'is-makeup':''} ${phone&&shownPage==='plan'?'has-date-bar':''}`}>
      {shownPage==='today'&&<TodayPage today={today} days={todayDays} subjects={subjects} items={items} groupsLabel={groupsLabel}
        hasPlan={Boolean(schedule.currentSchedule)} loading={schedule.isPlanPending} risky={absOn&&user?absenceSummary.filter(entry=>['near','at','over'].includes(entry.level)):[]}
        attendance={attendance} onOpenEvent={(ev,date)=>setTodayDetails({ev,date})} onBrowse={target=>{browseFrom(target);go('plan');}}
        onFreeRooms={()=>showPlanDay(today,{mode:'free'})}
        onOpenItem={item=>setOpenItemId(item.id)} onOpenTerms={termsOn?()=>go('terms'):undefined} onOpenSession={termsOn?()=>go('terms','sesja'):undefined}
        onOpenAbsences={absOn?()=>go('absences'):undefined} onShowDay={()=>showPlanDay(today)} onAssistant={openAssistant}
        onMarkDay={attendance?async list=>{
          for(const ev of list)await absences.mark(ev.event_id,'present');
          setToast({message:list.length===1?'Zapisano obecność.':`Zapisano obecność na ${list.length} zajęciach.`,
            undo:async()=>{for(const ev of list)await absences.mark(ev.event_id,null);}});
        }:undefined}
        onAskNotes={chatEnabled&&view.notesAssistant?.use?name=>{
          setChatPrompt(`Co jest w moich notatkach z przedmiotu ${name}? Podsumuj najważniejsze rzeczy na najbliższe zajęcia.`);
          setChatOpen(true);
        }:undefined}
        onSetup={()=>go('settings','plan')}/>}
      {todayDetails&&shownPage==='today'&&<EventDetailsDialog ev={todayDetails.ev} subjects={subjects} date={todayDetails.date}
        onClose={()=>setTodayDetails(null)} planActions={planActions} onItemState={onItemState} itemActions={itemActions}
        onBrowse={target=>{setTodayDetails(null);browseFrom(target);go('plan');}} attendance={attendance}/>}
      {shownPage==='plan'&&<>
      <PlanHeader
        title={browsing?(browse.mode==='free'?'Wolne sale':browse.label||BROWSE_MODES[browse.mode]):'Plan zajęć'}
        subtitle={browsing?null:groupsLabel}
        onSubtitle={()=>go('settings','plan')}
        viewMode={view.viewMode}
        onViewMode={view.setViewMode}
        weekNavigation={navigation.weekNavigation}
        weekSelection={navigation.weekSelection}
        dayNavigation={navigation.dayNavigation}
        daySelection={navigation.daySelection}
        onSearch={openSearch}
        onAssistant={openAssistant}
        nextTerm={!browsing&&termsOn&&termSummary.next?{item:termSummary.next,more:termSummary.more,onOpen:()=>go('terms')}:null}
        today={today}
        dateBar={phone}
      />
      {itemsOn&&planItems.error&&<section className="mb-2 text-sm"><p role="alert">Kolokwia i terminy są chwilowo niedostępne. ({planItems.error}){' '}
        <button onClick={planItems.refresh} className="underline">Spróbuj ponownie</button></p></section>}
      {user&&personalEnabled&&<section className="mb-4 text-sm empty:hidden">
        {!personal.ready&&!personal.error&&<p role="status">Sprawdzanie prywatnych zmian…</p>}
        {/* The university plan stays visible; only private changes, edits and ICS export wait for the API. */}
        {!personal.ready&&personal.error&&<p role="alert">
          Twoje prywatne zmiany są chwilowo niedostępne — widzisz plan uczelni bez nich. ({personal.error}){' '}
          <button onClick={personal.refresh} className="underline">Spróbuj ponownie</button>
        </p>}
        {/* "Mój plan" lives in the settings; here only while an agent's changes wait for approval. */}
        {personal.ready&&proposals.length>0&&<button type="button" className="plan-panel-trigger" onClick={()=>go('settings','zmiany')}>
          Mój plan{personal.items.length>0&&<span className="plan-panel-count">{personal.items.length}</span>}
          {proposals.length>0&&<span className="plan-panel-count plan-panel-count-attention">{proposals.length} do zatwierdzenia</span>}
        </button>}
      </section>}
      {browsing&&<section className="browse-banner" aria-live="polite">
        <p><span>{browse.mode==='free'?'Wolne sale':`Plan: ${BROWSE_MODES[browse.mode].toLowerCase()}`}</span>
          {browse.label&&<strong>{browse.label}</strong>}
          {browsed&&!browseData.loading&&!browseData.error&&<small>{browse.plan
            ?(browsed.schedule.length?`${shownKinds} z planu ${browse.plan}`:`brak ${missingKinds} w tym tygodniu w planie ${browse.plan}`)
            :(browsed.schedule.length?`${shownKinds} ze wszystkich planów`:`brak ${missingKinds} w tym tygodniu we wszystkich planach`)}</small>}
        </p>
        {browse.mode==='subject'&&(browse.plan||schedule.currentSchedule)&&<label className="browse-all-plans">
          <input type="checkbox" checked={!browse.plan} onChange={event=>setBrowse({...browse,plan:event.target.checked?null:schedule.currentSchedule||browse.plan})}/>
          Wszystkie plany
        </label>}
        <span className="browse-banner-actions">
          <button type="button" onClick={openSearch}>Zmień</button>
          <button type="button" className="is-primary" onClick={()=>setBrowse({mode:'mine'})} aria-label="Wróć do mojego planu">Mój plan</button>
        </span>
        {kindChips&&<div className="browse-kinds" role="group" aria-label="Rodzaj zajęć">
          <span>Rodzaj:</span>
          <button type="button" aria-pressed={!chosenKinds.length} onClick={()=>setBrowse({...browse,kinds:[]})}>Wszystkie</button>
          {browsed.kinds.map(kind=><button key={kind.key} type="button" aria-pressed={chosenKinds.includes(kind.key)} data-kind={kind.key}
            aria-label={`${kind.label}, ${kind.count} w tym tygodniu`}
            onClick={()=>setBrowse({...browse,kinds:chosenKinds.includes(kind.key)?chosenKinds.filter(key=>key!==kind.key):[...chosenKinds,kind.key]})}>
            {kind.label}<small>{kind.count}</small>
          </button>)}
        </div>}
        {browsed&&browseData.loading&&<p role="status">Wczytywanie zajęć wszystkich planów…</p>}
        {browsed&&browseData.error&&<p role="alert">{browseData.error} <button type="button" className="underline" onClick={browseData.retry}>Spróbuj ponownie</button></p>}
      </section>}
      <div ref={swipeRef} className="plan-swipe">
      {schedule.isPlanPending&&browse.mode==='mine'&&<PlanSkeleton days={view.viewMode==='week'?5:1}/>}
      {browse.mode==='free'?(
        <FreeRoomsView key={toIsoDate(view.viewMode==='week'?navigation.viewedWeekStart:navigation.selectedDayWeekStart)}
          rows={browseData.rows} rooms={browseData.directory?.rooms} loading={browseData.loading} error={browseData.error} onRetry={browseData.retry}
          weekStart={view.viewMode==='week'?navigation.viewedWeekStart:navigation.selectedDayWeekStart}
          initialDay={view.viewMode==='day'?parseDaySelection(navigation.daySelection.selection,(today.getDay()+6)%7).dayIndex
            :toIsoDate(getWeekStart(today))===toIsoDate(navigation.viewedWeekStart)?(today.getDay()+6)%7:0}
          onOpenRoom={room=>setBrowse({mode:'room',key:room.key,label:room.label})} onBrowse={browseFrom}/>
      ):browsing?(view.viewMode==='week'?(
        <WeekView {...browseProps} days={browseDays} viewedWeekStart={navigation.viewedWeekStart}/>
      ):(
        <DayView {...browseProps} key={navigation.daySelection.selection} weekStart={navigation.selectedDayWeekStart}
          selection={navigation.daySelection.selection}/>
      )):view.viewMode === "week" ? (
        <WeekView
          {...calendarProps}
          events={weekShown.events}
          strip={weekShown.strip}
          days={weekDays}
          viewedWeekStart={navigation.viewedWeekStart}
        />
      ) : (
        <DayView
          {...calendarProps}
          key={navigation.daySelection.selection}
          events={dayPlaced.events}
          strip={dayPlaced.strip}
          weekStart={navigation.selectedDayWeekStart}
          selection={navigation.daySelection.selection}
        />
      )}
      </div>
      </>}
      {phone&&shownPage==='plan'&&browse.mode!=='free'&&!makeup&&<PlanDateBar viewMode={view.viewMode} onViewMode={view.setViewMode}
        weekNavigation={navigation.weekNavigation} dayNavigation={navigation.dayNavigation}/>}
      {makeup&&shownPage==='plan'&&!browsing&&<MakeupPanel missed={makeup.ev} date={makeup.date} slots={slots} selected={makeupPick}
        viewedWeekStart={navigation.viewedWeekStart}
        onShowWeek={weekStart=>navigation.weekSelection.onChange?.(Math.round((weekStart-getWeekStart(today))/(7*24*60*60*1000)))}
        onClose={()=>{setMakeup(null);setMakeupPick(null);}}
        onConfirm={confirmMakeup}
        onManual={itemActions?()=>{
          const start=Number(makeup.ev.start.slice(0,2))*60+Number(makeup.ev.start.slice(3,5));
          const end=Number(makeup.ev.end.slice(0,2))*60+Number(makeup.ev.end.slice(3,5));
          setDraft({term:slotTerm(toIsoDate(makeup.date),start,end),faculty:makeup.ev._sourceScheduleId||schedule.currentSchedule});
          setMakeup(null);setMakeupPick(null);
        }:undefined}
        onAsk={chatEnabled?()=>{
          setChatPrompt(`Znajdź mi odrobienie: ${makeup.ev.title} (${makeup.ev.type||'zajęcia'}), opuszczone ${makeup.date.toLocaleDateString('pl-PL')} o ${makeup.ev.start}.`);
          setChatOpen(true);
        }:undefined}/>}
      {/* Panel starosty and "Moje zmiany w planie" are subpages now (Terminy › starosta, Ustawienia › zmiany). */}
      {shownPage==='terms'&&sub==='starosta'&&itemActions&&planItems.roles.length>0?<StarostaPanel asPage roles={planItems.roles}
        items={planItems.items} scheduleId={schedule.currentSchedule} timetableOptions={schedule.timetableOptions} groupsFor={groupsFor}
        onChanged={planItems.refresh} onClose={()=>go('terms')} onOpenItem={item=>setOpenItemId(item.id)}/>
      :shownPage==='terms'&&sub==='sesja'&&termsOn?<div className="page terms-page">
        <header className="page-header"><h1>Terminy</h1><TermsTabs shown="sesja" onShow={next=>go('terms',next)}/></header>
        <SessionView session={session} items={items} events={planEvents} today={today} subjectNotes={view.subjectNotes}
          passed={view.passedClasses} onPassed={user&&view.setPassedClasses?(key,on)=>view.setPassedClasses(prev=>{
            const {[key]:_previous,...rest}=prev||{};
            return on?{...rest,[key]:true}:rest;
          }):undefined}
          onOpen={item=>setOpenItemId(item.id)} onAdd={itemActions?newDraft:undefined} onAddNotes={()=>go('settings','notatki')}
          onAskNotes={chatEnabled&&view.notesAssistant?.use?name=>{
            setChatPrompt(`Zrób mi powtórkę do egzaminu z przedmiotu ${name} na podstawie moich notatek: najważniejsze zagadnienia i kilka pytań sprawdzających.`);
            setChatOpen(true);
          }:undefined}/>
      </div>
      :shownPage==='terms'&&<TermsPage onTab={next=>go('terms',next)} items={items} hidden={hiddenItems} today={today} available={termsOn}
        onOpen={item=>setOpenItemId(item.id)} onState={onItemState} onShow={onItemState&&(id=>onItemState(id,{hidden:false}))}
        onAdd={itemActions?newDraft:undefined} error={planItems.error} onRetry={planItems.refresh}
        starosta={itemActions&&planItems.roles.length>0?{count:reviewCount,onOpen:()=>go('terms','starosta')}:undefined}/>}
      {shownPage==='absences'&&<AbsencesPage summary={absenceSummary} ready={absences.ready} error={absences.error} onRetry={absences.refresh}
        signedIn={Boolean(user)} onSaveLimit={absences.setLimit}
        canSuggest={(faculty,groupName)=>canWriteGroup(planItems.roles,faculty,groupName)}
        onUnmark={mark=>absences.mark(mark.event_id,null)}/>}
      {shownPage==='settings'&&sub==='zmiany'&&planActions?<MyPlanPanel asPage items={personal.items} proposals={proposals}
        today={todayIso} onClose={()=>go('settings')} onApply={applyChange} onRemoveAdded={removeAddedEvent}
        onConfirmProposal={confirmProposal} onDismissProposal={personal.rejectProposal} onShow={item=>setShownItem(item)}/>
      :shownPage==='settings'&&<Suspense fallback={<PageSkeleton label="Wczytywanie ustawień…"/>}><SettingsPage
        sub={sub}
        onSub={next=>go('settings',next)}
        onRefresh={refreshAll}
        scheduleState={{
          timetableOptions: schedule.timetableOptions,
          timetableOptionsMessage: schedule.timetableOptionsMessage,
          timetableDataSourceLabel: schedule.timetableDataSourceLabel,
          currentSchedule: schedule.currentSchedule,
          onScheduleChange: schedule.handleScheduleChange,
          isScheduleLoading: schedule.isScheduleLoading,
          isScheduleRefreshing: schedule.isScheduleRefreshing,
        }}
        groupSetState={{
          activeGroupSetId: schedule.activeGroupSetId,
          activeGroupSetName: schedule.activeGroupSetName,
          groupSetOptions: schedule.groupSetOptions,
          onGroupSetChange: schedule.handleGroupSetChange,
          onCreateGroupSet: schedule.handleCreateGroupSet,
          onRenameActiveGroupSet: schedule.handleRenameActiveGroupSet,
          onDeleteActiveGroupSet: schedule.handleDeleteActiveGroupSet,
          externalSelections: schedule.activeExternalSelections,
          loadedTimetables: tables,
          onAddExternalSelection: schedule.handleAddExternalSelection,
          onUpdateExternalSelection: schedule.handleUpdateExternalSelection,
          onRemoveExternalSelection: schedule.handleRemoveExternalSelection,
        }}
        viewState={{
          hideLectures: view.hideLectures,
          onToggleHideLectures: ()=>view.setHideLectures(prev=>!prev),
          showAll: view.showAll,
          onToggleShowAll: ()=>view.setShowAll(prev=>!prev),
          alwaysShowWeekend: view.alwaysShowWeekend,
          onToggleAlwaysShowWeekend: view.setAlwaysShowWeekend&&(()=>view.setAlwaysShowWeekend(prev=>!prev)),
          dimPast: view.dimPast,
          onToggleDimPast: view.setDimPast&&(()=>view.setDimPast(prev=>!prev)),
          subjectColors: view.setSubjectColors?{
            names: planSubjectNames||[],
            chosen: view.subjectColors||{},
            onChoose: (name,color)=>view.setSubjectColors(prev=>{
              const {[name]:_previous,...rest}=prev||{};
              return color?{...rest,[name]:color}:rest;
            }),
          }:undefined,
          subjectNotes: view.setSubjectNotes?{
            names: planSubjectNames||[],
            chosen: view.subjectNotes||{},
            onChoose: (name,target)=>view.setSubjectNotes(prev=>{
              const {[name]:_previous,...rest}=prev||{};
              return target?{...rest,[name]:target}:rest;
            }),
            // Only the person's own Odysseus reads notes; with OpenAI through this app there is nothing to turn on.
            ...(process.env.REACT_APP_PERSONAL_SCHEDULE==='true'?{assistant:view.notesAssistant,onAssistant:view.setNotesAssistant}:{}),
          }:undefined,
          entryFilter: itemsOn?{
            scope: view.entryScope,
            hiddenKinds: view.hiddenKinds,
            onScope: view.setEntryScope,
            onToggleKind: kind=>view.setHiddenKinds(prev=>prev.includes(kind)?prev.filter(value=>value!==kind):[...prev,kind]),
          }:undefined,
          onRedeemInvite: user&&itemsOn?redeemInvite:undefined,
          entryReminders: planReminders.reminders?{reminders:planReminders.reminders,custom:planReminders.custom,onSave:planReminders.save}:undefined,
          myPlan: myPlanEntry,
          notifications,
        }}
        filterState={{
          schedule: effectiveTable.schedule,
          studentGroups: schedule.studentGroups,
          groupConfigs: schedule.groupConfigs,
          onGroupChange: schedule.handleGroupChange,
        }}
        exportState={{ addedEvents, personalReady:personal.ready, planItems:items, reminders:planReminders.reminders, onExportPng:exportPng }}
      /></Suspense>}
      </main>
      {chatEnabled&&<ChatDock open={chatOpen} onClose={closeChat} prompt={chatPrompt} onPromptUsed={()=>setChatPrompt(null)} chatState={{
          scheduleName: schedule.currentSchedule,
          selectedGroups: schedule.studentGroups,
          notes: view.notesAssistant?.use?{cloud:Boolean(view.notesAssistant.cloud),links:notesForAgent(view.subjectNotes)}:null,
          externalSelections: schedule.activeExternalSelections.map(item=>({
            faculty:item.scheduleId,groups:{[item.groupType]:item.groupValue},
            subject:item.subjectKey?tables[item.scheduleId]?.subjects?.[item.subjectKey]?.name:null,
          })),
          onMyPlanChanged: myPlan.refresh,
          onOptimisticAdd: myPlan.optimisticAdd,
          onOptimisticAddConfirmed: myPlan.confirmAdd,
          onOptimisticAddFailed: myPlan.rollbackAdd,
          // Agent previews are stored server-side; reload so they survive a page refresh.
          onProposal: personal.refresh,
          // Kolokwia and deadlines from the agent: saved only from its preview, exactly as prepared.
          entriesEnabled: Boolean(user&&itemsOn),
          onDrafts: setDrafts,
          // Changes for the whole group prepared by the agent (admin: any plan and group), saved like a change by hand.
          onConfirmGroupChanges: groupOn&&user?async proposal=>applyGroupChange(proposal.changes,
            proposal.changes.length===1?'Zapisano zmianę dla grupy.':`Zapisano zmiany dla grupy (${proposal.changes.length}).`,proposal):undefined,
          // Absence marks and limits prepared by the agent, saved exactly as previewed.
          onConfirmAbsences: user?async proposal=>{
            const data=await planItemsRequest('absences-confirm-agent',{method:'POST',body:{proposal}});
            absences.refresh();
            return data;
          }:undefined,
          onConfirmEntries: async body=>{
            const data=await planItemsRequest('confirm-agent',{method:'POST',body});
            planItems.refresh();
            return data;
          },
        }}/>}
      <SearchSheet open={searchOpen} onClose={()=>setSearchOpen(false)} browse={browse}
        onBrowse={next=>{setBrowse(next);go('plan');}} directory={browseData.directory} directoryError={browseData.directoryError}
        currentPlan={schedule.currentSchedule}/>
      {shownEvent&&planActions&&<EventDetailsDialog ev={shownEvent} subjects={subjects} date={parseDate((shownItem.current||shownItem.original).date)}
        onClose={()=>setShownItem(null)} planActions={planActions}/>}
      {openItem&&<PlanItemDialog key={openItem.id} item={openItem} onClose={()=>setOpenItemId(null)} onState={onItemState} actions={itemActions}/>}
      {draft&&itemActions&&<PlanItemDialog draft={draft} onClose={()=>setDraft(null)} actions={itemActions}/>}
      <UndoToast toast={toast} onDismiss={dismissToast}/>
    </div>
  );
}

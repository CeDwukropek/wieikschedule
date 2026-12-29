import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Clock, MapPin, UserRound, CalendarPlus, NotebookText } from 'lucide-react';
import { splitTeacherDisplay } from '../logic/teacherDisplay';
import { eventSubject } from './EventCard';
import ClassPlanActions from '../../my-plan/ClassPlanActions';
import PlanItemSummary from '../../plan-items/PlanItemSummary';
import PlanItemForm from '../../plan-items/PlanItemForm';
import MakeupOptions from '../../plan-items/MakeupOptions';
import AttendanceControls from '../../absences/AttendanceControls';
import { timeToMinutes } from '../../../utils/time';

const isoDate = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export default function EventDetailsDialog({ ev, subjects, date, onClose, planActions, onItemState, itemActions, onBrowse, attendance }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  // Adding a kolokwium or deadline on this class, or editing one of its entries, replaces the actions below.
  const [entryForm, setEntryForm] = useState(null);
  // While a private change is edited, its date, hours, room and instructor are fields of the change instead.
  const [changing, setChanging] = useState(false);
  // Group entries on this class (also when the person moved or cancelled it, or hid the entry).
  const classEntries = (itemActions?.items || []).filter(item => item.scope === 'group' && item.timing === 'class'
    && ev.event_id && String(item.event_id) === String(ev.event_id));
  const addEntry = itemActions && ev.event_id && !ev.ghost ? () => setEntryForm({ type: 'class', ev, date: isoDate(date) }) : undefined;
  const changedHere = Boolean(ev.ghost || planActions?.overrideFor?.(ev.event_id));
  const subject = eventSubject(ev, subjects);
  const teachers = splitTeacherDisplay(ev.teacher);
  // The occurrence as shown, i.e. the university plan with the person's changes applied.
  const current = { date: isoDate(date), start_time: `${ev.start}:00`, duration_min: timeToMinutes(ev.end) - timeToMinutes(ev.start),
    room: ev.room || '', instructor: ev.teacher || '' };

  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof node.showModal === 'function') node.showModal();
    else node.setAttribute('open', '');
    return () => {
      if (typeof node.close === 'function') node.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);


  return createPortal(
    <dialog ref={dialog} className="event-details-dialog" aria-labelledby={titleId} aria-modal="true"
      onCancel={event => {event.preventDefault();if (!busy) onClose();}}
      onClick={event => {if (event.target === event.currentTarget && !busy) onClose();}}>
      <section className="event-details-content">
        <div className="sheet-grip" aria-hidden="true" />
        <header className="event-details-header">
          <span className={`event-details-swatch ${subject.color?.startsWith('#') ? '' : subject.color || ''}`}
            style={subject.color?.startsWith('#') ? { background: subject.color } : undefined} aria-hidden="true" />
          <div className="event-details-heading">
            {ev.ghost && <p className="event-details-eyebrow">Oryginalny termin uczelni</p>}
            {/* The subject's name opens all its classes across groups. */}
            <h2 id={titleId}>{onBrowse && (ev.title || subject.name) ? <button type="button" className="event-details-title-link"
              title="Pokaż wszystkie zajęcia z przedmiotu" aria-describedby={`${titleId}-hint`}
              onClick={() => { onClose(); onBrowse({ subject: ev.title || subject.name, plan: ev.plan || ev._sourceScheduleId }); }}>{subject.name}</button>
              : subject.name}</h2>
            {onBrowse && <span id={`${titleId}-hint`} hidden>Pokaż wszystkie zajęcia z przedmiotu</span>}
            <p className="event-details-subline">{[ev.type, ev.groups?.length ? ev.groups.join(', ') : 'Wszystkie grupy', ev.plan && `Plan ${ev.plan}`]
              .filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className="event-details-close" aria-label="Zamknij szczegóły zajęć" disabled={busy} onClick={onClose}><X size={20}/></button>
        </header>
        {(ev.origin === 'added' || ev.ghost || ev.personal_override || ev.group_override || ev._isExternal) && <div className="event-details-badges">
          {ev.origin === 'added' && <span className="event-details-personal">Odrobienie</span>}
          {ev.ghost === 'cancelled' && <span className="event-details-ghost">{ev.ghostFor === 'group' ? 'Odwołane dla grupy' : 'Odwołane u mnie'}</span>}
          {ev.ghost === 'moved-from' && <span className="event-details-ghost">{ev.ghostFor === 'group' ? 'Przeniesione dla grupy' : 'Przeniesione'}</span>}
          {ev.group_override && !ev.ghost && <span className="event-details-personal">Zmienione dla grupy</span>}
          {ev.personal_override && !ev.ghost && <span className="event-details-personal">Zmienione u mnie</span>}
          {ev._isExternal && <span>Plan {ev._sourceScheduleId}</span>}
        </div>}
        {!changing && <dl className="event-details-tiles">
          <div><dt><Clock size={15} aria-hidden="true"/>{date.toLocaleDateString('pl-PL', {weekday:'short',day:'numeric',month:'numeric'})}</dt>
            <dd className="event-details-tile-main" aria-label={`${date.toLocaleDateString('pl-PL', {weekday:'long',day:'numeric',month:'long',year:'numeric'})}, ${ev.start}–${ev.end}`}>{ev.start}–{ev.end}</dd></div>
          {/* A room or an instructor opens their plan across all plans. */}
          <div><dt><MapPin size={15} aria-hidden="true"/>Sala</dt>
            <dd className="event-details-tile-main">{ev.room ? (onBrowse ? <button type="button" className="event-details-browse"
              onClick={() => { onClose(); onBrowse({ room: ev.room }); }} aria-label={`Sala ${ev.room}: pokaż plan sali`}>{ev.room}</button> : ev.room) : 'Nie podano'}</dd></div>
        </dl>}
        {!changing && <dl className="event-details-list">
          <div><dt title="Prowadzący"><UserRound size={17} aria-hidden="true"/><span className="sr-only">Prowadzący</span></dt><dd>{teachers.length ? teachers.map(teacher => onBrowse
            ? <button key={teacher} type="button" className="event-details-browse" onClick={() => { onClose(); onBrowse({ teacher }); }}
              aria-label={`${teacher}: pokaż plan prowadzącego`}>{teacher}</button>
            : <span key={teacher}>{teacher}</span>) : 'Nie podano'}</dd></div>
          {/* The person's own notes for this subject (set in Ustawienia → Notatki przedmiotów). */}
          {subject.notes && <div><dt title="Notatki"><NotebookText size={17} aria-hidden="true"/><span className="sr-only">Notatki</span></dt>
            <dd>{subject.notes.url
              ? <a className="event-details-browse" href={subject.notes.url} target="_blank" rel="noopener noreferrer">Otwórz notatki</a>
              : <span title="Asystent może je czytać w Twoim Odysseusie">Notatki w Odysseusie: {subject.notes.folder}</span>}</dd></div>}
        </dl>}
        {entryForm ? <section className="event-details-actions" aria-label={entryForm.type === 'edit' ? 'Edycja terminu' : 'Nowy termin na tych zajęciach'}>
          <h3 className="plan-item-form-title">{entryForm.type === 'edit' ? `Edycja: ${entryForm.item.title}` : 'Nowy termin'}</h3>
          <PlanItemForm source={entryForm} actions={itemActions} onDone={() => setEntryForm(null)} onCancel={() => setEntryForm(null)}/>
        </section> : <>
          {ev.entries?.some(item => !item.draft) && <section className="event-details-entries" aria-label="Terminy na tych zajęciach">
            <h3>Na tych zajęciach</h3>
            {ev.entries.filter(item => !item.draft).map(item => <PlanItemSummary key={item.id} item={item} onState={onItemState} actions={itemActions}
              onEdit={entry => setEntryForm({ type: 'edit', item: entry })}/>)}
          </section>}
          <AttendanceControls ev={ev} date={date} attendance={attendance} onClose={onClose}/>
          {/* With private changes available, adding sits among the class's actions; otherwise on its own. */}
          {addEntry && !(planActions && ev.event_id) && <button type="button" className="event-details-add-entry" onClick={addEntry}>
            <CalendarPlus size={16}/>Dodaj kolokwium lub termin</button>}
          {planActions && ev.event_id && <ClassPlanActions ev={ev} current={current} planActions={planActions} onDone={onClose} onBusyChange={setBusy}
            onEditingChange={setChanging} onAddEntry={addEntry}
            entries={classEntries}/>}
          {planActions?.makeUp && classEntries.length > 0 && changedHere && <MakeupOptions entries={classEntries} items={itemActions.items}
            onMakeUp={planActions.makeUp}/>}
        </>}
      </section>
    </dialog>, document.body,
  );
}

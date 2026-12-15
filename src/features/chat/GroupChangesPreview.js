import { useState } from 'react';
import { Check, Users } from 'lucide-react';
import { describeSlot } from '../my-plan/planEditing';

const ACTIONS = { cancel: 'Odwołanie', modify: 'Zmiana', restore: 'Przywrócenie' };

// The agent's preview of changes for everyone who has the classes (an admin's or a starosta's). Saved for the whole
// group only by the button, through the same endpoint as a change made by hand; the database checks the role and
// that nobody changed the classes since the preview was made.
export default function GroupChangesPreview({ proposal, onConfirm }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  const count = proposal.items.length;
  const confirm = async () => {
    setBusy(true); setError('');
    try { await onConfirm(proposal); setSaved(true); }
    catch (failure) { setError(failure.message || 'Nie udało się zapisać zmian dla grupy.'); }
    finally { setBusy(false); }
  };
  return <div className="plan-preview" role="group" aria-label={`Podgląd zmian dla grupy (${count})`}>
    <p className="plan-preview-title"><Users size={14} aria-hidden="true"/> Zmiany dla całej grupy</p>
    <ul>{proposal.items.map(item => <li key={item.event_id}>
      <span className="plan-preview-text">
        <span className="plan-item-meta"><span>{ACTIONS[item.action]}</span><span>{item.group ? `Grupa ${item.group}` : 'Wszystkie grupy'}</span>
          {item.faculty && <span>{item.faculty}</span>}</span>
        <strong>{item.subject}{item.type ? ` · ${item.type}` : ''}</strong>
        <span>{item.action === 'modify'
          ? `${describeSlot(item.before || item.original)} → ${describeSlot(item.after)}`
          : describeSlot(item.before || item.original)}</span>
        {item.reason && <span>Notatka: {item.reason}</span>}
      </span>
    </li>)}</ul>
    {saved ? <p className="plan-preview-done" role="status"><Check size={14} aria-hidden="true"/>{count === 1 ? 'Zapisano zmianę dla grupy.' : `Zapisano zmiany dla grupy (${count}).`}</p>
      : onConfirm ? <div className="plan-preview-footer">
        <button type="button" disabled={busy} onClick={confirm}>{busy ? 'Zapisywanie…' : `Zatwierdź dla grupy (${count})`}</button>
      </div> : <p className="plan-preview-warning">Zmiany dla grup są w tej wersji aplikacji wyłączone.</p>}
    {error && <p role="alert" className="plan-preview-error">{error}</p>}
  </div>;
}

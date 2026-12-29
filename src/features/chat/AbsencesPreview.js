import { useState } from 'react';
import { Check, UserX } from 'lucide-react';

const STATUS = { absent: 'Nie byłem', present: 'Byłem' };
const limitText = max => (max === null ? 'bez limitu' : `maks. ${max}`);

// The agent's preview of absence marks and limits. Saved only by the button, exactly as the tool prepared it, through
// the same functions as "Byłem / Nie byłem" and the limit sheet.
export default function AbsencesPreview({ proposal, onConfirm }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  const count = proposal.marks.length + proposal.limits.length;
  const confirm = async () => {
    setBusy(true); setError('');
    try { await onConfirm(proposal); setSaved(true); }
    catch (failure) { setError(failure.message || 'Nie udało się zapisać nieobecności.'); }
    finally { setBusy(false); }
  };
  return <div className="plan-preview" role="group" aria-label={`Podgląd nieobecności (${count})`}>
    <p className="plan-preview-title"><UserX size={14} aria-hidden="true"/> Nieobecności</p>
    <ul>
      {proposal.marks.map(item => <li key={item.event_id}>
        <span className="plan-preview-text">
          <span className="plan-item-meta"><span>{item.status ? STATUS[item.status] : 'Usuń oznaczenie'}</span>
            {item.previous && <span>było: {STATUS[item.previous]}</span>}</span>
          <strong>{item.subject}</strong>
          <span>{item.label}{item.group ? ` · ${item.group}` : ''}</span>
        </span>
      </li>)}
      {proposal.limits.map(item => <li key={`${item.faculty}|${item.group || ''}|${item.subject}`}>
        <span className="plan-preview-text">
          <span className="plan-item-meta"><span>{item.group ? `Limit dla grupy ${item.group}` : 'Twój limit'}</span>
            {item.from_suggestion && <span>propozycja starosty</span>}</span>
          <strong>{item.subject}</strong>
          <span>{item.previous !== null && item.previous !== undefined ? `${limitText(item.previous)} → ` : ''}{limitText(item.max)}
            {!item.group && typeof item.absent_count === 'number' ? ` · masz ${item.absent_count}` : ''}</span>
        </span>
      </li>)}
    </ul>
    {saved ? <p className="plan-preview-done" role="status"><Check size={14} aria-hidden="true"/>Zapisano.</p>
      : onConfirm ? <div className="plan-preview-footer">
        <button type="button" disabled={busy} onClick={confirm}>{busy ? 'Zapisywanie…' : count === 1 ? 'Zatwierdź' : `Zatwierdź (${count})`}</button>
      </div> : <p className="plan-preview-warning">Zaloguj się, aby zapisać nieobecności.</p>}
    {error && <p role="alert" className="plan-preview-error">{error}</p>}
  </div>;
}

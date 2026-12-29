import { useEffect, useState } from "react";
import { noteTarget, noteTargetText } from "../notes/subjectNotes";

// One field per subject: a folder in the person's own Odysseus or a link. Saved when the field is left.
function NoteField({ name, saved, onSave }) {
  const [text, setText] = useState(noteTargetText(saved));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { setText(noteTargetText(saved)); setInvalid(false); }, [saved]);
  const commit = () => {
    const target = noteTarget(text);
    if (text.trim() && !target) { setInvalid(true); return; }
    setInvalid(false);
    if (noteTargetText(target) !== noteTargetText(saved)) onSave(name, target);
  };
  const id = `subject-notes-${name.replace(/[^\w-]+/g, "-")}`;
  return <li>
    <label htmlFor={id} className="subject-colors-name">{name}</label>
    <input id={id} className="settings-select" value={text} maxLength={2048} placeholder="np. Sem3/MUD albo https://…"
      aria-invalid={invalid || undefined} onChange={event => setText(event.target.value)} onBlur={commit}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    {invalid && <p className="text-[11px] text-amber-300">Wpisz folder (bez „..”) albo pełny link zaczynający się od https://.</p>}
  </li>;
}

export default function SubjectNotes({ names, chosen = {}, onChoose, assistant, onAssistant }) {
  const set = names.filter(name => chosen[name]).length;
  return <div className="space-y-3">
    <p className="settings-hint">Notatki zostają tam, gdzie je trzymasz. Aplikacja zapisuje tylko, gdzie są. Folder (np. Sem3/MUD)
      wskazuje miejsce w Twoim Odysseusie, względem folderu notatek ustawionego w Odysseusie. Link (np. do Dysku Google) pojawi się
      w szczegółach zajęć.</p>
    {onAssistant && <div className="space-y-1">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(assistant?.use)}
        onChange={event => onAssistant({ ...assistant, use: event.target.checked })} />Asystent może czytać moje notatki w Odysseusie</label>
      {assistant?.use && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(assistant?.cloud)}
        onChange={event => onAssistant({ ...assistant, cloud: event.target.checked })} />Także gdy wybrany model działa w chmurze</label>}
      <p className="settings-hint">{assistant?.use
        ? assistant?.cloud ? "Fragmenty notatek mogą trafić do dostawcy modelu w chmurze (OpenAI, Google)." : "Tylko z modelem działającym na Twoim serwerze."
        : "Asystent czyta notatki tylko do odczytu i nigdy ich nie zmienia."}</p>
    </div>}
    {names.length
      ? <details className="subject-colors" open={set === 0 || undefined}>
        <summary>Przedmioty{set ? ` (ustawione: ${set})` : ""}</summary>
        <ul>{names.map(name => <NoteField key={name} name={name} saved={chosen[name]} onSave={onChoose} />)}</ul>
      </details>
      : <p className="text-xs text-neutral-400">Wybierz plan, aby przypisać notatki do przedmiotów.</p>}
  </div>;
}

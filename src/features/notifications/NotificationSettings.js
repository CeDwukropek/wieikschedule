import { Bell, BellOff } from 'lucide-react';

const TOPIC_LABELS = {
  reminders: 'Przypomnienia o kolokwiach i terminach',
  changes: 'Zmiany od starosty (przeniesione zajęcia, nowe terminy)',
};

// "Powiadomienia na telefon" in the settings.
export default function NotificationSettings({ support, permission, ready, on, topics, busy, error, turnOn, turnOff, toggleTopic, test, canEnable, remindersHint }) {
  if (support === 'ios-install') return <section className="settings-card space-y-2">
    <p className="text-sm">Na iPhonie powiadomienia działają w aplikacji dodanej do ekranu początkowego.</p>
    <p className="settings-hint">W Safari stuknij „Udostępnij”, potem „Do ekranu początkowego”, otwórz Plan WIEiK z ekranu i wróć tutaj.</p>
  </section>;
  if (support !== 'ready') return <section className="settings-card">
    <p className="settings-hint">Ta przeglądarka nie obsługuje powiadomień. Spróbuj w Chrome, Firefoksie albo w Safari na iPhonie (iOS 16.4+).</p>
  </section>;

  return <>
    <section className="settings-card space-y-3">
      <div className="flex items-center gap-3">
        {on ? <Bell size={20} className="text-lime-300" aria-hidden="true" /> : <BellOff size={20} className="text-neutral-500" aria-hidden="true" />}
        <p className="text-sm flex-1">{!ready ? 'Sprawdzanie…' : on ? 'Włączone na tym urządzeniu' : 'Wyłączone na tym urządzeniu'}</p>
      </div>
      {permission === 'denied' && !on
        ? <p className="settings-hint">Przeglądarka blokuje powiadomienia tej strony. Zezwól na nie w ustawieniach strony (ikona obok adresu) albo telefonu i wróć tutaj.</p>
        : on
          ? <div className="flex gap-2">
              <button type="button" className="button-secondary flex-1" disabled={busy} onClick={test}>Wyślij próbne</button>
              <button type="button" className="button-secondary flex-1" disabled={busy} onClick={turnOff}>Wyłącz</button>
            </div>
          : <button type="button" className="button-primary w-full" disabled={busy || !ready || !canEnable} onClick={turnOn}>
              {busy ? 'Włączanie…' : 'Włącz powiadomienia'}</button>}
      {!canEnable && !on && <p className="settings-hint">Najpierw wybierz plan i grupy.</p>}
      {error && <p role="alert" className="plan-item-alert">{error}</p>}
    </section>
    {on && <section className="settings-card space-y-2">
      <h3 className="settings-group-title">Co przysyłać</h3>
      {Object.entries(TOPIC_LABELS).map(([topic, label]) => <label key={topic} className="flex items-center gap-3 text-sm py-1">
        <input type="checkbox" className="h-4 w-4 accent-lime-400" checked={topics.includes(topic)} disabled={busy}
          onChange={() => toggleTopic(topic)} />{label}</label>)}
      <p className="settings-hint">Powiadomienia dotyczą planu i grup wybranych na tym urządzeniu. {remindersHint}</p>
    </section>}
  </>;
}

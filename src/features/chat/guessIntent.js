// Only for an Odysseus that does not yet know the "auto" mode, where the agent works out the operation itself:
// the operation is guessed from the message so nobody has to pick it by hand. A wrong guess is harmless: the agent
// then lacks the tool and asks, and every change is still a preview to confirm in the app.
const fold = text => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
const RULES = [
  ['entries', /\b(kolokw|kolos|wejsciowk|sprawozdan|egzamin|poprawk|popraw[ay]\b|test\w*|zaliczeni\w*|termin oddania|deadline|oddac|oddanie)/],
  ['restore', /\b(przywroc|cofnij|anuluj (zmian|odwolan)|wroc(ic)? do planu|plan uczelni)/],
  ['cancel', /\b(odwol|nie bedzie|nie ma (zajec|labow|wykladu|cwiczen)|skresl|usun (zajecia|z planu))/],
  ['makeup', /\b(odrob|odrabia|zalicz(yc)? z inna grupa|z inna grupa)/],
  ['reschedule', /\b(przeloz|przenies|przesun|zmien (sale|godzin|termin|prowadzac|date))/],
];
const ADD = /\b(dodaj|wpisz|zapisz|dopisz)\b/;
const pick = (text, supported) => RULES.find(([intent, pattern]) => pattern.test(text) && (!supported.length || supported.includes(intent)))?.[0];
// history: the conversation so far, newest last; "Dodaj tego kolosa" or "dodaj to" after a message about a test
// still means an entry.
export function guessIntent(message, supported = [], history = []) {
  const text = fold(message);
  const found = pick(text, supported);
  if (found) return found;
  if (ADD.test(text)) {
    const earlier = history.slice(-4).map(row => fold(row.content)).reverse();
    for (const previous of earlier) { const intent = pick(previous, supported); if (intent === 'entries') return intent; }
  }
  return 'query';
}

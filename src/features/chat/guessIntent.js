// Only for an Odysseus that does not yet know the "auto" mode, where the agent works out the operation itself:
// the operation is guessed from the message so nobody has to pick it by hand. A wrong guess is harmless: the agent
// then lacks the tool and asks, and every change is still a preview to confirm in the app.
const fold = text => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
const RULES = [
  ['entries', /\b(kolokw|wejsciowk|sprawozdan|egzamin|poprawk|popraw[ay]\b|termin oddania|deadline|oddac|oddanie)/],
  ['restore', /\b(przywroc|cofnij|anuluj (zmian|odwolan)|wroc(ic)? do planu|plan uczelni)/],
  ['cancel', /\b(odwol|nie bedzie|nie ma (zajec|labow|wykladu|cwiczen)|skresl|usun (zajecia|z planu))/],
  ['makeup', /\b(odrob|odrabia|zalicz(yc)? z inna grupa|z inna grupa)/],
  ['reschedule', /\b(przeloz|przenies|przesun|zmien (sale|godzin|termin|prowadzac|date))/],
];
export function guessIntent(message, supported = []) {
  const text = fold(message);
  const found = RULES.find(([intent, pattern]) => pattern.test(text) && (!supported.length || supported.includes(intent)));
  return found ? found[0] : 'query';
}

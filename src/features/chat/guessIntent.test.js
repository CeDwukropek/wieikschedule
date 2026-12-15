import { guessIntent } from './guessIntent';

test('guesses the operation from the message for an older Odysseus', () => {
  expect(guessIntent('Kiedy mam najbliższe laby z MUD?')).toBe('query');
  expect(guessIntent('Odwołaj mi jutrzejszy wykład z fizyki')).toBe('cancel');
  expect(guessIntent('Przełóż laby z AO na czwartek')).toBe('reschedule');
  expect(guessIntent('Gdzie mogę odrobić laboratorium z MUD?')).toBe('makeup');
  expect(guessIntent('Przywróć plan uczelni dla tych zajęć')).toBe('restore');
  expect(guessIntent('Kolokwium z analizy będzie 12.01')).toBe('entries');
});

test('only offers modes the Odysseus knows', () => {
  expect(guessIntent('Kolokwium z analizy będzie 12.01', ['query', 'makeup', 'reschedule', 'cancel', 'restore'])).toBe('query');
});

import { guessIntent } from './guessIntent';

test('guesses the operation from the message for an older Odysseus', () => {
  expect(guessIntent('Kiedy mam najbliższe laby z MUD?')).toBe('query');
  expect(guessIntent('Odwołaj mi jutrzejszy wykład z fizyki')).toBe('cancel');
  expect(guessIntent('Przełóż laby z AO na czwartek')).toBe('reschedule');
  expect(guessIntent('Gdzie mogę odrobić laboratorium z MUD?')).toBe('makeup');
  expect(guessIntent('Przywróć plan uczelni dla tych zajęć')).toBe('restore');
  expect(guessIntent('Kolokwium z analizy będzie 12.01')).toBe('entries');
  expect(guessIntent('Dodaj tego kolosa pliska')).toBe('entries');
  expect(guessIntent('Test zaliczeniowy 20.01 o 12:45 w sali 2')).toBe('entries');
});

test('"dodaj to" after a message about a test means an entry', () => {
  const history = [{ role: 'user', content: 'Odwołaj wykład z EPE 16.12, a test zaliczeniowy jest 20.01 o 12:45' },
    { role: 'assistant', content: 'Przygotowałem podgląd odwołania.' }];
  expect(guessIntent('Dodaj to', [], history)).toBe('entries');
  expect(guessIntent('Dodaj to', [], [])).toBe('query');
});

test('only offers modes the Odysseus knows', () => {
  expect(guessIntent('Kolokwium z analizy będzie 12.01', ['query', 'makeup', 'reschedule', 'cancel', 'restore'])).toBe('query');
});

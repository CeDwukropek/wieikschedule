import { cleanSubjectNotes, noteTarget, notesForAgent, withSubjectNotes } from './subjectNotes';

test('a typed value becomes a folder or a link, never anything else', () => {
  expect(noteTarget(' Sem3/MUD/ ')).toEqual({ folder: 'Sem3/MUD' });
  expect(noteTarget('\\Sem3\\Bazy danych')).toEqual({ folder: 'Sem3/Bazy danych' });
  expect(noteTarget('https://drive.google.com/drive/folders/abc')).toEqual({ url: 'https://drive.google.com/drive/folders/abc' });
  expect(noteTarget('obsidian://open?vault=notes&file=Sem3%2FMUD')).toEqual({ url: 'obsidian://open?vault=notes&file=Sem3%2FMUD' });
  for (const bad of ['', '   ', '../etc', 'Sem3/../../x', '.obsidian', 'javascript:alert(1)', 'data:text/html,x', 'https://'])
    expect(noteTarget(bad)).toBeNull();
});

test('only folders go to the assistant, and malformed saved values are dropped', () => {
  const saved = { MUD: { folder: 'Sem3/MUD' }, Fizyka: { url: 'https://example.com/f' }, Zle: { folder: '../x' }, Puste: null, Tekst: 'x' };
  expect(cleanSubjectNotes(saved)).toEqual({ MUD: { folder: 'Sem3/MUD' }, Fizyka: { url: 'https://example.com/f' } });
  expect(notesForAgent(saved)).toEqual([{ subject: 'MUD', folder: 'Sem3/MUD' }]);
  expect(cleanSubjectNotes([])).toEqual({});
});

test('class details see the notes of their subject', () => {
  const subjects = { mud: { name: 'MUD', color: 'bg-red-500' }, fiz: { name: 'Fizyka' } };
  expect(withSubjectNotes(subjects, {})).toBe(subjects);
  expect(withSubjectNotes(subjects, { MUD: { folder: 'Sem3/MUD' } })).toEqual({
    mud: { name: 'MUD', color: 'bg-red-500', notes: { folder: 'Sem3/MUD' } }, fiz: { name: 'Fizyka' } });
});

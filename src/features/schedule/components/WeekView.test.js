import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import WeekView from './WeekView';
// Rooms and instructors to choose from (the search's list of all plans).
jest.mock('../../browse/browseApi', () => ({ loadDirectory: () => Promise.resolve({
  rooms: [{ key: 'C1', label: 'C1' }, { key: 'C3', label: 'C3' }, { key: 'BHP', label: 'BHP' }],
  teachers: [{ key: 'dr A. Nowak', label: 'dr A. Nowak' }] }) }));

const monday = new Date(2026, 9, 19);
const event = {
  id: 'normalized-a', event_id: 'occurrence-a', day: 0, start: '07:30', end: '09:00',
  title: 'Modelowanie układów dynamicznych', subj: 'MUD', type: 'Laboratorium komputerowe',
  room: 'A-101', teacher: 'Jan Kowalski', groups: ['Lk1'], dates: ['2026-10-19'],
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

const planActions=(extra={})=>({overrideFor:()=>undefined,apply:jest.fn().mockResolvedValue({}),removeAdded:jest.fn(),
  startTimes:['07:30','09:15','12:00'],bounds:{min:'2026-10-01',max:'2027-02-01'},conflictsFor:()=>[],...extra});

test('a compact occurrence opens full details with direct actions', async () => {
  const actions = planActions();
  render(<WeekView events={[event]} viewedWeekStart={monday} planActions={actions}/>);
  const trigger = screen.getByRole('button', {name: /Modelowanie.*Pokaż szczegóły/});
  trigger.focus();fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', {name: event.title});
  expect(dialog).toHaveTextContent('pon., 19.10');
  expect(screen.getByLabelText('poniedziałek, 19 października 2026, 07:30–09:00')).toBeInTheDocument();
  expect(dialog).toHaveTextContent('07:30–09:00');
  expect(dialog).toHaveTextContent('A-101');
  expect(dialog).toHaveTextContent('Jan Kowalski');
  expect(dialog).toHaveTextContent('Lk1');
  // Cancelling asks for an optional note first.
  fireEvent.click(screen.getByRole('button', {name: 'Odwołaj u mnie'}));
  fireEvent.change(screen.getByRole('textbox', {name: 'Notatka do odwołania (opcjonalnie)'}), {target: {value: 'Prowadzący chory'}});
  fireEvent.click(screen.getByRole('button', {name: 'Odwołaj u mnie'}));
  await waitFor(() => expect(actions.apply).toHaveBeenCalledWith({event_id:'occurrence-a',operation:'upsert',action:'cancel',patch:{},reason:'Prowadzący chory'}));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
});

test('moving keeps an earlier private room change and shows collisions', async () => {
  const actions = planActions({
    overrideFor:()=>({action:'modify',patch:{room:'A-101'},reason:null,events:{date:'2026-10-19',start_time:'07:30:00',duration_min:90,room:'B2'}}),
    conflictsFor:(id,{start})=>start==='12:00'?[{title:'Analiza obwodów',start:'12:15',end:'13:45',room:'108D'}]:[],
  });
  render(<WeekView events={[{...event,personal_override:true}]} viewedWeekStart={monday} planActions={actions}/>);
  fireEvent.click(screen.getByRole('button', {name: /Pokaż szczegóły/}));
  expect(screen.getByRole('dialog')).toHaveTextContent('Oryginalnie: pon 19.10 · 07:30–09:00 · B2');
  // Going back to the university plan is done in "Mój plan", not here.
  expect(screen.queryByRole('button', {name: 'Przywróć plan uczelni'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Zmień'}));
  expect(screen.getByRole('button', {name: 'Zapisz'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Data'), {target: {value: '2026-10-22'}});
  fireEvent.change(screen.getByLabelText('Początek'), {target: {value: '12:00'}});
  expect(screen.getByLabelText('Koniec')).toHaveValue('13:30');
  expect(screen.getByRole('status')).toHaveTextContent('Analiza obwodów (12:15–13:45, 108D)');
  fireEvent.click(screen.getByRole('button', {name: 'Zapisz'}));
  await waitFor(() => expect(actions.apply).toHaveBeenCalledWith({event_id:'occurrence-a',operation:'upsert',action:'modify',
    patch:{room:'A-101',date:'2026-10-22',start_time:'12:00:00'},reason:null}));
});

test('a date outside the plan is refused before saving and a failed save keeps the dialog open', async () => {
  const actions = planActions({apply:jest.fn().mockRejectedValue(new Error('Plan zmienił się lub podgląd wygasł.'))});
  render(<WeekView events={[event]} viewedWeekStart={monday} planActions={actions}/>);
  fireEvent.click(screen.getByRole('button', {name: /Pokaż szczegóły/}));
  fireEvent.click(screen.getByRole('button', {name: 'Zmień'}));
  fireEvent.change(screen.getByLabelText('Data'), {target: {value: '2026-10-24'}});
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Data'), {target: {value: '2027-03-01'}});
  expect(screen.getByRole('alert')).toHaveTextContent('poza zakresem');
  expect(screen.getByRole('button', {name: 'Zapisz'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button', {name: 'Anuluj'}));
  // Cancelling forgets the edit; the room is changed in the same form.
  fireEvent.click(screen.getByRole('button', {name: 'Zmień'}));
  expect(screen.getByLabelText('Data')).toHaveValue('2026-10-19');
  // Rooms and instructors are typed in with suggestions from all plans (places without a number, like BHP, are not rooms).
  const room = screen.getByRole('combobox', {name: 'Sala'});
  expect(room).toHaveValue('A-101');
  fireEvent.change(room, {target: {value: 'c'}});
  await screen.findByRole('option', {name: 'C3'});
  expect(within(screen.getByRole('listbox', {name: 'Podpowiedzi: Sala'})).getAllByRole('option').map(option => option.textContent))
    .toEqual(['C1', 'C3']);
  fireEvent.click(screen.getByRole('option', {name: 'C3'}));
  expect(room).toHaveValue('C3');
  expect(screen.queryByRole('listbox', {name: 'Podpowiedzi: Sala'})).not.toBeInTheDocument();
  // The arrows and Enter choose a suggestion without sending the form.
  const teacher = screen.getByRole('combobox', {name: 'Prowadzący'});
  fireEvent.change(teacher, {target: {value: 'nowak'}});
  fireEvent.keyDown(teacher, {key: 'Enter'});
  expect(teacher).toHaveValue('dr A. Nowak');
  fireEvent.change(teacher, {target: {value: 'Jan Kowalski'}});
  fireEvent.click(screen.getByRole('button', {name: 'Zapisz'}));
  await waitFor(() => expect(actions.apply).toHaveBeenCalledWith({event_id:'occurrence-a',operation:'upsert',action:'modify',
    patch:{room:'C3'},reason:null}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Plan zmienił się');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

test('changing week dismisses stale details and guests have no private edit action', () => {
  const {rerender} = render(<WeekView events={[event]} viewedWeekStart={monday}/>);
  fireEvent.click(screen.getByRole('button', {name: /Pokaż szczegóły/}));
  expect(screen.queryByRole('button', {name: 'Zmień'})).not.toBeInTheDocument();
  rerender(<WeekView events={[event]} viewedWeekStart={new Date(2026,9,26)}/>);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.body.style.overflow).not.toBe('hidden');
});

test('removing a makeup occurrence uses the addition ID and keeps errors visible', async () => {
  const remove = jest.fn().mockRejectedValueOnce(new Error('Spróbuj ponownie'));
  const added = {...event, origin: 'added', added_event_id: 'addition-a'};
  render(<WeekView events={[added]} viewedWeekStart={monday} planActions={planActions({removeAdded:remove})}/>);
  fireEvent.click(screen.getByRole('button', {name: /Pokaż szczegóły/}));
  expect(screen.queryByRole('button', {name: 'Odwołaj u mnie'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Usuń z mojego planu'}));
  expect(remove).toHaveBeenCalledWith('addition-a');
  expect(await screen.findByRole('alert')).toHaveTextContent('Spróbuj ponownie');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  remove.mockResolvedValueOnce();
  fireEvent.click(screen.getByRole('button', {name: 'Usuń z mojego planu'}));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('overlapping events remain independently selectable and cancel closes details', () => {
  const other = {...event, id: 'normalized-b', event_id: 'occurrence-b', title: 'Inne zajęcia', personal_override: true};
  render(<WeekView events={[event,other]} viewedWeekStart={monday}/>);
  expect(screen.getAllByRole('button', {name: /Pokaż szczegóły/})).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', {name: /Inne zajęcia/}));
  const dialog = screen.getByRole('dialog', {name: 'Inne zajęcia'});
  expect(dialog).toHaveTextContent('Zmienione u mnie');
  fireEvent(dialog, new Event('cancel', {cancelable: true}));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a cancelled class stays visible faded and can be restored from its details', async () => {
  const actions = planActions();
  const ghost = {...event, id: 'ghost-cancelled-occurrence-a', origin: 'ghost', ghost: 'cancelled', personal_override: true, changeNote: 'Wyjazd'};
  const moved = {...event, id: 'ghost-moved', event_id: 'occurrence-b', origin: 'ghost', ghost: 'moved-from', personal_override: true,
    movedTo: {date: '2026-10-22', start_time: '12:00:00', duration_min: 90, room: 'A-101'}};
  render(<WeekView events={[ghost, moved]} viewedWeekStart={monday} planActions={actions}/>);
  expect(screen.getByRole('button', {name: /^Odwołane u mnie: Modelowanie/})).toHaveAttribute('data-ghost', 'cancelled');
  expect(screen.getByRole('button', {name: /^Przeniesione: .*→ czw 22\.10 12:00/})).toHaveAttribute('data-ghost', 'moved-from');
  fireEvent.click(screen.getByRole('button', {name: /^Odwołane u mnie/}));
  expect(screen.queryByRole('button', {name: 'Zmień'})).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toHaveTextContent('Notatka: Wyjazd');
  fireEvent.click(screen.getByRole('button', {name: 'Przywróć zajęcia'}));
  await waitFor(() => expect(actions.apply).toHaveBeenCalledWith({event_id: 'occurrence-a', operation: 'delete'}));
});

describe('today and past classes', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 9, 21, 10, 0)); });
  afterEach(() => jest.useRealTimers());
  const later = {...event, id: 'normalized-b', event_id: 'occurrence-b', day: 2, start: '12:00', end: '13:30', dates: ['2026-10-21']};

  test('marks today and the current time; fades ended classes only when asked', () => {
    const { container, rerender } = render(<WeekView events={[event, later]} viewedWeekStart={monday}/>);
    expect(container.querySelector('[aria-current="date"]')).toHaveTextContent('Środa');
    expect(container.querySelector('.grid-now-line').style.top).toBe(`${180 / 900 * 100}%`);
    expect(container.querySelector('[data-past]')).toBeNull();
    rerender(<WeekView events={[event, later]} viewedWeekStart={monday} dimPast/>);
    const items = [...container.querySelectorAll('.week-event-item')];
    expect(items.map(item => item.hasAttribute('data-past'))).toEqual([true, false]);
    expect(container.querySelector('.week-day-name[data-past]')).toHaveTextContent('Poniedziałek');
  });

  test('another week has no marks of today', () => {
    const { container } = render(<WeekView events={[event]} viewedWeekStart={new Date(2026, 9, 26)}/>);
    expect(container.querySelector('[aria-current="date"]')).toBeNull();
    expect(container.querySelector('.grid-now-line')).toBeNull();
  });
});

test('a subject with its own colour is drawn with it', () => {
  const { container } = render(<WeekView events={[event]} viewedWeekStart={monday} subjects={{ MUD: { name: event.title, color: '#123456' } }}/>);
  expect(container.querySelector('.week-event-color').style.backgroundColor).toBe('rgb(18, 52, 86)');
});

test('the class actions are icons side by side, explained by the "i"', () => {
  render(<WeekView events={[event]} viewedWeekStart={monday} planActions={planActions()}
    itemActions={{ roles: [], items: [], scheduleId: 'EiAs3', planEvents: [event], today: '2026-10-19', subjectsFor: () => [] }}/>);
  fireEvent.click(screen.getByRole('button', {name: /Pokaż szczegóły/}));
  const actions = ['Odwołaj u mnie', 'Dodaj kolokwium lub termin', 'Zmień'].map(name => screen.getByRole('button', {name}));
  actions.forEach(button => expect(button).not.toHaveTextContent(/./));
  expect(screen.getByRole('tooltip')).toHaveTextContent('Odwołaj u mnie: zajęcia znikają tylko z Twojego planu.');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Zmień: inna data');
  fireEvent.click(actions[1]);
  expect(screen.getByRole('form', {name: 'Nowy termin'})).toBeInTheDocument();
});

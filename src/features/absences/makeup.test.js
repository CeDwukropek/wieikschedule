import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { makeupSlots, classKind } from "./makeupLogic";
import MakeupPanel from "./MakeupPanel";
import WeekView from "../schedule/components/WeekView";

// Monday 2026-12-28; classes repeat weekly via dates.
const cls = (id, day, start, end, title, type, groups, dates) => ({ id, event_id: id, day, start, end, title, type, groups, room: "1", dates });
const weekDates = day => ["2026-12-28", "2027-01-04", "2027-01-11"].map(monday => {
  const d = new Date(`${monday}T12:00:00`); d.setDate(d.getDate() + day); return d.toISOString().slice(0, 10);
});
const schedule = [
  cls("m-lk1", 0, "09:15", "10:45", "Metrologia", "Laboratorium", ["Lk1"], ["2026-12-28"]),
  cls("m-lk2", 1, "11:00", "12:30", "Metrologia", "Lab.", ["Lk2"], ["2026-12-29"]),          // free
  cls("m-lk3", 2, "07:30", "09:00", "Metrologia", "laboratorium", ["Lk3"], ["2026-12-30"]),  // clashes with own lecture
  cls("m-lk4", 3, "12:45", "14:15", "Metrologia", "Laboratorium", ["Lk4"], ["2026-12-31"]),  // clashes with own lab
  cls("m-cw2", 1, "14:30", "16:00", "Metrologia", "Ćwiczenia", ["Ćw2"], ["2026-12-29"]),     // another kind
  cls("m-lk5", 1, "09:15", "10:45", "Metrologia", "Laboratorium", ["Lk5"], ["2027-01-19"]),  // beyond 14 days
  cls("wyk", 2, "08:00", "09:30", "Analiza", "Wykład", [], ["2026-12-30"]),
  cls("fiz", 3, "13:00", "14:30", "Fizyka", "Laboratorium", ["Lk1"], ["2026-12-31"]),
];
const eventOptions = { schedule, scheduleId: "EiAs3", groups: { L: "Lk1", C: "Ćw1" }, hideLectures: false, showAll: false, externalSelections: [], timetables: {} };

test("slots: same subject and kind at other groups within 14 days; a lecture clash is marked, a lab clash is left out", () => {
  expect(classKind("Lab. komp.")).toBe("lab");
  const slots = makeupSlots({ missed: schedule[0], date: new Date(2026, 11, 28), eventOptions });
  expect(slots.map(slot => [slot.ev.event_id, slot.clash])).toEqual([["m-lk2", "none"], ["m-lk3", "lecture"]]);
  expect(slots[1].clashWith).toEqual(["Analiza"]);
});

test("on the plan the missed class is framed, other classes dim and a slot is picked and unpicked", () => {
  const onPick = jest.fn();
  const events = [
    { ...schedule[0], missed: true },
    { ...schedule[6], dim: true },
    { ...schedule[1], id: "makeup-m-lk2", makeup: { clash: "none", selected: false, onPick } },
  ];
  render(<WeekView events={events} viewedWeekStart={new Date(2026, 11, 28)} />);
  expect(screen.getByRole("button", { name: /Metrologia.*Pokaż szczegóły/ })).toHaveAttribute("data-missed");
  expect(screen.getByRole("button", { name: /Analiza/ })).toHaveAttribute("data-dim");
  fireEvent.click(screen.getByRole("button", { name: "Odrobienie z grupą Lk2: 11:00–12:30, sala 1" }));
  expect(onPick).toHaveBeenCalled();
});

test("the panel writes down the chosen slot, warns about a lecture and offers the other ways", async () => {
  const slots = makeupSlots({ missed: schedule[0], date: new Date(2026, 11, 28), eventOptions });
  const onConfirm = jest.fn().mockResolvedValue(), onManual = jest.fn(), onAsk = jest.fn();
  const props = { missed: schedule[0], date: new Date(2026, 11, 28), slots, onClose: () => {}, onConfirm, onManual, onAsk,
    viewedWeekStart: new Date(2026, 11, 28), onShowWeek: () => {} };
  const { rerender } = render(<MakeupPanel {...props} selected={null} />);
  expect(screen.getByText("Wybierz termin innej grupy (2 w ciągu 14 dni).")).toBeInTheDocument();
  rerender(<MakeupPanel {...props} selected="m-lk3" />);
  expect(screen.getByText(/Koliduje z wykładem: Analiza/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Wpisz odrobienie" }));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ev: expect.objectContaining({ event_id: "m-lk3" }) })));
  fireEvent.click(screen.getByRole("button", { name: "Wpisz ręcznie" }));
  fireEvent.click(screen.getByRole("button", { name: "Zapytaj asystenta" }));
  expect(onManual).toHaveBeenCalled(); expect(onAsk).toHaveBeenCalled();
});

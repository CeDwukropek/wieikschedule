import { fireEvent, render, screen } from "@testing-library/react";
import TodayPage from "./TodayPage";
import { breaks, classesLabel, classesOn, examsLabel, dayState, duration, nextClassDay, sessionExams } from "./todayLogic";

const ev = (id, start, end, extra = {}) => ({ id, event_id: id, day: 1, start, end, title: `Przedmiot ${id}`, type: "Laboratorium", room: "A-101", ...extra });

test("the day's own classes, without cancelled ones, days off and entries", () => {
  const events = [ev("b", "12:45", "14:15"), ev("a", "09:15", "10:45"), ev("c", "07:30", "09:00", { ghost: "cancelled" }),
    ev("d", "08:00", "16:00", { status: "wolne" }), ev("e", "10:00", "11:00", { planItem: {} }), ev("f", "09:00", "10:00", { day: 2 })];
  expect(classesOn(events, 1).map(item => item.id)).toEqual(["a", "b"]);
});

test("where the day stands: over, going on, next", () => {
  const classes = [ev("a", "07:30", "09:00"), ev("b", "09:15", "10:45"), ev("c", "12:45", "14:15")];
  const at = (h, m) => dayState(classes, h * 60 + m);
  expect(at(8, 0)).toMatchObject({ current: classes[0], next: classes[1], over: false });
  expect(at(9, 5)).toMatchObject({ current: null, next: classes[1], done: [classes[0]] });
  expect(at(15, 0)).toMatchObject({ current: null, next: null, over: true });
  expect(breaks(classes)).toEqual([{ after: classes[2], from: 645, to: 765, minutes: 120 }]);
  expect([duration(25), duration(65), duration(120)]).toEqual(["25 min", "1 h 5 min", "2 h"]);
  expect([1, 3, 5, 12, 22].map(classesLabel)).toEqual(["1 zajęcia", "3 zajęcia", "5 zajęć", "12 zajęć", "22 zajęcia"]);
  expect([1, 4, 5].map(examsLabel)).toEqual(["1 egzamin", "4 egzaminy", "5 egzaminów"]);
});

test("the next day with classes and the session's exams", () => {
  const today = new Date(2027, 0, 12);
  const days = [{ date: new Date(2027, 0, 12), classes: [ev("a", "8:00", "9:00")] }, { date: new Date(2027, 0, 13), classes: [] },
    { date: new Date(2027, 0, 14), classes: [ev("b", "10:00", "11:00")] }];
  expect(nextClassDay(days, today).date).toEqual(new Date(2027, 0, 14));
  const items = [{ id: 1, kind: "egzamin", date: "2027-02-05" }, { id: 2, kind: "egzamin", date: "2027-02-02" },
    { id: 3, kind: "kolokwium", date: "2027-01-15" }, { id: 4, kind: "egzamin", date: "2026-12-01" }];
  const session = sessionExams(items, today);
  expect(session.exams.map(item => item.id)).toEqual([2, 1]);
  expect(session).toMatchObject({ days: 21, near: true });
});

test("Dziś shows the next class with a countdown and marks a finished day as attended", async () => {
  jest.useFakeTimers().setSystemTime(new Date(2027, 0, 12, 8, 50));
  const today = new Date(2027, 0, 12);
  const classes = [ev("a", "07:30", "08:45", { day: 1, title: "Metrologia" }), ev("b", "09:15", "10:45", { day: 1, title: "Analiza obwodów",
    entries: [{ id: "k", kind: "wejsciowka", title: "Wejściówka z ćw. 4", date: "2027-01-12" }] })];
  const onOpenEvent = jest.fn(), onBrowse = jest.fn();
  const { unmount } = render(<TodayPage today={today} days={[{ date: today, classes }]} onOpenEvent={onOpenEvent} onBrowse={onBrowse} />);
  const hero = screen.getByRole("region", { name: "Następne zajęcia" });
  expect(hero).toHaveTextContent("Analiza obwodów");
  expect(hero).toHaveTextContent("start za25 min");
  expect(hero).toHaveTextContent("Na tych zajęciach: Wejściówka z ćw. 4");
  fireEvent.click(screen.getByRole("button", { name: /Sala · plan sali/ }));
  expect(onBrowse).toHaveBeenCalledWith({ room: "A-101" });
  fireEvent.click(screen.getByRole("button", { name: "Szczegóły" }));
  expect(onOpenEvent).toHaveBeenCalledWith(classes[1], today);
  unmount();

  jest.setSystemTime(new Date(2027, 0, 12, 18, 0));
  const onMarkDay = jest.fn().mockResolvedValue();
  render(<TodayPage today={today} days={[{ date: today, classes }]} onOpenEvent={onOpenEvent} onMarkDay={onMarkDay}
    attendance={{ markFor: id => (id === "a" ? { status: "present" } : null) }} />);
  expect(screen.getByText("Na dziś koniec zajęć")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Nie, żadnej" }));
  expect(onMarkDay).toHaveBeenCalledWith([classes[1]]);
  jest.useRealTimers();
});

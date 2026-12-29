import { fireEvent, render, screen, within } from "@testing-library/react";
import SessionView from "./SessionView";
import { classesToPass, passStatus, sessionOf } from "./sessionLogic";

const today = new Date(2027, 0, 12);
const items = [
  { id: 1, kind: "egzamin", title: "Egzamin", subject: "Analiza obwodów", date: "2027-02-02", timing: "slot", start_time: "10:00:00", duration_min: 120 },
  { id: 2, kind: "egzamin", title: "Egzamin", subject: "Fizyka", date: "2027-02-09", timing: "slot", start_time: "10:00:00", duration_min: 120 },
  { id: 3, kind: "poprawa", title: "Poprawa", subject: "Fizyka", date: "2027-02-12", timing: "slot", start_time: "10:00:00", duration_min: 120 },
  { id: 4, kind: "kolokwium", title: "Kolokwium zaliczeniowe", subject: "Programowanie", date: "2027-01-21", timing: "slot", start_time: "09:15:00", duration_min: 90 },
  { id: 5, kind: "sprawozdanie", title: "ćw. 3", subject: "Analiza obwodów", date: "2027-01-08", timing: "due" },
];
const events = [
  { title: "Analiza obwodów", type: "Wykład" }, { title: "Analiza obwodów", type: "Ćwiczenia" },
  { title: "Programowanie", type: "Laboratorium" }, { title: "Programowanie", type: "Laboratorium" },
  { title: "Fizyka", type: "Laboratorium", ghost: "cancelled" }, { title: "Święto", type: "Laboratorium", status: "wolne" },
];

test("the session: exams ahead, first exam countdown, when it starts to count", () => {
  const session = sessionOf(items, today);
  expect(session.exams.map(item => item.id)).toEqual([1, 2, 3]);
  expect(session).toMatchObject({ days: 21, from: "2027-02-02", to: "2027-02-09", active: false });
  expect(sessionOf(items, new Date(2027, 0, 20)).active).toBe(true);
  expect(sessionOf([], today)).toMatchObject({ next: null, active: false });
});

test("classes to pass: no lectures, cancelled classes or days off; each with what still stands", () => {
  const classes = classesToPass(events);
  expect(classes.map(entry => entry.key)).toEqual(["Analiza obwodów|Ćwiczenia", "Programowanie|Laboratorium"]);
  expect(passStatus(classes[0], items, today).overdue.map(item => item.id)).toEqual([5]);
  expect(passStatus(classes[1], items, today).next.id).toBe(4);
});

test("the session view shows exams with notes and ticks passed classes", () => {
  const onPassed = jest.fn(), onAskNotes = jest.fn(), onAddNotes = jest.fn();
  render(<SessionView session={sessionOf(items, today)} items={items} events={events} today={today}
    subjectNotes={{ "Analiza obwodów": { folder: "Sem3/AO" } }} passed={{ "Programowanie|Laboratorium": true }}
    onPassed={onPassed} onOpen={() => {}} onAskNotes={onAskNotes} onAddNotes={onAddNotes} />);
  expect(screen.getByRole("region", { name: "Podsumowanie sesji" })).toHaveTextContent("21 dni");
  expect(screen.getByRole("progressbar", { name: "Zaliczone zajęcia" })).toHaveAttribute("aria-valuenow", "1");
  fireEvent.click(screen.getByRole("button", { name: "Powtórka z AI" }));
  expect(onAskNotes).toHaveBeenCalledWith("Analiza obwodów");
  fireEvent.click(screen.getByRole("button", { name: "Podepnij notatki do przedmiotu" }));
  expect(onAddNotes).toHaveBeenCalled();
  const pass = screen.getByRole("region", { name: "Zaliczenia przed sesją" });
  expect(within(pass).getByText("zaległe: Spr. ćw. 3")).toBeInTheDocument();
  fireEvent.click(within(pass).getByRole("button", { name: "Analiza obwodów, ćwiczenia: niezaliczone" }));
  expect(onPassed).toHaveBeenCalledWith("Analiza obwodów|Ćwiczenia", true);
});

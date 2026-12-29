import { fireEvent, render, screen, within } from "@testing-library/react";
import TermsPage from "./TermsPage";

const today = new Date(2026, 11, 29); // Tuesday
const item = (id, date, kind, extra = {}) => ({ id, date, kind, title: `Termin ${id}`, subject: "Analiza", timing: "due", ...extra });

test("terms are grouped into missed, this week and later, filtered by kind and ticked off", async () => {
  const onState = jest.fn().mockResolvedValue();
  const onOpen = jest.fn();
  render(<TermsPage today={today} onState={onState} onOpen={onOpen} items={[
    item("a", "2026-12-27", "sprawozdanie"),
    item("b", "2026-12-31", "kolokwium", { timing: "at", start_time: "09:15", end_time: "10:45" }),
    item("c", "2027-01-08", "wejsciowka"),
  ]} />);
  expect(within(screen.getByRole("heading", { name: /Zaległe/ }).parentElement).getByText("Termin a")).toBeInTheDocument();
  expect(within(screen.getByRole("heading", { name: /Ten tydzień/ }).parentElement).getByText("Termin b")).toBeInTheDocument();
  expect(within(screen.getByRole("heading", { name: /Później/ }).parentElement).getByText("Termin c")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Kolokwium" }));
  expect(screen.queryByText("Termin c")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobione: Termin b" }));
  expect(onState).toHaveBeenCalledWith("b", { progress: "done" });
  fireEvent.click(screen.getByText("Termin b"));
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
});

test("the starosta row and the add button appear only when allowed", () => {
  const onStarosta = jest.fn();
  const { rerender } = render(<TermsPage today={today} items={[]} />);
  expect(screen.queryByRole("button", { name: /Panel starosty/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Dodaj" })).not.toBeInTheDocument();
  expect(screen.getByText("Nie ma nadchodzących kolokwiów ani terminów.")).toBeInTheDocument();
  rerender(<TermsPage today={today} items={[]} onAdd={() => {}} starosta={{ count: 2, onOpen: onStarosta }} />);
  fireEvent.click(screen.getByRole("button", { name: /Panel starosty/ }));
  expect(onStarosta).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Dodaj" })).toBeInTheDocument();
});

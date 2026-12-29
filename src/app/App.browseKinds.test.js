import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import { toIsoDate } from "../utils/date";

jest.mock("../features/auth/useFirebaseAuth", () => ({
  useFirebaseAuth: () => ({ user: null, isConfigured: false, isLoading: false }),
}));
jest.mock("../features/settings/useSettings", () => ({
  useSettings: () => ({ savedSettings: null }),
  usePersistSettings: () => {},
}));
jest.mock("../lib/supabaseClient", () => ({ isSupabaseConfigured: false, supabase: null }));
jest.mock("../lib/firebaseClient", () => ({ auth: null }));
jest.mock("react-markdown", () => ({ children }) => <div>{children}</div>);
jest.mock("remark-gfm", () => () => {});

const row = (id, extra) => ({ id, faculty: "EiAs3", start_time: "10:00:00", duration_min: 90, subject: "Analiza",
  instructor: "dr J. Nowak", room: "A3", group: "Ć1", type: "Ćwiczenia", status: "aktywne", ...extra });
// Every week has the same classes of the subject.
const week = monday => {
  const start = new Date(`${monday}T12:00:00`);
  const day = offset => toIsoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset));
  return [
    row(1, { date: day(0), type: "wykład", group: "W", start_time: "08:15:00" }),
    row(2, { date: day(1) }),
    row(3, { date: day(2), group: "Ć2" }),
    row(4, { date: day(3), type: "laboratoria", group: "L1" }),
  ];
};
jest.mock("../features/browse/browseApi", () => ({
  loadWeekAcrossPlans: async monday => week(monday),
  loadDirectory: async () => ({ teachers: [], rooms: [], subjects: [] }),
}));

test("a subject's plan narrows to chosen kinds of classes, kept in the address", async () => {
  HTMLElement.prototype.scrollTo = jest.fn();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  window.history.replaceState(null, "", "/?przedmiot=Analiza");
  render(<App />);
  const kinds = await screen.findByRole("group", { name: "Rodzaj zajęć" });
  expect(screen.getByRole("button", { name: "Ćwiczenia, 2 w tym tygodniu" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Wszystkie" })).toHaveAttribute("aria-pressed", "true");
  expect(kinds).toHaveTextContent("Wykład1Ćwiczenia2Laboratoria1");
  expect(screen.getAllByRole("button", { name: /^Analiza, / })).toHaveLength(4);

  fireEvent.click(screen.getByRole("button", { name: "Ćwiczenia, 2 w tym tygodniu" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /^Analiza, / })).toHaveLength(2));
  expect(screen.getAllByRole("button", { name: /^Analiza, / }).every(tile => /Ćwiczenia/.test(tile.getAttribute("aria-label")))).toBe(true);
  expect(window.location.search).toBe("?przedmiot=Analiza&rodzaj=cwiczenia");
  expect(screen.getByText("ćwiczenia ze wszystkich planów")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Laboratoria, 1 w tym tygodniu" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /^Analiza, / })).toHaveLength(3));
  expect(window.location.search).toBe("?przedmiot=Analiza&rodzaj=cwiczenia,laboratoria");

  fireEvent.click(screen.getByRole("button", { name: "Wszystkie" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /^Analiza, / })).toHaveLength(4));
  expect(window.location.search).toBe("?przedmiot=Analiza");
  window.history.replaceState(null, "", "/plan");
});

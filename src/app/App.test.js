import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";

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

beforeEach(() => { window.history.replaceState(null, "", "/plan"); });

test("sections have their own pages: plan, settings with subpages, and the assistant", async () => {
  HTMLElement.prototype.scrollTo = jest.fn();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  window.scrollTo = jest.fn();
  render(<App />);
  expect(screen.getByRole("link", { name: "Plan" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("button", { name: "Przełącz na widok dnia" }));
  expect(screen.getByRole("button", { name: "Przełącz na widok dnia" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "Wybierz dzień" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "Ustawienia" }));
  // The settings are their own file; the first open waits for them.
  expect(await screen.findByRole("heading", { name: "Ustawienia", level: 1 })).toBeInTheDocument();
  expect(window.location.pathname).toBe("/ustawienia");
  fireEvent.click(screen.getByRole("button", { name: /Plan i grupy/ }));
  expect(screen.getByRole("heading", { name: "Plan i grupy", level: 1 })).toBeInTheDocument();
  expect(window.location.pathname).toBe("/ustawienia/plan");
  // The phone's back button returns to the list of settings.
  act(() => { window.history.back(); });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeInTheDocument());

  fireEvent.click(screen.getByRole("link", { name: "Plan" }));
  expect(window.location.pathname).toBe("/plan");
  fireEvent.click(screen.getAllByRole("button", { name: "Otwórz AI chat" })[0]);
  expect(await screen.findByRole("textbox", { name: "Wiadomość do AI" })).toHaveFocus();
  fireEvent.click(await screen.findByRole("button", { name: "Zamknij asystenta" }));
});

test("free rooms open from search, replace the grid and the way back is always shown", () => {
  HTMLElement.prototype.scrollTo = jest.fn();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  window.scrollTo = jest.fn();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Szukaj sali, prowadzącego lub przedmiotu" }));
  const sheet = screen.getByRole("dialog", { name: "Szukaj" });
  fireEvent.click(within(sheet).getByRole("tab", { name: "Wolne sale" }));
  fireEvent.click(within(sheet).getByRole("button", { name: "Pokaż wolne sale" }));
  expect(screen.getByRole("region", { name: "Wolne sale" })).toBeInTheDocument();
  expect(window.location.search).toBe("?wolne");
  fireEvent.click(screen.getByRole("button", { name: "Wróć do mojego planu" }));
  expect(screen.queryByRole("region", { name: "Wolne sale" })).not.toBeInTheDocument();
  expect(window.location.search).toBe("");
});

test("an old or unknown section address shows Dziś, the home page", () => {
  window.history.replaceState(null, "", "/nieobecnosci");
  render(<App />);
  expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: "Dziś", level: 1 })).toBeInTheDocument();
  expect(window.location.pathname).toBe("/");
});

test("an old link to a browsed plan on the home page still opens the plan", () => {
  window.history.replaceState(null, "", "/?wolne");
  render(<App />);
  expect(screen.getByRole("link", { name: "Plan" })).toHaveAttribute("aria-current", "page");
  expect(window.location.pathname).toBe("/plan");
  expect(window.location.search).toBe("?wolne");
});

test("with absences on, the Nieobecności section asks a guest to sign in", () => {
  const flag = process.env.REACT_APP_ABSENCES;
  process.env.REACT_APP_ABSENCES = "true";
  try {
    render(<App />);
    fireEvent.click(screen.getByRole("link", { name: "Nieobecności" }));
    expect(window.location.pathname).toBe("/nieobecnosci");
    expect(screen.getByText("Zaloguj się w Ustawieniach, aby zapisywać nieobecności i limity.")).toBeInTheDocument();
  } finally { process.env.REACT_APP_ABSENCES = flag; }
});

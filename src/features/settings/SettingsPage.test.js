import { fireEvent, render, screen, within } from "@testing-library/react";
import SettingsPage from "./SettingsPage";

jest.mock("../auth/GoogleSignInButton", () => () => null);
jest.mock("./AiSettings", () => () => <h3>Asystent AI</h3>);
jest.mock("../../app/FAQ", () => () => null);

const filters = { groupConfigs: [], studentGroups: {} };

test("both dropdowns hide all while retaining real schedules and the original data", () => {
  const options = ["AwP4.0s2", "EE1s1", "EE2s2", "EiAs1", "EiAs3", "all", " ALL "]
    .map(id => ({ id, name: id }));
  render(<SettingsPage sub="plan" filterState={filters}
    scheduleState={{ currentSchedule: "AwP4.0s2", timetableOptions: options }}
    groupSetState={{ externalSelections: [{ id: "new", scheduleId: "" }] }} />);
  // The plan selector and the extra-group plan selector are the ones listing plans.
  const selects = screen.getAllByRole("combobox").filter(select => within(select).queryAllByRole("option").length);
  expect(within(selects[0]).getAllByRole("option").map(option => option.value))
    .toEqual(["AwP4.0s2", "EE1s1", "EE2s2", "EiAs1", "EiAs3"]);
  expect(within(selects[1]).getAllByRole("option").map(option => option.value))
    .toEqual(["", "EE1s1", "EE2s2", "EiAs1", "EiAs3"]);
  expect(options).toHaveLength(7);
});

test("the saved-plan fallback cannot reintroduce all when the catalog is empty", () => {
  render(<SettingsPage sub="plan" filterState={filters}
    scheduleState={{ currentSchedule: "all", timetableOptions: [] }} />);
  expect(screen.getAllByRole("option").some(option => option.value === "all")).toBe(false);
});

describe("settings are a list of groups, each on its own subpage", () => {
  const flags = { personal: process.env.REACT_APP_PERSONAL_SCHEDULE };
  beforeEach(() => { process.env.REACT_APP_PERSONAL_SCHEDULE = "true"; localStorage.clear(); });
  afterEach(() => { process.env.REACT_APP_PERSONAL_SCHEDULE = flags.personal; });

  test("a group opens its subpage and the back button returns to the list", () => {
    const onSub = jest.fn();
    const props = { filterState: filters, onSub, scheduleState: { currentSchedule: "EiAs3", timetableOptions: [{ id: "EiAs3", name: "EiAs3" }] } };
    const { rerender } = render(<SettingsPage {...props} />);
    expect(screen.queryByRole("combobox", { name: "Plan zajęć" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Plan i grupy/ }));
    expect(onSub).toHaveBeenLastCalledWith("plan");
    rerender(<SettingsPage {...props} sub="plan" />);
    expect(screen.getByRole("combobox", { name: "Plan zajęć" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Wróć do ustawień" }));
    expect(onSub).toHaveBeenLastCalledWith("");
    rerender(<SettingsPage {...props} sub="integracje" />);
    expect(screen.getByRole("heading", { name: "Asystent AI i kalendarz" })).toBeVisible();
  });

  test("\"Mój plan\" opens from the list with the number of changes", () => {
    const onOpen = jest.fn();
    render(<SettingsPage filterState={filters} viewState={{ myPlan: { count: 3, proposals: 1, onOpen } }}
      scheduleState={{ currentSchedule: "EiAs3", timetableOptions: [] }} />);
    const button = screen.getByRole("button", { name: /Moje zmiany w planie/ });
    expect(button).toHaveTextContent("3");
    expect(button).toHaveTextContent("1 do zatwierdzenia");
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
  });

  test("without AI features there is no integrations group, and refreshing reports the result", async () => {
    process.env.REACT_APP_PERSONAL_SCHEDULE = "false";
    const onRefresh = jest.fn().mockRejectedValue(new Error("Brak sieci"));
    render(<SettingsPage filterState={filters} onRefresh={onRefresh} scheduleState={{ currentSchedule: "EiAs3", timetableOptions: [] }} />);
    expect(screen.queryByRole("button", { name: /Asystent AI/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Odśwież plan/ }));
    fireEvent.click(screen.getByRole("button", { name: /Odśwież plan/ }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Brak sieci")).toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AbsencesPage from "./AbsencesPage";
import AttendanceControls from "./AttendanceControls";
import { atRisk, summarize } from "./absencesLogic";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

const mark = (id, subject, date, status = "absent", group = "Lk1") => ({ event_id: id, status, faculty: "EiAs3", subject, group, date, start_time: "09:15:00", class_type: "Laboratorium" });
const subjects = [{ faculty: "EiAs3", subject: "Metrologia", groups: ["Lk1"] }, { faculty: "EiAs3", subject: "Analiza", groups: [] }, { faculty: "EiAs3", subject: "Fizyka", groups: ["Ćw2"] }];

test("absences are counted per subject against one's own limit, with a starosta's suggestion for one's group", () => {
  const summary = summarize({ subjects,
    marks: [mark("a", "Metrologia", "2026-12-15"), mark("b", "Metrologia", "2026-12-22"), mark("c", "Metrologia", "2026-12-29", "present"), mark("d", "Analiza", "2026-12-01")],
    limits: [{ faculty: "EiAs3", subject: "Metrologia", max_absences: 2 }],
    groupLimits: [{ faculty: "EiAs3", group: "Lk1", subject: "Metrologia", max_absences: 3 }, { faculty: "EiAs3", group: "Ćw1", subject: "Fizyka", max_absences: 1 }] });
  const metrologia = summary.find(entry => entry.subject === "Metrologia");
  expect(metrologia).toMatchObject({ count: 2, present: 1, limit: 2, level: "at", suggested: { max: 3, group: "Lk1" } });
  // A suggestion for another group is not one's own.
  expect(summary.find(entry => entry.subject === "Fizyka").suggested).toBeNull();
  expect(summary[0].subject).toBe("Metrologia");
  expect(atRisk(summary).map(entry => entry.subject)).toEqual(["Metrologia"]);
});

test("the counter opens the limit sheet; the starosta's suggestion is pre-filled and can be used again", async () => {
  const onSaveLimit = jest.fn().mockResolvedValue();
  const summary = summarize({ subjects, marks: [mark("a", "Metrologia", "2026-12-15")],
    groupLimits: [{ faculty: "EiAs3", group: "Lk1", subject: "Metrologia", max_absences: 3 }] });
  render(<AbsencesPage signedIn ready summary={summary} onSaveLimit={onSaveLimit} />);
  fireEvent.click(screen.getByRole("button", { name: "Ustaw limit: Metrologia" }));
  const sheet = screen.getByRole("dialog", { name: "Metrologia" });
  expect(within(sheet).getByLabelText("Limit: 3")).toBeInTheDocument();
  expect(sheet).toHaveTextContent("Starosta proponuje limit 3 (grupa Lk1) · Wpisano");
  fireEvent.click(within(sheet).getByRole("button", { name: "Więcej" }));
  fireEvent.click(within(sheet).getByRole("button", { name: "Użyj" }));
  expect(within(sheet).getByLabelText("Limit: 3")).toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole("button", { name: "Mniej" }));
  fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz mój limit" }));
  await waitFor(() => expect(onSaveLimit).toHaveBeenCalledWith({ faculty: "EiAs3", subject: "Metrologia", max: 2 }));
  // Only a starosta of the group may suggest it to the group.
  expect(within(sheet).queryByRole("button", { name: /Zaproponuj/ })).not.toBeInTheDocument();
});

test("a starosta can suggest the limit to their group", async () => {
  const onSaveLimit = jest.fn().mockResolvedValue();
  const summary = summarize({ subjects, marks: [] , limits: [{ faculty: "EiAs3", subject: "Metrologia", max_absences: 2 }] });
  render(<AbsencesPage signedIn ready summary={summary} onSaveLimit={onSaveLimit} canSuggest={(faculty, group) => group === "Lk1"} />);
  fireEvent.click(screen.getByRole("button", { name: "Limit Metrologia: 0 z 2. Zmień limit" }));
  fireEvent.click(screen.getByRole("button", { name: "Zaproponuj 2 grupie Lk1" }));
  await waitFor(() => expect(onSaveLimit).toHaveBeenCalledWith({ faculty: "EiAs3", subject: "Metrologia", group: "Lk1", max: 2 }));
});

test("Byłem / Nie byłem marks the class, a second tap removes the mark, and the count shows the limit", async () => {
  const onMark = jest.fn().mockResolvedValue();
  const ev = { event_id: "e1", title: "Metrologia" };
  const attendance = { markFor: () => ({ status: "absent" }), facultyOf: () => "EiAs3", onMark,
    summaryFor: () => ({ count: 2, limit: 2, level: "at" }) };
  render(<AttendanceControls ev={ev} attendance={attendance} />);
  expect(screen.getByRole("button", { name: "Nie byłem" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/Nieobecności z przedmiotu/)).toHaveTextContent("2 / 2");
  fireEvent.click(screen.getByRole("button", { name: "Nie byłem" }));
  await waitFor(() => expect(onMark).toHaveBeenCalledWith(ev, null));
  fireEvent.click(screen.getByRole("button", { name: "Byłem" }));
  await waitFor(() => expect(onMark).toHaveBeenLastCalledWith(ev, "present"));
});

import { fireEvent, render, screen } from "@testing-library/react";
import { PlanDateBar } from "./PlanHeader";

test("the phone's date bar changes the week and goes back to the current one", () => {
  const nav = { onPrevWeek: jest.fn(), onNextWeek: jest.fn(), onResetWeek: jest.fn(), canGoPrevWeek: true, canGoNextWeek: false,
    isCurrentWeek: false, viewedWeekRange: "05.01 - 11.01" };
  const { rerender } = render(<PlanDateBar viewMode="week" weekNavigation={nav} />);
  fireEvent.click(screen.getByRole("button", { name: "Poprzedni tydzień" }));
  expect(nav.onPrevWeek).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Następny tydzień" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "05.01 - 11.01. Wróć do bieżącego tygodnia" }));
  expect(nav.onResetWeek).toHaveBeenCalled();
  rerender(<PlanDateBar viewMode="week" weekNavigation={{ ...nav, isCurrentWeek: true }} />);
  expect(screen.getByRole("button", { name: "05.01 - 11.01, bieżący tydzień" })).toBeDisabled();
});

test("the island switches between week and day", () => {
  const onViewMode = jest.fn();
  render(<PlanDateBar viewMode="week" onViewMode={onViewMode} weekNavigation={{ viewedWeekRange: "05.01 - 11.01", isCurrentWeek: true }} />);
  fireEvent.click(screen.getByRole("button", { name: "Przełącz na widok dnia" }));
  expect(onViewMode).toHaveBeenCalledWith("day");
});

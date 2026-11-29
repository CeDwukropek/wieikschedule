import { act, renderHook } from "@testing-library/react";
import { useScheduleNavigation } from "./useScheduleNavigation";

// 2026-11-25 is a Wednesday, 2026-11-28 a Saturday, 2026-11-29 a Sunday.
const at = iso => new Date(`${iso}T10:00:00`);

test("opens on the current week, whatever week was viewed before", () => {
  const { result } = renderHook(() => useScheduleNavigation({ today: at("2026-11-25"), savedSettings: { weekOffset: 3 } }));
  expect(result.current.weekOffset).toBe(0);
  expect(result.current.daySelection.selection).toBe("0:2");
  expect(result.current.weekNavigation.isCurrentWeek).toBe(true);
});

test("on a free weekend opens on next week and its Monday", () => {
  const { result } = renderHook(() => useScheduleNavigation({ today: at("2026-11-28") }));
  expect(result.current.weekOffset).toBe(1);
  expect(result.current.daySelection.selection).toBe("1:0");
  expect(result.current.weekNavigation.isCurrentWeek).toBe(true);
  expect(result.current.dayNavigation.isCurrentDay).toBe(true);
});

test("stays on this week when something is left on the weekend", () => {
  const busyDay = date => date === "2026-11-29";
  const { result } = renderHook(() => useScheduleNavigation({ today: at("2026-11-28"), busyDay, showWeekend: () => true }));
  expect(result.current.weekOffset).toBe(0);
  expect(result.current.daySelection.selection).toBe("0:5");
});

test("on Sunday an entry already past on Saturday does not hold this week", () => {
  const busyDay = date => date === "2026-11-28";
  const { result } = renderHook(() => useScheduleNavigation({ today: at("2026-11-29"), busyDay, showWeekend: () => true }));
  expect(result.current.weekOffset).toBe(1);
});

test("entries loaded later move the default until the user navigates", () => {
  const { result, rerender } = renderHook(busyDay => useScheduleNavigation({ today: at("2026-11-28"), busyDay }), {
    initialProps: () => false,
  });
  expect(result.current.weekOffset).toBe(1);
  rerender(date => date === "2026-11-28");
  expect(result.current.weekOffset).toBe(0);
  act(() => result.current.weekNavigation.onNextWeek());
  rerender(() => false);
  expect(result.current.weekOffset).toBe(1);
  rerender(date => date === "2026-11-28");
  expect(result.current.weekOffset).toBe(1);
});

test.each(["next", "prev", "select", "reset"])("a later re-render preserves manual %s navigation", action => {
  const { result, rerender } = renderHook(props => useScheduleNavigation({ today: at("2026-11-25"), ...props }), { initialProps: {} });
  act(() => {
    if (action === "next") result.current.weekNavigation.onNextWeek();
    if (action === "prev") result.current.weekNavigation.onPrevWeek();
    if (action === "select") result.current.weekSelection.onChange(4);
    if (action === "reset") result.current.weekNavigation.onResetWeek();
  });
  const selected = result.current.weekOffset;
  rerender({ showWeekend: () => false });
  expect(result.current.weekOffset).toBe(selected);
});

test("late timetable bounds preserve a manually selected week within the range", () => {
  const today = at("2026-11-25");
  const { result, rerender } = renderHook(props => useScheduleNavigation({ today, ...props }), { initialProps: {} });
  act(() => result.current.weekNavigation.onNextWeek());
  const start = result.current.selectedDayWeekStart;
  const end = new Date(start);
  end.setDate(end.getDate() + 21);
  const iso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  rerender({ minDate: iso(start), maxDate: iso(end) });
  expect(result.current.weekOffset).toBe(1);
});

test("loaded timetable bounds still clamp weeks outside the available plan", () => {
  const today = at("2026-11-25");
  const { result, rerender } = renderHook(props => useScheduleNavigation({ today, ...props }), {
    initialProps: {},
  });
  act(() => result.current.weekSelection.onChange(20));
  const start = result.current.selectedDayWeekStart;
  const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  rerender({ minDate: date, maxDate: date });
  expect(result.current.weekOffset).toBe(0);
});

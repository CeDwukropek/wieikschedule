import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDate, getWeekStart, parseDaySelection, toIsoDate, WEEKDAYS, WEEKEND } from "../../../utils/date";

const NO_WEEKEND = () => false;
// showWeekend(weekStart) tells whether a week's Saturday and Sunday are offered in the day view.
// busyDay(isoDate) tells whether a weekend day has classes or entries; on a free weekend the app opens on next week.
export function useScheduleNavigation({ minDate, maxDate, showWeekend = NO_WEEKEND, busyDay = NO_WEEKEND, today: givenToday }) {
  const [today] = useState(() => givenToday || new Date());
  const thisWeekStart = useMemo(() => getWeekStart(today), [today]);
  const todayIndex = (today.getDay() + 6) % 7;
  // On Saturday or Sunday with nothing left on the weekend, the coming week is the one that matters.
  const freeWeekend = todayIndex >= 5 && Array.from({ length: 7 - todayIndex }, (_, i) => {
    const date = new Date(today);
    date.setDate(date.getDate() + i);
    return toIsoDate(date);
  }).every(date => !busyDay(date));
  const defaultWeek = freeWeekend ? 1 : 0;
  const defaultDay = freeWeekend ? 0 : todayIndex <= 4 || showWeekend(thisWeekStart) ? todayIndex : 4;
  const defaultSelection = `${defaultWeek}:${defaultDay}`;
  const [weekOffset, setWeekOffset] = useState(defaultWeek);
  const [selection, setSelectionState] = useState(defaultSelection);
  const hasNavigated = useRef(false);
  const hasPickedDay = useRef(false);
  const changeWeek = useCallback(value => {
    hasNavigated.current = true;
    setWeekOffset(value);
  }, []);
  const setSelection = useCallback(value => {
    hasPickedDay.current = true;
    setSelectionState(value);
  }, []);

  // Classes and entries arrive after the first render; follow them until the user navigates.
  useEffect(() => {
    if (!hasNavigated.current) setWeekOffset(defaultWeek);
  }, [defaultWeek]);
  useEffect(() => {
    if (!hasPickedDay.current) setSelectionState(defaultSelection);
  }, [defaultSelection]);

  const getWeekStartByOffset = useCallback(offset => {
    const start = new Date(thisWeekStart);
    start.setDate(start.getDate() + Number(offset || 0) * 7);
    return start;
  }, [thisWeekStart]);

  const getRangeByOffset = useCallback(offset => {
    const start = getWeekStartByOffset(offset);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return `${formatDate(start)} - ${formatDate(end)}`;
  }, [getWeekStartByOffset]);

  const getOffset = useCallback(value => {
    if (!value) return null;
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return null;
    return Math.round((getWeekStart(date) - thisWeekStart) / (7 * 24 * 60 * 60 * 1000));
  }, [thisWeekStart]);

  const minOffset = getOffset(minDate) ?? Number.NEGATIVE_INFINITY;
  const maxOffset = getOffset(maxDate) ?? Number.POSITIVE_INFINITY;
  useEffect(() => {
    setWeekOffset(offset => Math.min(Math.max(offset, minOffset), maxOffset));
  }, [minOffset, maxOffset, weekOffset]);

  const offsets = useMemo(() => {
    if (!Number.isFinite(minOffset) || !Number.isFinite(maxOffset)) return null;
    return Array.from({ length: Math.max(0, maxOffset - minOffset + 1) }, (_, i) => minOffset + i);
  }, [minOffset, maxOffset]);
  const weekOptions = useMemo(() => (offsets || [-1, 0, 1])
    .map(value => ({ value, label: getRangeByOffset(value) })), [offsets, getRangeByOffset]);
  const dayOptions = useMemo(() => (offsets || [0, 1]).flatMap(offset =>
    (showWeekend(getWeekStartByOffset(offset)) ? [...WEEKDAYS, ...WEEKEND] : WEEKDAYS).map((label, day) => {
      const date = getWeekStartByOffset(offset);
      date.setDate(date.getDate() + day);
      return { value: `${offset}:${day}`, label, date: formatDate(date) };
    })), [offsets, getWeekStartByOffset, showWeekend]);

  useEffect(() => {
    if (!dayOptions.length || dayOptions.some(option => option.value === selection)) return;
    setSelectionState(dayOptions.some(option => option.value === defaultSelection) ? defaultSelection : dayOptions[0].value);
  }, [dayOptions, defaultSelection, selection]);

  const selected = parseDaySelection(selection, defaultDay);
  const viewedWeekStart = useMemo(() => getWeekStartByOffset(weekOffset), [getWeekStartByOffset, weekOffset]);
  const selectedDayWeekStart = useMemo(() => getWeekStartByOffset(selected.weekOffset), [getWeekStartByOffset, selected.weekOffset]);
  const dayIndex = Math.max(0, dayOptions.findIndex(option => option.value === selection));
  const selectedOption = dayOptions[dayIndex];

  return {
    weekOffset,
    viewedWeekStart,
    selectedDayWeekStart,
    weekNavigation: {
      viewedWeekRange: getRangeByOffset(weekOffset),
      isCurrentWeek: weekOffset === defaultWeek,
      canGoPrevWeek: weekOffset > minOffset,
      canGoNextWeek: weekOffset < maxOffset,
      onPrevWeek: () => changeWeek(offset => Math.max(offset - 1, minOffset)),
      onNextWeek: () => changeWeek(offset => Math.min(offset + 1, maxOffset)),
      onResetWeek: () => changeWeek(defaultWeek),
    },
    weekSelection: { options: weekOptions, selection: weekOffset, onChange: changeWeek },
    dayNavigation: {
      currentDayLabel: selectedOption ? `${selectedOption.label} ${selectedOption.date}` : "",
      isCurrentDay: selection === defaultSelection,
      canGoPrevDay: dayIndex > 0,
      canGoNextDay: dayIndex < dayOptions.length - 1,
      onPrevDay: () => { if (dayIndex > 0) setSelection(dayOptions[dayIndex - 1].value); },
      onNextDay: () => { if (dayIndex < dayOptions.length - 1) setSelection(dayOptions[dayIndex + 1].value); },
      onResetDay: () => setSelection(defaultSelection),
    },
    daySelection: { options: dayOptions, selection, onChange: setSelection },
  };
}

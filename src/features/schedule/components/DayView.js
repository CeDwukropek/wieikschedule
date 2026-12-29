import { parseDaySelection, toIsoDate } from "../../../utils/date";
import React, { useEffect, useMemo, useState, forwardRef } from "react";
import EventCard from "./EventCard";
import EventDetailsDialog from "./EventDetailsDialog";
import EventTooltipWrapper from "./EventTooltipWrapper";
import { createTimeSlots } from "../logic/timeSlots";
import { buildEventLayout } from "../logic/eventLayout";
import { tileKey } from "../logic/eventIdentity";
import DayStrip from "../../plan-items/DayStrip";
import { minutesLabel, useSlotSelection } from "../../plan-items/useSlotSelection";
import { slotTerm } from "../../plan-items/planItemEditing";
import { useNow } from "../hooks/useNow";
import { hasEnded, nowFraction } from "../logic/timeMarks";
import "./ScheduleView.css";

const DayView = forwardRef(function DayView(
  {
    events,
    subjects = {},
    selection: externalSelection,
    weekStart,
    planActions,
    strip = {},
    onOpenItem,
    onItemState,
    itemActions,
    onCreateAt,
    dimPast = false,
    onBrowse,
    attendance,
  },
  ref,
) {
  const startHour = 7;
  const endHour = 22;
  const slotMinutes = 15;
  const slotsPerHour = 60 / slotMinutes;
  const totalSlots = (endHour - startHour) * slotsPerHour;
  const today = React.useMemo(() => new Date(), []);
  // weekday index of today (Monday = 0) - used to detect "today"
  const defaultDayIndex = useMemo(() => (today.getDay() + 6) % 7, [today]);

  const selection = externalSelection;
  const { dayIndex: selectedDayIndex, weekOffset: selectedWeekOffset } = parseDaySelection(selection, defaultDayIndex);

  const eventsForDay = useMemo(
    () => events.filter((e) => e.day === selectedDayIndex),
    [events, selectedDayIndex],
  );
  const timeSlots = useMemo(
    () => createTimeSlots(startHour, endHour, slotMinutes),
    [startHour, endHour, slotMinutes],
  );
  const positionedEvents = useMemo(
    () => buildEventLayout(eventsForDay, { startHour, endHour }),
    [eventsForDay, startHour, endHour],
  );

  // highlight if the displayed day is today in the current week
  const isTodayDisplayed =
    selectedWeekOffset === 0 && selectedDayIndex === defaultDayIndex;
  // The dialog follows the tile through recomputed events and closes when it is gone or the day changes.
  const [selectedKey, setSelectedKey] = useState(null);
  useEffect(() => setSelectedKey(null), [selection]);
  const selectedEvent = selectedKey ? events.find(ev => tileKey(ev) === selectedKey) || null : null;
  const setSelectedEvent = ev => setSelectedKey(ev ? tileKey(ev) : null);
  const displayedDate = weekStart
    ? new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + selectedDayIndex) : null;
  const now = useNow();
  const displayedIso = displayedDate ? toIsoDate(displayedDate) : "";
  // The displayed date decides (the page may stay open past midnight); the selection only without one.
  const isToday = displayedIso ? displayedIso === toIsoDate(now) : isTodayDisplayed;
  const nowAt = isToday ? nowFraction(now, startHour, endHour) : null;

  const openDetails = ev => ev.planItem ? onOpenItem?.(ev.planItem) : setSelectedEvent(ev);
  const { selection: newSlot, handlers } = useSlotSelection(onCreateAt && displayedDate && ((day, from, to) =>
    onCreateAt(slotTerm(toIsoDate(displayedDate), from, to - from > 15 ? to : from))), { startHour, endHour });
  return (
    <div>
      {strip[selectedDayIndex]?.length > 0 && <div className="day-view-strip">
        <DayStrip items={strip[selectedDayIndex]} limit={4} onOpen={item => onOpenItem?.(item)} />
      </div>}
      <style>{`
        .day-grid {
          display: grid;
          grid-template-columns: 40px minmax(0, 1fr);
          grid-template-rows: repeat(${totalSlots}, 1rem);
        }
      `}</style>

      <div
        ref={ref}
        className={`day-grid relative bg-neutral-900 text-gray-200 rounded-lg border border-neutral-700 overflow-hidden ${
          isToday ? "is-today" : ""
        }`}
      >
        {/* time column */}
        {Array.from({ length: endHour - startHour }, (_, i) => (
          <div
            key={i}
            className="flex justify-end pr-2 text-xs text-gray-400 border-t border-neutral-700 bg-neutral-900 border-r"
            style={{
              gridColumn: 1,
              gridRow: `${i * slotsPerHour + 1} / ${(i + 1) * slotsPerHour + 1}`,
            }}
          >
            <span className="mt-[0.25em]">{startHour + i}:00</span>
          </div>
        ))}

        {/* single day column background slots */}
        {timeSlots.map((slot) => {
          const isHourBoundary = slot.index % slotsPerHour === 0;
          const hourBlock = Math.floor(slot.index / slotsPerHour);

          return (
            <div
              key={`day-${selectedDayIndex}-${slot.index}`}
              className={`day-time-slot border-l border-neutral-800 border-t ${
                isHourBoundary ? "border-neutral-700" : "border-neutral-800"
              } ${hourBlock % 2 === 0 ? "day-hour-even" : ""}`}
              style={{
                gridColumn: 2,
                gridRow: slot.index + 1,
              }}
            />
          );
        })}

        {/* absolute overlay with collision-aware event columns */}
        <div
          className={`day-events-overlay${onCreateAt && displayedDate ? " is-creatable" : ""}`}
          {...handlers(selectedDayIndex)}
          style={{
            gridColumn: 2,
            gridRow: `1 / span ${totalSlots}`,
          }}
        >
          {positionedEvents.map(
            ({ ev, startMinutes, endMinutes, column, columnCount }, idx) => {
              const startOffset = startMinutes - startHour * 60;
              const duration = endMinutes - startMinutes;
              const topSlots = startOffset / slotMinutes;
              const heightSlots = duration / slotMinutes;
              const width = 100 / columnCount;
              const left = column * width;
              const uniqueKey = `day-${selectedDayIndex}-${ev.id}-${ev.start}-${ev.end}-${ev.room}-${idx}`;

              return (
                <div
                  key={uniqueKey}
                  className="day-event-item"
                  data-past={(dimPast && hasEnded(displayedIso, ev.end, now)) || undefined}
                  style={{
                    top: `${topSlots}rem`,
                    height: `${heightSlots}rem`,
                    left: `calc(${left}% + 1px)`,
                    width: `calc(${width}% - 2px)`,
                  }}
                >
                  {ev.planItem ? <EventCard ev={ev} subjects={subjects} onOpenDetails={openDetails} /> : (
                    <EventTooltipWrapper ev={ev}>
                      <EventCard
                        ev={ev}
                        subjects={subjects}
                        onOpenDetails={displayedDate ? openDetails : undefined}
                      />
                    </EventTooltipWrapper>
                  )}
                </div>
              );
            },
          )}
          {nowAt !== null && <div className="grid-now-line" data-now aria-hidden="true" style={{ top: `${nowAt * 100}%` }} />}
          {newSlot && <div className="grid-new-slot" aria-hidden="true" style={{
            top: `${(newSlot.from - startHour * 60) / slotMinutes}rem`, height: `${(newSlot.to - newSlot.from) / slotMinutes}rem`,
          }}>{minutesLabel(newSlot.from)}–{minutesLabel(newSlot.to)}</div>}
        </div>

        {isToday ? (
          <div className="day-today-badge pointer-events-none absolute right-3 top-3 z-30 text-xs px-2 py-0.5 rounded">
            Dzisiaj
          </div>
        ) : null}
      </div>
      {selectedEvent && displayedDate && <EventDetailsDialog
        ev={selectedEvent}
        subjects={subjects}
        date={displayedDate}
        onClose={() => setSelectedEvent(null)}
        planActions={planActions}
        onItemState={onItemState}
        itemActions={itemActions}
        onBrowse={onBrowse}
        attendance={attendance}
      />}
    </div>
  );
});

export default DayView;

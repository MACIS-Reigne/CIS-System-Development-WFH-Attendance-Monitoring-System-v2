import { useState, useCallback, useEffect } from "react";
import { endOfYear, format, startOfWeek, endOfWeek, startOfYear } from "date-fns";
import { cn } from "@/lib/utils";
import { EventCalendarHeader } from "./EventCalendarHeader";
import { EventCalendarSidebar } from "./EventCalendarSidebar";
import { YearView } from "./YearView";
import { MonthView } from "./MonthView";
import { WeekView } from "./WeekView";
import { DayView } from "./DayView";
import { EventFormDialog } from "./EventFormDialog";
import { getMonthGrid } from "./utils";

export function EventCalendar({
  events,
  onEventCreate,
  onEventUpdate,
  onEventDelete,
  defaultView = "month",
  defaultDate,
  currentDate: controlledDate,
  onDateChange,
  showSidebar = true,
  readOnly = false,
  onRangeChange,
  className,
}) {
  const [internalDate, setInternalDate] = useState(defaultDate ?? new Date());
  const currentDate = controlledDate ?? internalDate;
  const [view, setView] = useState(defaultView);
  const [sidebarOpen, setSidebarOpen] = useState(showSidebar);
  // Form dialog state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [formDefaultDate, setFormDefaultDate] = useState();
  const [formDefaultTime, setFormDefaultTime] = useState();
  const updateCurrentDate = useCallback((date) => {
    if (controlledDate === undefined) setInternalDate(date);
    onDateChange?.(date);
  }, [controlledDate, onDateChange]);

  useEffect(() => {
    if (!onRangeChange) return;

    let from = currentDate;
    let to = currentDate;
    if (view === "year") {
      from = startOfYear(currentDate);
      to = endOfYear(currentDate);
    } else if (view === "month") {
      const weeks = getMonthGrid(currentDate);
      from = weeks[0][0];
      to = weeks[weeks.length - 1][6];
    } else if (view === "week") {
      from = startOfWeek(currentDate);
      to = endOfWeek(currentDate);
    }
    onRangeChange({ from: format(from, "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") });
  }, [currentDate, view, onRangeChange]);
  const openCreateDialog = useCallback((date, time) => {
    setEditingEvent(null);
    setFormDefaultDate(date);
    setFormDefaultTime(time);
    setFormOpen(true);
  }, []);
  const openEditDialog = useCallback((event) => {
    setEditingEvent(event);
    setFormDefaultDate(undefined);
    setFormDefaultTime(undefined);
    setFormOpen(true);
  }, []);

  function handleFormSubmit(data) {
    if (data.id) {
      onEventUpdate?.({ ...data, id: data.id });
    } else {
      onEventCreate?.(data);
    }
  }
  function handleDateClick(date) {
    openCreateDialog(date);
  }
  function handleSlotClick(date, time) {
    openCreateDialog(date, time);
  }
  function handleSidebarDateSelect(date) {
    updateCurrentDate(date);
  }
  function handleDelete(eventId) {
    onEventDelete?.(eventId);
  }

  return (
    <div
      className={cn("flex h-full flex-col overflow-hidden rounded-lg border bg-card", className)}
    >
      {/* Header */}
      <EventCalendarHeader
        currentDate={currentDate}
        view={view}
        sidebarOpen={sidebarOpen}
        onDateChange={updateCurrentDate}
        onViewChange={setView}
        onToggleSidebar={() => setSidebarOpen((p) => !p)}
      />

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        {sidebarOpen && (
        <div data-guide-target="dashboard-calendar-sidebar" className="hidden md:flex">
            <EventCalendarSidebar
              currentDate={currentDate}
              events={events}
              onDateSelect={handleSidebarDateSelect}
              onAddEvent={readOnly ? undefined : () => openCreateDialog()}
            />
          </div>
        )}

        {/* Main view */}
        <div data-guide-target="dashboard-calendar-view" className="flex min-w-0 flex-1 overflow-hidden">
          {view === "year" && (
            <YearView
              currentDate={currentDate}
              events={events}
              onMonthClick={(date) => {
                updateCurrentDate(date);
                setView("month");
              }}
            />
          )}
          {view === "month" && (
            <MonthView
              currentDate={currentDate}
              events={events}
              onDateClick={readOnly ? undefined : handleDateClick}
              onDateSelect={updateCurrentDate}
              onEventEdit={readOnly ? undefined : openEditDialog}
              onEventDelete={readOnly ? undefined : handleDelete}
            />
          )}
          {view === "week" && (
            <WeekView
              currentDate={currentDate}
              events={events}
              onSlotClick={readOnly ? undefined : handleSlotClick}
              onEventEdit={readOnly ? undefined : openEditDialog}
              onEventDelete={readOnly ? undefined : handleDelete}
            />
          )}
          {view === "day" && (
            <DayView
              currentDate={currentDate}
              events={events}
              onSlotClick={readOnly ? undefined : handleSlotClick}
              onEventEdit={readOnly ? undefined : openEditDialog}
              onEventDelete={readOnly ? undefined : handleDelete}
            />
          )}
        </div>
      </div>

      {/* Event form dialog */}
      {!readOnly && <EventFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        event={editingEvent}
        defaultDate={formDefaultDate}
        defaultTime={formDefaultTime}
        onSubmit={handleFormSubmit}
      />}
    </div>
  );
}

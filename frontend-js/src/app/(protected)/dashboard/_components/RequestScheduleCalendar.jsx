"use client";

import { useCallback, useMemo, useState } from "react";
import { addDays, format, parseISO, startOfDay } from "date-fns";
import { Building2, Home, Users } from "lucide-react";
import useSWR from "swr";
import { DashboardCard } from "@/components/custom/DashboardCard";
import { AppLoader } from "@/components/custom/AppLoader";
import { EventCalendar } from "@/components/custom/EventCalendar";
import { MessageBox } from "@/components/custom/MessageBox";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fetchCalendarSchedules } from "@/features/requests/api";
import { useAuthContext } from "@/lib/auth/AuthHook";

function requestToEvent(row) {
  const day = parseISO(row.request_date);
  if (Number.isNaN(day.getTime())) return null;

  const parseTime = (value) => {
    const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
  };

  const parsedStart = parseTime(row.request_time_in);
  const parsedEnd = parseTime(row.request_time_out);
  const allDay = !parsedStart || !parsedEnd;
  const start = allDay ? day : parsedStart;
  let end = allDay ? addDays(day, 1) : parsedEnd;
  if (!allDay && end <= start) end = addDays(end, 1);

  const status = row.isCancelled
    ? "Cancelled"
    : Number(row.status) === 2
      ? "Approved"
      : [0, 1].includes(Number(row.status))
        ? "Pending"
        : "Unclassified";
  const color = row.isCancelled
    ? "destructive"
    : status === "Approved"
      ? "success"
      : status === "Pending"
        ? "warning"
        : "secondary";
  const statusPriority = row.isCancelled
    ? 0
    : Number(row.status) === 2
      ? 3
      : Number(row.status) === 1
        ? 2
        : Number(row.status) === 0
          ? 1
          : -1;

  return {
    id: row.id,
    title: row.name?.trim() || `Request ${row.transaction_id ?? ""}`,
    description: "",
    start,
    end,
    allDay,
    color,
    statusPriority,
  };
}

function groupCalendarEvents(rows) {
  const groups = new Map();

  for (const row of rows) {
    const event = requestToEvent(row);
    if (!event) continue;

    const employeeNo = row.empnum?.trim() ?? "";
    const employeeName = row.name?.trim().toLowerCase() ?? "";
    const employeeKey = employeeNo
      ? employeeNo.toLowerCase()
      : employeeName || `request-${row.id}`;
    const date = row.request_date;
    const key = `${employeeKey}-${date}`;
    let group = groups.get(key);

    if (!group) {
      group = {
        ...event,
        id: key,
        date,
        schedules: new Set(),
        hasAllDaySchedule: false,
      };
      groups.set(key, group);
    }

    const schedule = event.allDay
      ? "All day"
      : `${format(event.start, "h:mm a")} – ${format(event.end, "h:mm a")}`;
    group.schedules.add(schedule);
    group.hasAllDaySchedule ||= event.allDay;

    if (!group.allDay && !event.allDay) {
      if (event.start < group.start) group.start = event.start;
      if (event.end > group.end) group.end = event.end;
    }

    if (event.statusPriority > group.statusPriority) {
      group.color = event.color;
      group.statusPriority = event.statusPriority;
    }
  }

  return [...groups.values()].map((group) => {
    const schedules = [...group.schedules];
    const allDay = group.hasAllDaySchedule;
    const day = parseISO(group.date);

    return {
      id: group.id,
      title: group.title,
      description: schedules.length > 1 ? `Schedules: ${schedules.join(", ")}` : "",
      start: allDay ? startOfDay(day) : group.start,
      end: allDay ? addDays(startOfDay(day), 1) : group.end,
      allDay,
      color: group.color,
    };
  });
}

function displayTime(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!match) return "Time not set";

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "Time not set";
  const hour = hours % 12 || 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

function requestStatus(row) {
  if (row.isCancelled) return { label: "Cancelled", variant: "destructive", priority: 0 };
  if (Number(row.status) === 2) return { label: "Approved", variant: "success", priority: 3 };
  if (Number(row.status) === 1) return { label: "Final approval", variant: "warning", priority: 2 };
  if (Number(row.status) === 0) return { label: "For approval", variant: "warning", priority: 1 };
  return { label: "Unclassified", variant: "outline", priority: -1 };
}

function groupRequestsByEmployee(rows) {
  const people = new Map();

  for (const row of rows) {
    const employeeNo = row.empnum?.trim() ?? "";
    const key = employeeNo ? employeeNo.toLowerCase() : `request-${row.id}`;
    let person = people.get(key);
    if (!person) {
      person = {
        key,
        name: row.name?.trim() || "Unknown employee",
        employeeNo,
        department: row.department || "Unassigned",
        section: row.section || "",
        schedules: [],
        status: null,
      };
      people.set(key, person);
    }

    const status = requestStatus(row);
    if (!person.status || status.priority > person.status.priority) {
      person.status = status;
      person.schedules = [];
    }

    if (status.priority === person.status.priority) {
      const schedule = `${displayTime(row.request_time_in)} – ${displayTime(row.request_time_out)}`;
      if (!person.schedules.includes(schedule)) person.schedules.push(schedule);
    }
  }

  return [...people.values()];
}

export function RequestScheduleCalendar() {
  const { user } = useAuthContext();
  const profile = user?.data?.profile;
  const roles = user?.data?.roles ?? [];
  const isBasicUser = roles.some((role) => role.key === "basic_user");
  const canViewAllDepartments = !isBasicUser && roles.some((role) => ["admin", "super_admin"].includes(role.key));
  const [range, setRange] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [department, setDepartment] = useState("all");

  const handleRangeChange = useCallback((nextRange) => {
    setRange((previous) =>
      previous?.from === nextRange.from && previous?.to === nextRange.to ? previous : nextRange,
    );
  }, []);

  const selectedDateKey = format(selectedDate, "yyyy-MM-dd");
  const employeeKey = profile?.employee_no ?? profile?.empnum ?? "";
  const mine = isBasicUser;

  const { data, error, isLoading } = useSWR(
    profile && range
      ? ["/api/requests/calendar", employeeKey, range.from, range.to, canViewAllDepartments ? department : "", mine]
      : null,
    ([, , from, to, selectedDepartment, showMine]) =>
      fetchCalendarSchedules({
        from,
        to,
        department: selectedDepartment === "all" ? "" : selectedDepartment,
        mine: showMine,
      }),
  );

  const events = useMemo(() => groupCalendarEvents(data?.items ?? []), [data]);
  const departments = data?.departments ?? [];
  const selectedSummary = data?.summary?.find((day) => day.date === selectedDateKey) ?? {
    date: selectedDateKey,
    wfh_count: 0,
    onsite_count: 0,
    total_count: 0,
  };
  const selectedRequests = (data?.items ?? []).filter((row) => row.request_date === selectedDateKey);
  const people = useMemo(() => groupRequestsByEmployee(selectedRequests), [selectedRequests]);

  return (
    <section className="space-y-4">
      {/* <div>
        <h2 className="text-xl font-semibold">Daily WFH monitoring</h2>
        <p className="text-sm text-muted-foreground">
          {canViewAllDepartments
            ? "Monitor approved and pending schedules across departments."
            : isBasicUser
              ? "Showing your WFH requests."
              : `Showing schedules for ${profile?.department || "your department"}.`}
        </p>
      </div> */}

      <div className="flex flex-wrap items-center gap-3">
        {canViewAllDepartments ? (
          <Select value={department} onValueChange={setDepartment}>
            <SelectTrigger className="min-w-56 bg-card" aria-label="Filter by department">
              <SelectValue placeholder="All departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All departments</SelectItem>
              {departments.map((name) => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : isBasicUser ? (
          <span className="text-sm text-muted-foreground">My Schedule</span>
        ) : (
          <span className="text-sm text-muted-foreground">
            Department: {profile?.department || "Unassigned"}
          </span>
        )}
        {isLoading && data && <AppLoader label="Updating schedules…" variant="inline" />}
      </div>

      {error && <MessageBox variant="error">Unable to load schedules. Please try again.</MessageBox>}

      <Card>
        <CardHeader>
          <CardTitle>Daily Summary</CardTitle>
          <CardDescription>
            {format(selectedDate, "EEEE, MMMM d, yyyy")} 
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
              <DashboardCard
              value={isLoading ? "—" : String(selectedSummary.total_count)}
              label="Total"
              icon={Users}
              variant="primary"
              className="shadow-sm"
            />
            <DashboardCard
              value={isLoading ? "—" : String(selectedSummary.wfh_count)}
              label="WFH"
              icon={Home}
              variant="success"
              className="shadow-sm"
            />
            <DashboardCard
              value={isLoading ? "—" : String(selectedSummary.onsite_count)}
              label="Onsite"
              icon={Building2}
              variant="info"
              className="shadow-sm"
            />
          
          </div>
        </CardContent>
      </Card>


      <div>
        {isLoading && !data ? (
          <AppLoader label="Loading schedules…" className="min-h-[720px]" />
        ) : (
          <EventCalendar
            events={events}
            readOnly
            currentDate={selectedDate}
            onDateChange={setSelectedDate}
            onRangeChange={handleRangeChange}
            className="h-[720px]"
          />
        )}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Staffing Details</CardTitle>
          <CardDescription>
            {people.length} {people.length === 1 ? "employee" : "employees"} with requests
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && !data ? (
            <AppLoader label="Loading staffing details…" />
          ) : people.length === 0 ? (
            <p className="rounded-md border px-3 py-5 text-center text-sm text-muted-foreground">
              No requests for this day.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Department / section</TableHead>
                  <TableHead>Schedule</TableHead>
                  <TableHead>Day status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => (
                  <TableRow key={person.key}>
                    <TableCell>
                      <div className="font-medium">{person.name}</div>
                      <div className="text-xs text-muted-foreground">{person.employeeNo || "No employee number"}</div>
                    </TableCell>
                    <TableCell>
                      <div>{person.department}</div>
                      <div className="text-xs text-muted-foreground">{person.section || "—"}</div>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="space-y-1">
                        {person.schedules.map((schedule) => <div key={schedule}>{schedule}</div>)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={person.status.variant}>{person.status.label}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

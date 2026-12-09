"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Check, LogIn, LogOut } from "lucide-react";
import { MessageBox } from "@/components/custom/MessageBox";
import { AttendancePageSkeleton } from "@/components/custom/PageSkeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitAttendancePunch } from "@/features/attendance/api";
import { useTodayAttendance } from "@/features/attendance/hooks";

function formatAttendanceDate(date) {
  if (!date) return "Today";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatTime(time) {
  if (!time) return "Not recorded";
  const [hour, minute] = time.split(":").map(Number);
  const date = new Date(Date.UTC(2000, 0, 1, hour, minute));
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

function getErrorMessage(error) {
  return (
    error?.response?.data?.message ?? "The attendance action could not be saved. Please try again."
  );
}

export default function AttendancePage() {
  const { data, error, isLoading, mutate } = useTodayAttendance();
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [timeInOpen, setTimeInOpen] = useState(false);
  const [timeOutOpen, setTimeOutOpen] = useState(false);
  const [accomplishments, setAccomplishments] = useState("");

  async function handlePunch(action, payload = {}) {
    setWorking(true);
    setActionError("");
    try {
      await submitAttendancePunch(action, payload);
      await mutate();
      if (action === "time-in") {
        setTimeInOpen(false);
      } else if (action === "time-out") {
        setTimeOutOpen(false);
        setAccomplishments("");
      }
    } catch (punchError) {
      setActionError(getErrorMessage(punchError));
      await mutate();
    } finally {
      setWorking(false);
    }
  }

  if (isLoading && !data) {
    return <div data-guide-state="loading"><AttendancePageSkeleton /></div>;
  }

  const canTimeOut = Boolean(data?.can_time_out);
  const canTimeIn = Boolean(data?.can_time_in);
  const completed = Boolean(data?.time_in && data?.time_out);
  const hasStarted = Boolean(data?.time_in);
  const status = isLoading
    ? { label: "Loading", description: "Loading today’s attendance…", tone: "muted" }
    : error && !data
      ? { label: "Unavailable", description: "Refresh the page to try again.", tone: "muted" }
      : completed
        ? { label: "Complete", description: "Your attendance is complete.", tone: "success" }
        : canTimeOut
          ? { label: "In progress", description: "Time out when you finish work.", tone: "primary" }
          : canTimeIn
            ? { label: "Ready", description: "Time in to start your day.", tone: "primary" }
            : {
                label: "Unavailable",
                description: "No approved WFH request for today.",
                tone: "muted",
              };
  const guideState = error && !data
    ? "error"
    : completed
      ? "complete"
      : canTimeOut
        ? "in-progress"
        : canTimeIn
          ? "ready"
          : "unavailable";

  return (
    <main data-guide-state={guideState} className="mx-auto max-w-8xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Attendance</h1>
          <p className="text-sm text-muted-foreground">
            {formatAttendanceDate(data?.date)}
          </p>
        </div>
        <Button asChild variant="outline" className="gap-2">
          <Link href="/attendance/logs" data-guide-target="attendance-logs-link">
            View logs <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </header>

      {error && (
        <div data-guide-target="attendance-error">
          <MessageBox variant="error" title="Unable to load attendance">
            Today’s WFH attendance could not be loaded. Refresh the page and try again.
          </MessageBox>
        </div>
      )}
      {actionError && (
        <MessageBox variant="error" title="Attendance was not saved">
          {actionError}
        </MessageBox>
      )}

      <Card className="overflow-hidden py-0">
        <div className="bg-card px-5 py-7 sm:px-8 sm:py-9">
          <div data-guide-target="attendance-status" className="max-w-xl space-y-4">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${status.tone === "success" ? "border-success/25 bg-success/10 text-success" : status.tone === "primary" ? "border-primary/25 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground"}`}
            >
              <span
                className={`size-1.5 rounded-full ${status.tone === "success" ? "bg-success" : status.tone === "primary" ? "bg-primary" : "bg-muted-foreground"}`}
              />
              {status.label}
            </span>
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Today’s Attendance</h2>
              <p className="text-sm leading-6 text-muted-foreground">{status.description}</p>
            </div>
            {!isLoading && !data?.approved && canTimeOut && (
              <p className="rounded-md border border-info/30 bg-info/10 px-3 py-2 text-sm leading-5">
                Approval changed. You can still time out today.
              </p>
            )}
          </div>
          {(canTimeIn || canTimeOut) && (
            <div className="mt-7">
              {canTimeIn && (
                <Button
                  data-guide-target="attendance-time-in"
                  size="lg"
                  className="w-full sm:w-auto"
                  disabled={working || isLoading}
                  onClick={() => {
                    setActionError("");
                    setTimeInOpen(true);
                  }}
                >
                  <LogIn className="size-4" aria-hidden="true" /> Time in
                </Button>
              )}
              {canTimeOut && (
                <Button
                  data-guide-target="attendance-time-out"
                  size="lg"
                  className="w-full sm:w-auto"
                  disabled={working || isLoading}
                  onClick={() => {
                    setActionError("");
                    setTimeOutOpen(true);
                  }}
                >
                  <LogOut className="size-4" aria-hidden="true" /> Time out
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <Card data-guide-target="attendance-recorded-times">
          <CardHeader>
            <CardTitle className="text-base">Recorded Times</CardTitle>
          </CardHeader>
          <CardContent>
            <ol
              className="relative space-y-8 border-l border-border pb-1 pl-7 ml-3"
              aria-label="Attendance progress"
            >
              <li className="relative flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`absolute -left-[2.45rem] flex size-6 items-center justify-center rounded-full border-2 border-card ${hasStarted ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {hasStarted ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <LogIn className="size-3" aria-hidden="true" />
                  )}
                </span>
                <div>
                  <p className="font-semibold">Time in</p>
                </div>
                <p
                  className={`text-base font-bold tabular-nums ${hasStarted ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {hasStarted ? formatTime(data.time_in) : "Not recorded"}
                </p>
              </li>
              <li className="relative flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`absolute -left-[2.45rem] flex size-6 items-center justify-center rounded-full border-2 border-card ${completed ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {completed ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <LogOut className="size-3" aria-hidden="true" />
                  )}
                </span>
                <div>
                  <p className="font-semibold">Time out</p>
                </div>
                <p
                  className={`text-base font-bold tabular-nums ${completed ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {completed ? formatTime(data.time_out) : "Not recorded"}
                </p>
              </li>
            </ol>
          </CardContent>
        </Card>

        <Card data-guide-target="attendance-planned-hours">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-base">Planned Hours</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {data?.planned_hours?.length > 0 ? (
              <ul className="space-y-2" aria-label="Planned hours">
                {data.planned_hours.map((schedule, index) => (
                  <li
                    key={`${schedule.time_in}-${schedule.time_out}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3 text-sm font-semibold tabular-nums"
                  >
                    <span>{formatTime(schedule.time_in)}</span>
                    <span className="text-muted-foreground">to</span>
                    <span>{formatTime(schedule.time_out)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                {isLoading
                  ? "Loading planned hours…"
                  : error && !data
                    ? "Schedule unavailable"
                    : "No planned hours today"}
              </p>
            )}
            {data?.approved && (
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                Planned hours are for reference.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog
        open={timeInOpen}
        onOpenChange={(open) => {
          if (!working) {
            setTimeInOpen(open);
            if (!open) setActionError("");
          }
        }}
      >
        <DialogContent showCloseButton={!working}>
          <DialogHeader>
            <DialogTitle>Confirm time-in</DialogTitle>
            <DialogDescription>
              Save your time-in for {formatAttendanceDate(data?.date)}?
            </DialogDescription>
          </DialogHeader>
          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={working}
              onClick={() => {
                setTimeInOpen(false);
                setActionError("");
              }}
            >
              Cancel
            </Button>
            <Button type="button" disabled={working} onClick={() => handlePunch("time-in")}>
              {working ? "Saving…" : "Confirm time-in"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={timeOutOpen}
        onOpenChange={(open) => {
          if (!working) {
            setTimeOutOpen(open);
            if (!open) {
              setAccomplishments("");
              setActionError("");
            }
          }
        }}
      >
        <DialogContent showCloseButton={!working}>
          <DialogHeader>
            <DialogTitle>Confirm time-out</DialogTitle>
            <DialogDescription>
              Save your time-out for {formatAttendanceDate(data?.date)}? Add a summary of today’s
              work.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (accomplishments.trim()) {
                handlePunch("time-out", { accomplishments: accomplishments.trim() });
              }
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="attendance-accomplishments">Accomplishments</Label>
              <Textarea
                id="attendance-accomplishments"
                value={accomplishments}
                onChange={(event) => setAccomplishments(event.target.value)}
                placeholder="What did you work on today?"
                maxLength={4000}
                rows={5}
                required
                disabled={working}
              />
            </div>
            {actionError && (
              <p role="alert" className="text-sm text-destructive">
                {actionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={working}
                onClick={() => {
                  setTimeOutOpen(false);
                  setAccomplishments("");
                  setActionError("");
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={working || !accomplishments.trim()}>
                {working ? "Saving…" : "Confirm time-out"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}

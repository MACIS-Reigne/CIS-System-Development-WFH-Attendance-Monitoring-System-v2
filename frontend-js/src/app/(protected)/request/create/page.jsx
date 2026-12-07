"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { differenceInCalendarDays, eachDayOfInterval, format, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, Clock3, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateRangePicker } from "@/components/ui/date-picker";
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
import { TimePicker } from "@/components/ui/time-picker";
import { createWfhRequest } from "@/features/requests/api";
import { useAuthContext } from "@/lib/auth/AuthHook";

const MAX_DAYS = 366;

function ProfileField({ label, value }) {
  return (
    <div className="space-y-2">
      <Label className="text-muted-foreground">{label}</Label>
      <div className="bg-muted/40 flex min-h-10 items-center rounded-md border px-3 text-sm">
        {value || "—"}
      </div>
    </div>
  );
}

export default function CreateRequestPage() {
  const router = useRouter();
  const { user } = useAuthContext();
  const profile = user?.data?.profile;
  const name = [profile?.first_name, profile?.middle_name, profile?.last_name, profile?.extension]
    .filter(Boolean)
    .join(" ");
  const [range, setRange] = useState(undefined);
  const [schedules, setSchedules] = useState([]);
  const [purpose, setPurpose] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const rangeDays = range?.from
    ? differenceInCalendarDays(range.to ?? range.from, range.from) + 1
    : 0;
  const hasRemovedDates = rangeDays > 0 && rangeDays <= MAX_DAYS && schedules.length < rangeDays;

  function handleRangeChange(nextRange) {
    setRange(nextRange);
    setError("");
    if (!nextRange?.from) {
      setSchedules([]);
      return;
    }

    const end = nextRange.to ?? nextRange.from;
    if (differenceInCalendarDays(end, nextRange.from) >= MAX_DAYS) {
      setSchedules([]);
      setError("Choose a range of 366 days or fewer.");
      return;
    }

    const days = eachDayOfInterval({ start: nextRange.from, end });
    setSchedules((current) => {
      const previous = new Map(current.map((item) => [item.date, item]));
      return days.map((day) => {
        const date = format(day, "yyyy-MM-dd");
        return previous.get(date) ?? { date, start_time: "", end_time: "" };
      });
    });
  }

  function updateTime(date, field, value) {
    setError("");
    setSchedules((current) =>
      current.map((item) => (item.date === date ? { ...item, [field]: value } : item)),
    );
  }

  function removeDate(date) {
    setError("");
    setSchedules((current) => current.filter((item) => item.date !== date));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (!profile?.employee_no) {
      setError("Your account has no employee number. Contact an administrator before submitting.");
      return;
    }
    if (!schedules.length) {
      setError(
        hasRemovedDates
          ? "Restore at least one date to the proposed schedule."
          : "Choose a date range of 366 days or fewer.",
      );
      return;
    }
    const invalidDay = schedules.find(
      (item) => !item.start_time || !item.end_time || item.end_time <= item.start_time,
    );
    if (invalidDay) {
      setError(
        "Enter valid start and end times for " +
          format(parseISO(invalidDay.date), "MMM d, yyyy") +
          ". The end time must be later.",
      );
      return;
    }
    if (!purpose.trim()) {
      setError("Enter the purpose or reason for working from home.");
      return;
    }

    setError("");
    setConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    if (saving) return;
    setSaving(true);
    try {
      await createWfhRequest({ purpose: purpose.trim(), schedules });
      toast.success("WFH request submitted successfully.");
      router.push("/request");
      router.refresh();
    } catch (requestError) {
      const validation = requestError?.response?.data?.errors;
      setConfirmOpen(false);
      setError(
        (validation && Object.values(validation).flat()[0]) ||
          requestError?.response?.data?.message ||
          "Unable to submit your request. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mx-auto max-w-8xl space-y-6 p-4 pb-10 md:p-6">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight">Create Request</h1>
          <p className="text-sm text-muted-foreground">
            Choose your dates, set the hours for each day, and explain your request.
          </p>
        </div>
        <form
          onSubmit={handleSubmit}
          noValidate
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]"
        >
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Personal Details</CardTitle>
                <CardDescription>These details come from your account.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <ProfileField label="Name" value={name} />
                <ProfileField label="Employee Number" value={profile?.employee_no} />
                <ProfileField label="Department" value={profile?.department} />
                <ProfileField label="Job Position" value={profile?.position} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Request Details</CardTitle>
                <CardDescription>
                  Select a range and provide the hours you plan to work from home.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-7">
                <div className="space-y-2">
                  <Label>Date Range</Label>
                  <DateRangePicker
                    value={range}
                    onChange={handleRangeChange}
                    className="w-full max-w-sm"
                    numberOfMonths={1}
                    disabled={saving}
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label className="text-sm font-semibold">Proposed Schedule Details</Label>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Set a start and end time for each date you keep.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasRemovedDates && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => handleRangeChange(range)}
                          disabled={saving}
                        >
                          Restore removed dates
                        </Button>
                      )}
                      {schedules.length > 0 && (
                        <Badge variant="secondary">
                          {schedules.length} {schedules.length === 1 ? "day" : "days"}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {schedules.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-muted/20 px-5 py-9 text-center">
                      <CalendarDays className="size-6 text-muted-foreground" />
                      <p className="text-sm font-medium">
                        {hasRemovedDates ? "All dates removed" : "No dates selected yet"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {hasRemovedDates
                          ? "Restore a date or choose another range to continue."
                          : "Pick a date range to add daily schedules."}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y rounded-lg border">
                      {schedules.map((item) => {
                        const invalidTime =
                          item.start_time && item.end_time && item.end_time <= item.start_time;
                        return (
                          <div key={item.date} className="grid gap-3 p-4 sm:grid-cols-2">
                            <div className="flex items-center justify-between gap-2 sm:col-span-2">
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="bg-primary/10 flex size-9 shrink-0 items-center justify-center rounded-md text-primary">
                                  <Clock3 className="size-4" />
                                </span>
                                <div>
                                  <p className="text-sm font-medium">
                                    {format(parseISO(item.date), "EEEE")}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {format(parseISO(item.date), "MMM d, yyyy")}
                                  </p>
                                </div>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() => removeDate(item.date)}
                                disabled={saving}
                                aria-label={"Remove " + format(parseISO(item.date), "MMM d, yyyy")}
                              >
                                <Trash2 className="size-3" />
                                Remove
                              </Button>
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">Start Time</Label>
                              <TimePicker
                                value={
                                  item.start_time
                                    ? parseISO(item.date + "T" + item.start_time)
                                    : undefined
                                }
                                onChange={(time) =>
                                  updateTime(item.date, "start_time", format(time, "HH:mm"))
                                }
                                hourFormat="12"
                                minuteStep={10}
                                allowEmpty
                                defaultHour={9}
                                ariaLabel={
                                  "Start time for " + format(parseISO(item.date), "MMM d, yyyy")
                                }
                                disabled={saving}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">End Time</Label>
                              <TimePicker
                                value={
                                  item.end_time
                                    ? parseISO(item.date + "T" + item.end_time)
                                    : undefined
                                }
                                onChange={(time) =>
                                  updateTime(item.date, "end_time", format(time, "HH:mm"))
                                }
                                hourFormat="12"
                                minuteStep={20}
                                allowEmpty
                                defaultHour={17}
                                ariaLabel={
                                  "End time for " + format(parseISO(item.date), "MMM d, yyyy")
                                }
                                disabled={saving}
                              />
                            </div>
                            {invalidTime && (
                              <p className="text-xs text-destructive sm:col-span-2">
                                End time must be later than start time.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="purpose">Purpose / Reason for Working From Home</Label>
                  <Textarea
                    id="purpose"
                    value={purpose}
                    onChange={(event) => {
                      setPurpose(event.target.value);
                      setError("");
                    }}
                    placeholder="Briefly explain why you are requesting to work from home"
                    maxLength={2000}
                    disabled={saving}
                    className="min-h-28"
                  />
                  <p className="text-right text-xs text-muted-foreground">
                    {purpose.length} / 2000
                  </p>
                </div>
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <div className="flex flex-wrap justify-end gap-3 border-t pt-5">
                  <Button asChild variant="outline">
                    <Link href="/request">Cancel</Link>
                  </Button>
                  <Button type="submit" disabled={saving}>
                    <Save /> {saving ? "Submitting…" : "Submit Request"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="lg:sticky lg:top-6">
            <CardHeader>
              <CardTitle className="text-base">Request Summary</CardTitle>
              <CardDescription>Review your selection before submitting.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Employee</span>
                <span className="text-right font-medium">{name || "—"}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Selected Dates</span>
                <span className="font-medium">{schedules.length}</span>
              </div>
              <div className="space-y-1 border-t pt-4">
                <p className="text-muted-foreground">Date Range</p>
                <p className="font-medium">
                  {range?.from
                    ? format(range.from, "MMM d, yyyy") +
                      (range.to ? " – " + format(range.to, "MMM d, yyyy") : "")
                    : "No range selected"}
                </p>
              </div>
            </CardContent>
          </Card>
        </form>
      </div>
      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!saving) setConfirmOpen(open);
        }}
      >
        <DialogContent showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>Confirm request submission</DialogTitle>
            <DialogDescription>
              You&apos;re about to submit your work-from-home request for {schedules.length}{" "}
              selected {schedules.length === 1 ? "day" : "days"}. It will be sent for approval.
              Choose Cancel if you need to make changes.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <p className="font-medium">{name || "—"}</p>
            <p className="text-muted-foreground">
              {range?.from
                ? format(range.from, "MMM d, yyyy") +
                  (range.to ? " – " + format(range.to, "MMM d, yyyy") : "")
                : "No range selected"}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={handleConfirmSubmit}>
              <Save /> {saving ? "Submitting…" : "Submit request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

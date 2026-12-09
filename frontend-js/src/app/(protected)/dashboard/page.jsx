"use client";
import { RequestScheduleCalendar } from "./_components/RequestScheduleCalendar";
export default function Dashboard() {
  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div>
        <h1 data-guide-target="dashboard-heading" className="text-2xl font-bold">Dashboard</h1>
        <p className="mt-1 text-muted-foreground">
          Daily work from home and onsite schedule overview.
        </p>
      </div>
      <RequestScheduleCalendar />
    </div>
  );
}

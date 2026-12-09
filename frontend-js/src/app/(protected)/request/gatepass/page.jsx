"use client";

import { useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import Image from "next/image";
import { Download } from "lucide-react";
import useSWR from "swr";
import { toast } from "sonner";
import { GatepassSkeleton } from "@/components/custom/PageSkeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { fetchGatepass } from "@/features/requests/api";
import { downloadGatepass, formatGatepassName } from "@/features/requests/gatepass-export";

function displayDate(value) {
  if (!value) return "—";
  const date = parseISO(value);
  return Number.isNaN(date.getTime()) ? value : format(date, "MMMM d, yyyy");
}

function displayTime(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return "";
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}

function Field({ label, value }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:gap-4 text-base font-semibold">
      <Label className="font-bold">{label}</Label>
      <span>{value || "—"}</span>
    </div>
  );
}

function Signature({ name }) {
  const [extensionIndex, setExtensionIndex] = useState(0);
  const extensions = ["png", "jpg"];
  const missing = extensionIndex >= extensions.length;

  return (
    <Image
      src={
        missing
          ? "/images/signatures/blank.svg"
          : `/images/signatures/${encodeURIComponent(name)}.${extensions[extensionIndex]}`
      }
      alt={missing ? "" : `Signature of ${name}`}
      width={200}
      height={72}
      unoptimized
      className="h-16 max-w-full object-contain object-left"
      onError={missing ? undefined : () => setExtensionIndex((current) => current + 1)}
    />
  );
}

function Signatory({ label, names }) {
  if (!names?.length) return null;

  return (
    <div className="space-y-4">
      <Label className="font-bold">{label}</Label>
      {names.map((name) => (
        <div key={name} className="space-y-2">
          <Signature name={name} />
          <div className="border-t pt-2 text-base">{formatGatepassName(name)}</div>
        </div>
      ))}
    </div>
  );
}

export default function Gatepass() {
  const documentRef = useRef(null);
  const { data, error, isLoading, mutate } = useSWR("/api/requests/gatepass", fetchGatepass, {
    refreshInterval: 60_000,
  });
  const [laptopIndex, setLaptopIndex] = useState(0);
  const [exporting, setExporting] = useState(null);
  const gatepass = data?.gatepass;
  const laptops = data?.laptops ?? [];
  const selectedLaptop = laptops[Math.min(laptopIndex, laptops.length - 1)];

  async function handleExport(format) {
    if (exporting) return;
    setExporting(format);
    try {
      const latest = await mutate();
      if (!latest?.laptops?.length) {
        toast.error("No active laptop assignment was found. Contact your administrator before generating a gatepass.");
        return;
      }
      if (!latest?.gatepass?.schedules?.length || latest.week_start !== data?.week_start) {
        toast.error("This week's gatepass is no longer available. Please refresh the page.");
        return;
      }
      if (format === "png") {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      const employeeNo = String(latest.gatepass.employee_no).replace(/[^a-zA-Z0-9_-]/g, "_");
      await downloadGatepass({
        node: documentRef.current,
        format,
        filename: `gatepass-${employeeNo}-${latest.week_start}`,
        gatepass: latest.gatepass,
        laptop: latest.laptops?.[Math.min(laptopIndex, latest.laptops.length - 1)],
      });
      toast.success(`Gatepass ${format.toUpperCase()} downloaded.`);
    } catch (exportError) {
      console.error("Gatepass export failed:", exportError);
      toast.error(
        `Unable to export ${format.toUpperCase()}: ${exportError instanceof Error ? exportError.message : "Please try again."}`,
      );
    } finally {
      setExporting(null);
    }
  }

  if (isLoading) {
    return <div data-guide-state="loading"><GatepassSkeleton /></div>;
  }

  if (error) {
    return (
      <p data-guide-state="error" data-guide-target="gatepass-message" className="mx-auto max-w-4xl p-6 text-destructive" role="alert">
        Unable to load your gatepass. Please try again.
      </p>
    );
  }

  if (data?.unavailable_reason === "missing_laptop_assignment" || (gatepass && laptops.length === 0)) {
    return (
      <div data-guide-state="missing-laptop" className="mx-auto max-w-4xl p-4 md:p-6">
        <Card>
          <CardContent className="py-10 text-center">
            <h1 className="text-lg font-semibold">Gatepass unavailable</h1>
            <p data-guide-target="gatepass-message" className="mt-2 text-muted-foreground">
              No active laptop assignment was found for your account. Please contact your administrator
              to add a laptop assignment before viewing or downloading a gatepass.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!gatepass) {
    return (
      <div data-guide-state="no-pass" className="mx-auto max-w-4xl p-4 md:p-6">
        <Card>
          <CardContent className="py-10 text-center">
            <h1 className="text-lg font-semibold">No gatepass available this week</h1>
            <p data-guide-target="gatepass-message" className="mt-2 text-muted-foreground">
              A gatepass is available only when you have an approved work from home request dated
              this week ({displayDate(data?.week_start)}–{displayDate(data?.week_end)}).
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div data-guide-state={laptops.length > 1 ? "available-multiple-laptops" : "available"} className="mx-auto max-w-6xl space-y-4 p-4 pb-10 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Gatepass</h1>
          <p className="text-sm text-muted-foreground">
            One gatepass for this week&apos;s approved WFH schedules
          </p>
        </div>
        <div data-guide-target="gatepass-exports" className="flex flex-wrap gap-2">
          <Button onClick={() => handleExport("pdf")} disabled={Boolean(exporting)}>
            <Download className="mr-2 size-4" />
            {exporting === "pdf" ? "Preparing PDF…" : "Download PDF"}
          </Button>
          <Button
            variant="outline"
            onClick={() => handleExport("png")}
            disabled={Boolean(exporting)}
          >
            <Download className="mr-2 size-4" />
            {exporting === "png" ? "Preparing PNG…" : "Download image"}
          </Button>
        </div>
      </div>

      {laptops.length > 1 && (
        <div className="flex flex-wrap gap-4">
          <div className="space-y-2">
            <Label htmlFor="gatepass-laptop">Assigned laptop</Label>
            <select
              id="gatepass-laptop"
              className="flex h-10 min-w-64 rounded-md border bg-background px-3 text-sm"
              value={laptopIndex}
              onChange={(event) => setLaptopIndex(Number(event.target.value))}
            >
              {laptops.map((laptop, index) => (
                <option key={`${laptop.control_no}-${laptop.serial_no}-${index}`} value={index}>
                  {laptop.control_no || laptop.serial_no || `Laptop ${index + 1}`}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <Card ref={documentRef} data-guide-target="gatepass-document" className="gap-2">
        <div className="px-6 text-right text-xs font-bold">PR-ADMIN-114002-1</div>
        <div className="text-center font-bold">
          <div>MA Technology Inc.</div>
          <div>Laptop Borrower&apos;s Request Form</div>
        </div>
        <CardContent className="space-y-4 pt-4">
          <Field label="Date:" value={displayDate(gatepass.request_date)} />
          <Field label="ID No.:" value={gatepass.employee_no} />
          <Field label="Name:" value={formatGatepassName(gatepass.employee_name)} />
          <Field label="Department:" value={gatepass.department} />
          <Field label="Control No.:" value={selectedLaptop?.control_no} />
          <Field label="Model No.:" value={selectedLaptop?.model_no} />
          <Field label="Serial No.:" value={selectedLaptop?.serial_no} />
          <Field label="OS:" value={selectedLaptop?.os} />
          <Field label="Purpose:" value={gatepass.purpose} />
          <div className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:gap-4">
            <Label className="font-bold text-base">Remarks:</Label>
            <div className="space-y-2">
              <p className="text-base">See WFH Schedules below:</p>
              <ol className="list-decimal space-y-1 pl-5">
                {gatepass.schedules.map((schedule, index) => {
                  const timeIn = displayTime(schedule.time_in);
                  const timeOut = displayTime(schedule.time_out);
                  return (
                    <li
                      key={`${schedule.transaction_id}-${schedule.date}-${index}`}
                      className="text-sm font-semibold"
                    >
                      {displayDate(schedule.date)}
                      {timeIn && timeOut ? `, ${timeIn}–${timeOut}` : ""}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
          <Field label="Date Issued:" value={displayDate(gatepass.date_issued)} />
          <Field
            label="Estimated Date Return:"
            value={displayDate(gatepass.estimated_date_return)}
          />
          <div className="grid gap-8 border-t pt-6 sm:grid-cols-3">
            <Signatory label="Requested By:" names={gatepass.requested_by} />
            <Signatory label="Noted By:" names={gatepass.noted_by} />
            <Signatory label="Approved By:" names={gatepass.approved_by} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

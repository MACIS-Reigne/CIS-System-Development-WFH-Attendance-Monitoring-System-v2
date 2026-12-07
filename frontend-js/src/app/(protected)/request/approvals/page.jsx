"use client";

import Link from "next/link";
import { useState } from "react";
import { format, parseISO, startOfMonth } from "date-fns";
import { ArrowLeft, Check, LoaderCircle } from "lucide-react";
import useSWR from "swr";
import { Badge } from "@/components/ui/badge";
import { TableSkeleton } from "@/components/custom/TableSkeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker, defaultDateRangePresets } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/custom/EmptyState";
import { Input } from "@/components/ui/input";
import { MessageBox } from "@/components/custom/MessageBox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  approveWfhRequest,
  approveWfhRequests,
  fetchAssignedApprovals,
} from "@/features/requests/api";

const STATUS_DISPLAY = {
  0: { label: "For Approval", className: "bg-warning/10 text-warning border-warning/30" },
  1: { label: "For Final Approval", className: "bg-info/10 text-info border-info/30" },
  2: { label: "Approved", className: "bg-success/10 text-success border-success/30" },
  null: {
    label: "Cancelled",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
};

function displayDate(value) {
  if (!value) return "—";
  const date = parseISO(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? String(value) : format(date, "MMM d, yyyy");
}

function statusDisplay(item) {
  const status = item.isCancelled ? null : item.status;
  return (
    STATUS_DISPLAY[String(status)] ?? {
      label: `Status ${status}`,
      className: "border-border bg-muted text-muted-foreground",
    }
  );
}

function actionLabel(item) {
  if (item.can_approve) return `Approve`;
  if (item.isCancelled || item.status === null) return "Cancelled";
  if (item.status >= 2) return "Completed";
  if (item.status === 0) return "Waiting for first approver";
  return "Waiting for final approver";
}

export default function AssignedApprovalsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [dateRange, setDateRange] = useState(() => {
    const to = new Date();
    return { from: startOfMonth(to), to };
  });
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [pendingAction, setPendingAction] = useState(null);
  const [approving, setApproving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const dateFrom = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "";
  const dateTo = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "";
  const { data, error, isLoading, mutate } = useSWR(
    ["/api/requests/approvals", page, search, dateFrom, dateTo, status],
    ([, currentPage, query, fromDate, toDate, selectedStatus]) =>
      fetchAssignedApprovals(currentPage, {
        ...(query.trim() ? { search: query.trim() } : {}),
        ...(fromDate ? { date_from: fromDate } : {}),
        ...(toDate ? { date_to: toDate } : {}),
        ...(selectedStatus !== "all" ? { status: selectedStatus } : {}),
      }),
  );
  const pagination = data?.pagination;
  const from = pagination?.total ? (pagination.current_page - 1) * pagination.per_page + 1 : 0;
  const to = pagination
    ? Math.min(pagination.current_page * pagination.per_page, pagination.total)
    : 0;
  const eligibleItems = (data?.items ?? []).filter((item) => item.can_approve);
  const selectedItems = eligibleItems.filter((item) => selectedIds.has(item.transaction_id));
  const allSelected = eligibleItems.length > 0 && selectedItems.length === eligibleItems.length;

  function toggleSelected(transactionId, checked) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (checked) next.add(transactionId);
      else next.delete(transactionId);
      return next;
    });
  }

  function changePage(nextPage) {
    setSelectedIds(new Set());
    setPage(nextPage);
  }

  function updateFilters(update) {
    setSelectedIds(new Set());
    setPage(1);
    update();
  }

  async function confirmApproval() {
    if (!pendingAction || approving) return;
    const { items, bulk } = pendingAction;
    setApproving(true);
    setActionError("");
    setActionSuccess("");
    try {
      if (bulk) {
        const result = await approveWfhRequests(
          items.map((item) => ({ transaction_id: item.transaction_id, level: item.next_level })),
        );
        if (result.approved.length) {
          setActionSuccess(
            `${result.approved.length} request${result.approved.length === 1 ? "" : "s"} approved.`,
          );
        }
        if (result.failed.length) {
          const details = result.failed
            .slice(0, 3)
            .map((failure) => `${failure.transaction_id}: ${failure.message}`)
            .join("; ");
          setActionError(
            `${result.failed.length} request${result.failed.length === 1 ? "" : "s"} could not be approved. ${details}${result.failed.length > 3 ? "; see the refreshed list for more." : ""}`,
          );
        }
      } else {
        const item = items[0];
        await approveWfhRequest(item.transaction_id, item.next_level);
        setActionSuccess(`Approved request ${item.transaction_id} at level ${item.next_level}.`);
      }
      setSelectedIds(new Set());
    } catch (requestError) {
      setActionError(requestError?.response?.data?.message ?? "Approval failed. Please try again.");
    } finally {
      setPendingAction(null);
      setApproving(false);
      void mutate();
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight">For Approval</h1>
          <p className="text-sm text-muted-foreground">
            Requests assigned to you in the employee approval hierarchy.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/request">
            <ArrowLeft aria-hidden="true" />
            WFH Requests
          </Link>
        </Button>
      </div>

      {error && (
        <MessageBox variant="error" title="Unable to load approvals">
          The approval list could not be loaded.{" "}
          <Button variant="link" onClick={() => mutate()}>
            Retry
          </Button>
        </MessageBox>
      )}
      {actionError && (
        <MessageBox variant="error" title="Approval failed">
          {actionError}
        </MessageBox>
      )}
      {actionSuccess && (
        <MessageBox variant="success" title="Approval completed">
          {actionSuccess}
        </MessageBox>
      )}

      <Card className="overflow-hidden">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">WFH Requests</CardTitle>
              <CardDescription>
                {pagination ? `${pagination.total} requests found` : "Loading…"}
              </CardDescription>
            </div>
            {selectedItems.length > 1 && (
              <Button
                variant="success"
                size="sm"
                disabled={selectedItems.length === 0 || approving}
                onClick={() => setPendingAction({ items: selectedItems, bulk: true })}
              >
                <Check aria-hidden="true" />
                Approve ({selectedItems.length})
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
            <Input
              value={search}
              onChange={(event) => updateFilters(() => setSearch(event.target.value))}
              placeholder="Search transaction, employee, or purpose"
              aria-label="Search approvals"
              className="h-9 w-full sm:max-w-[280px]"
            />
            <DateRangePicker
              value={dateRange}
              onChange={(range) => updateFilters(() => setDateRange(range))}
              placeholder="Filter by request date"
              presets={defaultDateRangePresets}
              numberOfMonths={1}
              className="h-9 w-[260px]"
            />
            <Select
              value={status}
              onValueChange={(value) => updateFilters(() => setStatus(value))}
            >
              <SelectTrigger className="h-9 w-[190px]" aria-label="Filter approvals by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="0">For Approval</SelectItem>
                <SelectItem value="1">For Final Approval</SelectItem>
                <SelectItem value="2">Approved</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {error ? null : isLoading ? (
            <div className="p-6">
              <TableSkeleton columns={7} rows={6} />
            </div>
          ) : (
            <Table className="min-w-max">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      variant="success"
                      aria-label="Select all approvable requests on this page"
                      checked={
                        allSelected ? true : selectedItems.length > 0 ? "indeterminate" : false
                      }
                      disabled={eligibleItems.length === 0 || approving}
                      onCheckedChange={(checked) =>
                        setSelectedIds(
                          new Set(
                            checked === true
                              ? eligibleItems.map((item) => item.transaction_id)
                              : [],
                          ),
                        )
                      }
                    />
                  </TableHead>
                  <TableHead>Transaction ID</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Request dates</TableHead>
                  <TableHead>Purpose</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.items?.length ? (
                  data.items.map((item, index) => (
                    <TableRow
                      key={`${item.transaction_id}-${index}`}
                      data-state={selectedIds.has(item.transaction_id) ? "selected" : undefined}
                    >
                      <TableCell>
                        <Checkbox
                          variant="success"
                          aria-label={`Select request ${item.transaction_id}`}
                          checked={item.can_approve && selectedIds.has(item.transaction_id)}
                          disabled={!item.can_approve || approving}
                          onCheckedChange={(checked) =>
                            toggleSelected(item.transaction_id, checked === true)
                          }
                        />
                      </TableCell>
                      <TableCell>{item.transaction_id}</TableCell>
                      <TableCell>{item.name}</TableCell>
                      <TableCell className="max-w-72">
                        <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                          {item.dates?.length ? (
                            item.dates.map((date) => (
                              <Badge key={date} variant="outline">
                                {displayDate(date)}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-72 truncate" title={item.purpose}>
                        {item.purpose}
                      </TableCell>
                      <TableCell>
                        <Badge className={statusDisplay(item).className}>
                          {statusDisplay(item).label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.can_approve && (
                          <Button
                            variant="success"
                            size="sm"
                            disabled={approving}
                            onClick={() => setPendingAction({ items: [item], bulk: false })}
                            aria-label={`Approve request ${item.transaction_id} at level ${item.next_level}`}
                          >
                            <Check aria-hidden="true" />
                            {actionLabel(item)}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="p-0">
                      <EmptyState
                        title="No assigned requests"
                        description="Requests assigned to you will appear here."
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
          {pagination && !error && (
            <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground">
                {pagination.total ? `${from}–${to} of ${pagination.total}` : "0 results"}
              </span>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || isLoading}
                  onClick={() => changePage(page - 1)}
                >
                  Previous
                </Button>
                <span>
                  Page {pagination.current_page} of {Math.max(1, pagination.last_page)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.last_page || isLoading}
                  onClick={() => changePage(page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !approving) setPendingAction(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl" showCloseButton={!approving}>
          <DialogHeader>
            <DialogTitle>Confirm approval</DialogTitle>
            <DialogDescription>
              {pendingAction?.items.length === 1
                ? `You're about to give ${pendingAction.items[0].next_level === 2 ? "final" : "first"} approval to this work-from-home request.`
                : `You're about to approve ${pendingAction?.items.length ?? 0} work-from-home requests. Review the status each request will have after approval.`}
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-52 space-y-2 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm">
            {pendingAction?.items.map((item) => (
              <li
                key={item.transaction_id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-medium">
                  {item.transaction_id} · {item.name}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">After approval</span>
                  <Badge className={STATUS_DISPLAY[item.next_level].className}>
                    {STATUS_DISPLAY[item.next_level].label}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" disabled={approving} onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button variant="success" disabled={approving} onClick={confirmApproval}>
              {approving ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <Check aria-hidden="true" />
              )}
              {approving
                ? "Approving…"
                : `Approve ${pendingAction?.items.length ?? 0} request${pendingAction?.items.length === 1 ? "" : "s"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

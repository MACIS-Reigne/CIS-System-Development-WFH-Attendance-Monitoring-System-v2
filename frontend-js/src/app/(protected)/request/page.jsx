"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { endOfMonth, format, parse, parseISO, startOfMonth } from "date-fns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { DataTableColumnHeader } from "@/components/custom/data-table/DataTableColumnHeader";
import { DataTableToolbar } from "@/components/custom/data-table/DataTableToolbar";
import { EmptyState } from "@/components/custom/EmptyState";
import { MessageBox } from "@/components/custom/MessageBox";
import { TableSkeleton } from "@/components/custom/TableSkeleton";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateRangePicker, defaultDateRangePresets } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useWfhRequests } from "@/features/requests/hooks";
import { useAuthContext } from "@/lib/auth/AuthHook";

const FIELDS = [
  { id: "transaction_id", title: "Transaction ID", type: "text" },
  { id: "name", title: "Name", type: "text" },
  { id: "request_date", title: "Request Date", type: "date" },
  { id: "request_time", title: "Time In / Out", type: "timeSpan" },
  { id: "purpose", title: "Purpose", type: "text" },
  { id: "status", title: "Status", type: "status" },
  { id: "transaction_date", title: "Transaction Date", type: "datetime" },
  { id: "cancelled_date", title: "Cancelled Date", type: "datetime" },
];

const STATUS_DISPLAY = {
  0: { label: "For Approval", className: "bg-warning/10 text-warning border-warning/30" },
  1: { label: "For Final Approval", className: "bg-info/10 text-info border-info/30" },
  2: { label: "Approved", className: "bg-success/10 text-success border-success/30" },
  null: {
    label: "Cancelled",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
};

function currentMonthRange() {
  const today = new Date();
  return { from: startOfMonth(today), to: endOfMonth(today) };
}

function statusLabel(value) {
  return STATUS_DISPLAY[String(value)]?.label ?? `Status ${value}`;
}

function displayValue(value, type) {
  if (type === "status" && value !== undefined && value !== "") {
    return (
      <Badge
        className={
          STATUS_DISPLAY[String(value)]?.className ?? "border-border bg-muted text-muted-foreground"
        }
      >
        {statusLabel(value)}
      </Badge>
    );
  }
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">—</span>;
  }
  if (type === "date" || type === "datetime") {
    const normalized = String(value).replace(" ", "T");
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
    const date = parseISO(type === "datetime" && !hasTimezone ? `${normalized}+08:00` : normalized);
    return Number.isNaN(date.getTime())
      ? String(value)
      : format(date, type === "date" ? "MMM d, yyyy" : "MMM d, yyyy h:mm a");
  }
  if (type === "time") {
    const time = parse(String(value).slice(0, 5), "HH:mm", new Date());
    return Number.isNaN(time.getTime()) ? String(value) : format(time, "h:mm a");
  }
  const text = String(value).normalize("NFC");
  return (
    <span className="block max-w-72 truncate" title={text}>
      {text}
    </span>
  );
}

function TimeSpanCell({ timeIn, timeOut }) {
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <span title="Time In">{displayValue(timeIn, "time")}</span>-
      <span title="Time Out">{displayValue(timeOut, "time")}</span>
    </div>
  );
}

export default function RequestList() {
  const { user } = useAuthContext();
  const roles = user?.data?.roles ?? [];
  const isBasicUser = roles.some((role) => role.key === "basic_user");
  const canFilterDepartments = !isBasicUser && roles.some((role) => ["admin", "super_admin"].includes(role.key));
  const isSuperAdmin = !isBasicUser && roles.some((role) => role.key === "super_admin");
  const defaultScope = isSuperAdmin || !canFilterDepartments ? "mine" : "all";
  const [selectedScope, setSelectedScope] = useState(null);
  const scope = selectedScope ?? defaultScope;
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState(currentMonthRange);
  const [department, setDepartment] = useState("all");
  const [sorting, setSorting] = useState([{ id: "transaction_date", desc: true }]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  const [columnVisibility, setColumnVisibility] = useState({});
  const dateFilters = JSON.stringify(
    dateRange?.from
      ? {
          request_date: {
            from: format(dateRange.from, "yyyy-MM-dd"),
            ...(dateRange.to ? { to: format(dateRange.to, "yyyy-MM-dd") } : {}),
          },
        }
      : {},
  );

  const { data, error, isLoading, mutate } = useWfhRequests(
    search,
    dateFilters,
    sorting[0],
    pagination.pageIndex + 1,
    pagination.pageSize,
    canFilterDepartments && scope === "all" && department !== "all" ? department : "",
    scope,
  );
  const busy = isLoading;
  const page = data?.pagination ?? {
    current_page: 1,
    per_page: pagination.pageSize,
    has_more: false,
  };
  const departments = data?.departments ?? (department === "all" ? [] : [department]);
  const columns = useMemo(
    () =>
      FIELDS.map((field) => {
        const header = ({ column }) => (
          <DataTableColumnHeader column={column} title={field.title} />
        );

        if (field.type === "timeSpan") {
          return {
            id: field.id,
            meta: { label: field.title },
            accessorFn: (row) =>
              [row.request_time_in, row.request_time_out].filter(Boolean).join(" "),
            header,
            cell: ({ row }) => (
              <TimeSpanCell
                timeIn={row.original.request_time_in}
                timeOut={row.original.request_time_out}
              />
            ),
          };
        }
        return {
          accessorKey: field.id,
          meta: { label: field.title },
          header,
          cell: ({ row }) => displayValue(row.getValue(field.id), field.type),
        };
      }),
    [],
  );
  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    pageCount: pagination.pageIndex + (page.has_more ? 2 : 1),
    state: { sorting, pagination, columnVisibility },
    manualSorting: true,
    manualPagination: true,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: (update) => {
      setSorting(update);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    onColumnVisibilityChange: setColumnVisibility,
  });

  const pageItemCount = data?.items?.length ?? 0;
  const from = pageItemCount ? (page.current_page - 1) * page.per_page + 1 : 0;
  const to = pageItemCount ? from + pageItemCount - 1 : 0;

  return (
    <div className="space-y-6 p-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight">WFH Requests</h1>
        <p className="text-sm text-muted-foreground">Review and filter work from home requests.</p>
       
      </div>

      {error && (
        <MessageBox variant="error" title="Unable to load requests">
          The request list could not be loaded.{" "}
          <Button variant="link" onClick={() => mutate()}>
            Retry
          </Button>
        </MessageBox>
      )}

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="text-base">Request List</CardTitle>
          <CardDescription>
            {error
              ? "Unable to load requests"
              : busy
                ? "Loading…"
                : `${pageItemCount} requests on this page`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 p-0">
          <div className="px-4">
            <DataTableToolbar
              table={table}
              globalFilter={search}
              searchPlaceholder="Search requests..."
              hasActiveFilters={
                Boolean(dateRange?.from) ||
                (canFilterDepartments &&
                  (scope !== defaultScope || (scope === "all" && department !== "all")))
              }
              onGlobalFilterChange={(value) => {
                setSearch(value);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              onReset={() => {
                setSearch("");
                setDateRange(currentMonthRange());
                setDepartment("all");
                setSelectedScope(null);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
            >
              <div data-guide-target="request-date-filter">
                <DateRangePicker
                  value={dateRange}
                  onChange={(range) => {
                    setDateRange(range);
                    setPagination((current) => ({ ...current, pageIndex: 0 }));
                  }}
                  placeholder="Filter by request date"
                  presets={defaultDateRangePresets}
                  numberOfMonths={1}
                  className="h-8 w-[260px]"
                />
              </div>
              {canFilterDepartments && (
                <div data-guide-target="request-owner-filter">
                  <Select
                    value={scope}
                    onValueChange={(value) => {
                      setSelectedScope(value);
                      setDepartment("all");
                      setPagination((current) => ({ ...current, pageIndex: 0 }));
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      className="min-w-36"
                      aria-label="Filter requests by owner"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mine">My Requests</SelectItem>
                      <SelectItem value="all">All Requests</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              {canFilterDepartments && scope === "all" && (
                <div data-guide-target="request-department-filter">
                  <Select
                    value={department}
                    onValueChange={(value) => {
                      setDepartment(value);
                      setPagination((current) => ({ ...current, pageIndex: 0 }));
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      className="min-w-56"
                      aria-label="Filter requests by department"
                    >
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      {departments.map((name) => (
                        <SelectItem key={name} value={name}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </DataTableToolbar>
          </div>
          {error ? null : busy ? (
            <div className="p-6">
              <TableSkeleton columns={columns.length} rows={8} />
            </div>
          ) : (
            <Table data-guide-target="request-table" className="min-w-max">
              <TableHeader>
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                    {group.headers.map((header) => (
                      <TableHead key={header.id}>
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.length ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={table.getVisibleLeafColumns().length} className="p-0">
                      <EmptyState title="No requests found" description="Try another search." />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
          {!error && (
            <div data-guide-target="request-pagination" className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-muted-foreground">
                <span>Rows per page</span>
                <Select
                  value={String(pagination.pageSize)}
                  onValueChange={(value) => table.setPageSize(Number(value))}
                >
                  <SelectTrigger size="sm" className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 20, 50].map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">
                  {pageItemCount ? `Rows ${from}–${to}` : "0 results"}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => table.previousPage()}
                  disabled={busy || pagination.pageIndex === 0}
                >
                  Previous
                </Button>
                <span>Page {pagination.pageIndex + 1}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => table.nextPage()}
                  disabled={busy || !page.has_more}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

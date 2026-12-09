"use client";

import { useMemo, useState } from "react";
import { format, startOfMonth } from "date-fns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { DataTableColumnHeader } from "@/components/custom/data-table/DataTableColumnHeader";
import { DataTablePagination } from "@/components/custom/data-table/DataTablePagination";
import { DataTableToolbar } from "@/components/custom/data-table/DataTableToolbar";
import { TableRowsSkeleton } from "@/components/custom/TableSkeleton";
import { MessageBox } from "@/components/custom/MessageBox";
import { DateRangePicker, defaultDateRangePresets } from "@/components/ui/date-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useAttendanceLogs } from "@/features/attendance/hooks";
import { useAuthContext } from "@/lib/auth/AuthHook";

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatTime(value) {
  if (!value) return "—";
  const [hour, minute] = value.split(":").map(Number);
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2000, 0, 1, hour, minute)));
}

export default function AttendanceLogsPage() {
  const { user } = useAuthContext();
  const roles = user?.data?.roles ?? [];
  const isBasicUser = roles.some((role) => role.key === "basic_user");
  const isAdmin = !isBasicUser && roles.some((role) => ["admin", "super_admin"].includes(role.key));
  const [scope, setScope] = useState("mine");
  const [department, setDepartment] = useState("all");
  const [dateRange, setDateRange] = useState(() => {
    const to = new Date();
    return { from: startOfMonth(to), to };
  });
  const [search, setSearch] = useState("");
  const [sorting, setSorting] = useState([{ id: "date", desc: true }]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  const [columnVisibility, setColumnVisibility] = useState({});
  const selectedSorting = sorting[0] ?? { id: "date", desc: true };
  const dateFrom = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "";
  const dateTo = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "";
  const { data, error, isLoading, isValidating } = useAttendanceLogs(
    pagination.pageIndex + 1,
    pagination.pageSize,
    isAdmin && scope === "all" && department !== "all" ? department : "",
    search,
    selectedSorting,
    isAdmin ? scope : "mine",
    dateFrom,
    dateTo,
  );
  const serverPagination = data?.pagination ?? {
    current_page: 1,
    per_page: pagination.pageSize,
    has_more: false,
  };
  const guideState = error ? "error" : isLoading || !data ? "loading" : data.items?.length ? "available" : "empty";

  const columns = useMemo(() => {
    const fields = [
      ...(isAdmin ? [{ id: "employee_no", title: "Employee" }] : []),
      { id: "id", title: "ID" },
      { id: "name", title: "Name" },
      { id: "department", title: "Department" },
      { id: "section", title: "Section" },
      { id: "date", title: "Date", format: formatDate },
      { id: "category", title: "Punch", className: "capitalize" },
      { id: "time", title: "Time", format: formatTime },
      { id: "remarks", title: "Remarks" },
      { id: "dar", title: "Accomplishments" },
      { id: "timestamp", title: "Timestamp" },
    ];

    return fields.map((field) => ({
      accessorKey: field.id,
      enableSorting: field.sortable !== false,
      meta: { label: field.title },
      header: ({ column }) => <DataTableColumnHeader column={column} title={field.title} />,
      cell: ({ row }) => {
        const value = row.getValue(field.id);
        const display = field.format ? field.format(value) : value || "—";
        return (
          <span
            className={`${field.className ?? ""} ${field.id === "remarks" ? "block max-w-64 truncate" : ""}`}
            title={field.id === "remarks" ? String(display) : undefined}
          >
            {display}
          </span>
        );
      },
    }));
  }, [isAdmin]);

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    getRowId: (row) => String(row.id),
    getCoreRowModel: getCoreRowModel(),
    manualFiltering: true,
    manualPagination: true,
    manualSorting: true,
    pageCount: pagination.pageIndex + (serverPagination.has_more ? 2 : 1),
    state: { columnVisibility, pagination, sorting },
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    onSortingChange: (update) => {
      setSorting(update);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
  });

  return (
    <main data-guide-state={guideState} className="space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Attendance Logs</h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Review your WFH attendance punches or switch to all logs."
            : "Review your WFH attendance punches."}
        </p>
      </header>

      {error && (
        <div data-guide-target="attendance-logs-error">
          <MessageBox variant="error" title="Unable to load attendance logs">
            The attendance log could not be loaded. Refresh the page and try again.
          </MessageBox>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Punch History</CardTitle>
          <CardDescription>
            {isLoading ? "Loading records…" : `${data?.items?.length ?? 0} punches on this page`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <DataTableToolbar
            table={table}
            globalFilter={search}
            searchPlaceholder="Search attendance logs..."
            hasActiveFilters={
              (isAdmin && (scope !== "mine" || department !== "all")) || Boolean(dateRange?.from)
            }
            onGlobalFilterChange={(value) => {
              setSearch(value);
              setPagination((current) => ({ ...current, pageIndex: 0 }));
            }}
            onReset={() => {
              setSearch("");
              setScope("mine");
              setDepartment("all");
              setDateRange(undefined);
              setPagination((current) => ({ ...current, pageIndex: 0 }));
            }}
          >
            <div data-guide-target="attendance-logs-date-filter">
              <DateRangePicker
                value={dateRange}
                onChange={(range) => {
                  setDateRange(range);
                  setPagination((current) => ({ ...current, pageIndex: 0 }));
                }}
                placeholder="Filter by date range"
                presets={defaultDateRangePresets}
                numberOfMonths={1}
                className="h-8 w-[260px]"
              />
            </div>
            {isAdmin && (
              <div data-guide-target="attendance-logs-scope-filter">
                <Select
                  value={scope}
                  onValueChange={(value) => {
                    setScope(value);
                    setDepartment("all");
                    setPagination((current) => ({ ...current, pageIndex: 0 }));
                  }}
                >
                  <SelectTrigger
                    className="h-8 w-[160px]"
                    aria-label="Filter attendance logs by owner"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Logs</SelectItem>
                    <SelectItem value="mine">My Logs</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {isAdmin && scope === "all" && (
              <div data-guide-target="attendance-logs-department-filter">
                <Select
                  value={department}
                  onValueChange={(value) => {
                    setDepartment(value);
                    setPagination((current) => ({ ...current, pageIndex: 0 }));
                  }}
                >
                  <SelectTrigger
                    className="h-8 w-[220px]"
                    aria-label="Filter attendance logs by department"
                  >
                    <SelectValue placeholder="All departments" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All departments</SelectItem>
                    {(data?.departments ?? []).map((value) => (
                      <SelectItem key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </DataTableToolbar>

          <div className="overflow-x-auto rounded-md border">
            <Table data-guide-target="attendance-logs-table">
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {isLoading && table.getRowModel().rows.length === 0 ? (
                  <TableRowsSkeleton columns={columns.length} rows={8} />
                ) : table.getRowModel().rows.length > 0 ? (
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
                    <TableCell
                      colSpan={columns.length}
                      className="h-24 text-center text-muted-foreground"
                    >
                      No attendance punches found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div data-guide-target="attendance-logs-pagination">
            <DataTablePagination
              table={table}
              pageSizeOptions={[10, 25, 50, 100]}
              hasMore={serverPagination.has_more}
              pageItemCount={data?.items?.length ?? 0}
              busy={isValidating}
            />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

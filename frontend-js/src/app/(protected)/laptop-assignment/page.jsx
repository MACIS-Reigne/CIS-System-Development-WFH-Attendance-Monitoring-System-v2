"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import useSWR from "swr";
import { toast } from "sonner";
import { DataTable, SortableHeader } from "@/components/custom/DataTable";
import { TableSkeleton } from "@/components/custom/TableSkeleton";
import { Combobox } from "@/components/custom/Combobox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createLaptopAssignment, deleteLaptopAssignment, fetchLaptopAssignments, searchAssignmentUsers,
  updateLaptopAssignment,
} from "@/features/laptop-assignments/api";

const keys = ["empnum", "ctrl_no", "model", "sn", "os"];
const fields = [
  { key: "ctrl_no", label: "Control number" },
  { key: "model", label: "Model" },
  { key: "sn", label: "Serial number" },
  { key: "os", label: "Operating system", optional: true },
];
const display = (value) => value || "—";

function AssignmentDialog({ mode, assignment, onClose, onSaved }) {
  const [form, setForm] = useState(() => Object.fromEntries(
    keys.map((key) => [key, assignment?.[key] ?? ""]),
  ));
  const [selectedName, setSelectedName] = useState(assignment?.employee_name ?? "");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errors, setErrors] = useState({});
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const { data: users = [], isLoading: searching, error: userError } = useSWR(
    mode !== "view" ? ["/api/laptop-assignments/users", searchTerm] : null,
    () => searchAssignmentUsers(searchTerm),
  );
  const isView = mode === "view";
  const isEdit = mode === "edit";
  const dialogTitle = isView
    ? "Laptop assignment"
    : confirmOpen
      ? isEdit ? "Confirm assignment changes" : "Confirm laptop assignment"
      : isEdit ? "Edit laptop assignment" : "Add Laptop Assignment";

  function submit(event) {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!form.empnum) nextErrors.empnum = ["Select an employee from the search results."];
    fields.filter((field) => !field.optional).forEach((field) => {
      if (!form[field.key].trim()) nextErrors[field.key] = [`Enter a ${field.label.toLowerCase()}.`];
    });
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setConfirmOpen(true);
  }

  async function confirmSave() {
    if (saving) return;
    setSaving(true);
    try {
      const values = {
        empnum: form.empnum,
        ctrl_no: form.ctrl_no.trim(),
        model: form.model.trim(),
        sn: form.sn.trim(),
        os: form.os.trim() || null,
      };
      if (isEdit) {
        await updateLaptopAssignment(Object.fromEntries(keys.map((key) => [key, assignment[key]])), values);
      } else {
        await createLaptopAssignment(values);
      }
      toast.success(isEdit ? "Laptop assignment updated." : "Laptop assignment added.");
      onClose();
      try {
        await onSaved();
      } catch {
        toast.error("Assignment saved, but the list could not refresh.");
      }
    } catch (error) {
      setErrors(error?.response?.data?.errors ?? {});
      setConfirmOpen(false);
      toast.error(error?.response?.data?.message ?? "Unable to save the laptop assignment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>{isView ? "Assigned laptop details." : confirmOpen ? "Review the employee and laptop details before saving." : "Choose an employee and enter the laptop details."}</DialogDescription>
        </DialogHeader>
        {isView ? (
          <div className="space-y-3 text-sm">
            <div><p className="text-muted-foreground">Employee</p><p className="font-medium">{display(assignment.employee_name)}</p></div>
            {fields.map((field) => (
              <div key={field.key}>
                <p className="text-muted-foreground">{field.label}</p>
                <p className="font-medium">{display(assignment[field.key])}</p>
              </div>
            ))}
            <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
          </div>
        ) : confirmOpen ? (
          <div className="space-y-4">
            <div className="space-y-3 rounded-md border bg-muted/30 p-4 text-sm">
              <div>
                <p className="text-muted-foreground">Employee</p>
                <p className="font-medium">{selectedName || "Employee"} ({form.empnum})</p>
              </div>
              {fields.map((field) => (
                <div key={field.key}>
                  <p className="text-muted-foreground">{field.label}</p>
                  <p className="font-medium">{display(form[field.key].trim())}</p>
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirmOpen(false)}>Back</Button>
              <Button type="button" disabled={saving} onClick={confirmSave}>
                {saving ? "Saving…" : isEdit ? "Confirm changes" : "Confirm assignment"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="assignment-user">Employee</Label>
              <Combobox
                id="assignment-user"
                options={users.map((user) => ({
                  value: user.employee_no,
                  label: `${user.name} (${user.employee_no})`,
                }))}
                value={form.empnum}
                selectedLabel={form.empnum ? `${selectedName || "Employee"} (${form.empnum})` : undefined}
                onValueChange={(value) => {
                  setForm((current) => ({ ...current, empnum: value }));
                  setSelectedName(users.find((user) => user.employee_no === value)?.name ?? "");
                  setSearchInput("");
                  setSearchTerm("");
                  setErrors((current) => ({ ...current, empnum: undefined }));
                }}
                searchValue={searchInput}
                onSearchChange={setSearchInput}
                shouldFilter={false}
                loading={searching || searchTerm !== searchInput.trim()}
                placeholder="Select an employee"
                searchPlaceholder="Search name or employee number…"
                emptyMessage={userError ? "Unable to load employees." : "No employees found."}
              />
              {errors.empnum && <p className="text-sm text-destructive">{errors.empnum[0]}</p>}
            </div>
            {fields.map((field) => (
              <div key={field.key} className="space-y-2">
                <Label htmlFor={`assignment-${field.key}`}>
                  {field.label}{field.optional ? " (optional)" : ""}
                </Label>
                <Input
                  id={`assignment-${field.key}`}
                  value={form[field.key]}
                  required={!field.optional}
                  maxLength={255}
                  onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
                />
                {errors[field.key] && <p className="text-sm text-destructive">{errors[field.key][0]}</p>}
              </div>
            ))}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : isEdit ? "Save changes" : "Add assignment"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function LaptopAssignmentPage() {
  const { data: assignments = [], error, isLoading, mutate } = useSWR(
    "/api/laptop-assignments", fetchLaptopAssignments,
  );
  const [dialog, setDialog] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const guideState = error ? "error" : isLoading ? "loading" : assignments.length ? "available" : "empty";

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteLaptopAssignment(Object.fromEntries(keys.map((key) => [key, deleteTarget[key]])));
      setDeleteTarget(null);
      toast.success("Laptop assignment deleted.");
      try {
        await mutate();
      } catch {
        toast.error("Assignment deleted, but the list could not refresh.");
      }
    } catch (error) {
      toast.error(error?.response?.data?.message ?? "Unable to delete the laptop assignment.");
    } finally {
      setDeleting(false);
    }
  }
  const columns = useMemo(() => [
    {
      accessorKey: "employee_name",
      header: ({ column }) => <SortableHeader column={column}>Employee</SortableHeader>,
      cell: ({ row }) => <span className="font-medium">{row.original.employee_name}</span>,
    },
    ...fields.map((field) => ({
      accessorKey: field.key,
      header: ({ column }) => <SortableHeader column={column}>{field.label}</SortableHeader>,
      cell: ({ row }) => display(row.original[field.key]),
    })),
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div data-guide-target="laptop-row-actions" className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label={`View ${row.original.employee_name}'s laptop`} onClick={() => setDialog({ mode: "view", assignment: row.original })}>
            <Eye className="size-4" />
          </Button>
          <Button size="icon" variant="ghost" aria-label={`Edit ${row.original.employee_name}'s laptop`} onClick={() => setDialog({ mode: "edit", assignment: row.original })}>
            <Pencil className="size-4" />
          </Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${row.original.employee_name}'s laptop`} onClick={() => setDeleteTarget(row.original)}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ),
    },
  ], []);

  return (
    <div data-guide-state={guideState} className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Laptop Assignments</h1>
          <p className="text-sm text-muted-foreground">View and manage laptops assigned to employees.</p>
        </div>
        <Button data-guide-target="laptop-add-assignment" onClick={() => setDialog({ mode: "add" })}><Plus className="mr-2 size-4" />Add assignment</Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Assigned Laptops</CardTitle>
          <CardDescription>{isLoading ? "Loading assignments…" : `${assignments.length} assignments`}</CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <p data-guide-target="laptop-assignment-error" role="alert" className="text-sm text-destructive">Unable to load laptop assignments. Please refresh the page.</p>
          ) : isLoading ? (
            <div data-guide-target="laptop-assignment-loading"><TableSkeleton columns={columns.length} rows={6} /></div>
          ) : (
            <div className="overflow-x-auto">
              <DataTable columns={columns} data={assignments} filterColumn="employee_name" filterPlaceholder="Search employee name…" />
            </div>
          )}
        </CardContent>
      </Card>
      {dialog && <AssignmentDialog {...dialog} onClose={() => setDialog(null)} onSaved={() => mutate()} />}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete laptop assignment?</DialogTitle>
            <DialogDescription>
              {deleteTarget && `${deleteTarget.employee_name}'s ${deleteTarget.model} (${deleteTarget.ctrl_no}) will be removed from assignments and gatepasses.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={deleting} onClick={confirmDelete}>
              {deleting ? "Deleting…" : "Delete assignment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

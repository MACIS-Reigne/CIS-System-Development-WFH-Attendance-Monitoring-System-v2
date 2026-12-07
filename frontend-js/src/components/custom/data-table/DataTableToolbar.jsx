import { useState } from "react";
import { X, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTableViewOptions } from "./DataTableViewOptions";

export function DataTableToolbar({
  table,
  globalFilter,
  onGlobalFilterChange,
  onReset,
  hasActiveFilters = false,
  searchPlaceholder = "Search all columns...",
  children,
}) {
  const [draftSearch, setDraftSearch] = useState(globalFilter);
  const isFiltered = hasActiveFilters || globalFilter.length > 0 || draftSearch.length > 0;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <form
          className="flex w-full items-center gap-2 sm:w-auto"
          onSubmit={(event) => {
            event.preventDefault();
            const search = draftSearch.trim();
            setDraftSearch(search);
            onGlobalFilterChange(search);
          }}
        >
          <div className="relative flex-1 sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search requests"
              placeholder={searchPlaceholder}
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              className="h-8 w-full pl-8 sm:w-[250px]"
            />
          </div>
          {/* <Button type="submit" size="sm" className="h-8">
            Apply Search
          </Button> */}
        </form>
        {children}
        {isFiltered && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2 lg:px-3"
            onClick={() => {
              setDraftSearch("");
              onReset();
            }}
          >
            Reset
            <X className="ml-2 size-4" />
          </Button>
        )}
      </div>
      <DataTableViewOptions table={table} />
    </div>
  );
}

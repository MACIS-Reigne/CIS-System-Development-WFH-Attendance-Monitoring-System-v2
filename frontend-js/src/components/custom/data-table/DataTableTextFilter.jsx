import { useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function DataTableTextFilter({ column, title, placeholder }) {
  const filterValue = column?.getFilterValue() ?? "";
  const [draftValue, setDraftValue] = useState(filterValue);
  const [open, setOpen] = useState(false);

  const applySearch = () => {
    column?.setFilterValue(draftValue.trim() || undefined);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setDraftValue(column?.getFilterValue() ?? "");
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("h-8 border-dashed", filterValue && "border-solid")}
        >
          <Search className="mr-2 size-4" />
          {filterValue ? (
            <span className="max-w-[120px] truncate">{filterValue}</span>
          ) : (
            <span>{title ?? "Text filter"}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[220px] space-y-3 p-3" align="start">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            applySearch();
          }}
        >
          <p className="text-sm font-medium">{title ?? "Text filter"}</p>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={`Search ${title ?? "column"}`}
              placeholder={placeholder ?? `Filter ${title?.toLowerCase() ?? "column"}...`}
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              className="h-8 pl-8"
            />
            {draftValue && (
              <button
                type="button"
                aria-label="Clear search input"
                onClick={() => setDraftValue("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <Button type="submit" size="sm" className="w-full">
            Apply Search
          </Button>
        </form>
        {filterValue && (
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs"
            onClick={() => {
              column?.setFilterValue(undefined);
              setDraftValue("");
              setOpen(false);
            }}
          >
            Clear
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

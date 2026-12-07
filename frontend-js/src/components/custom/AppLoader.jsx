import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const layouts = {
  inline: "inline-flex flex-row gap-2",
  section: "flex min-h-40 flex-col gap-3 py-8",
  page: "flex min-h-[50vh] flex-col gap-3 px-6 py-10",
  screen: "flex min-h-screen flex-col gap-3 px-6 py-10",
};

export function AppLoader({ label = "Loading…", variant = "section", className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("items-center justify-center text-muted-foreground", layouts[variant], className)}
    >
      <span className={cn("flex items-center justify-center rounded-full bg-primary/10 text-primary", variant === "inline" ? "size-7" : "size-11")}>
        <LoaderCircle className={cn("motion-safe:animate-spin", variant === "inline" ? "size-4" : "size-6")} aria-hidden="true" />
      </span>
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

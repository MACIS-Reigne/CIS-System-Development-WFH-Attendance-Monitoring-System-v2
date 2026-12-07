"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { io } from "socket.io-client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/features/notifications/api";
import { useAuthContext } from "@/lib/auth/AuthHook";

function notificationDate(value) {
  if (!value) return "";
  const date = parseISO(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? String(value) : format(date, "MMM d, yyyy h:mm a");
}

export function NotificationBell() {
  const router = useRouter();
  const { user } = useAuthContext();
  const employeeNo = user?.data?.profile?.employee_no;
  const token = user?.accessToken;
  const [page, setPage] = useState(1);
  const [updating, setUpdating] = useState(false);
  const { data, error, isLoading, mutate } = useSWR(
    employeeNo ? ["/api/notifications", employeeNo, page] : null,
    ([, , currentPage]) => fetchNotifications(currentPage),
    { refreshInterval: 30000 },
  );
  const unread = data?.unread_count ?? 0;
  const pagination = data?.pagination;

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!employeeNo || !token || !url) return;

    const socket = io(url, {
      auth: { token },
      transports: ["websocket"],
    });
    const refresh = () => void mutate();
    socket.on("connect", refresh);
    socket.on("approval-notification", refresh);

    return () => {
      socket.off("connect", refresh);
      socket.off("approval-notification", refresh);
      socket.disconnect();
    };
  }, [employeeNo, token, mutate]);

  async function markRead(item) {
    setUpdating(true);
    try {
      await markNotificationRead(item.id);
      await mutate();
    } catch {
      toast.error("Unable to mark notification as read.");
    } finally {
      setUpdating(false);
    }
    if (item.approval_level === 0 || item.approval_level === 3) router.push("/request/approvals");
  }

  async function markAllRead() {
    setUpdating(true);
    try {
      await markAllNotificationsRead();
      await mutate();
    } catch {
      toast.error("Unable to mark notifications as read.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && void mutate()}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative inline-flex items-center justify-center rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-xs text-muted-foreground">
              {unread === 1 ? "1 unread notification" : `${unread} unread notifications`}
            </p>
          </div>
          <Button variant="ghost" size="sm" disabled={!unread || updating} onClick={markAllRead}>
            Mark all read
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {error ? (
            <div className="space-y-2 p-4 text-sm">
              <p>Unable to load notifications.</p>
              <Button variant="outline" size="sm" onClick={() => mutate()}>
                Retry
              </Button>
            </div>
          ) : isLoading ? (
            <p className="p-4 text-sm text-muted-foreground">Loading notifications…</p>
          ) : data?.items?.length ? (
            data.items.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={updating}
                onClick={() => markRead(item)}
                className={`w-full border-b px-3 py-3 text-left transition-colors hover:bg-accent/70 disabled:opacity-60 ${item.read_at ? "" : "bg-primary/5"}`}
              >
                <span className="flex items-start gap-2">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${item.read_at ? "bg-transparent" : "bg-primary"}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="block text-xs text-muted-foreground">{item.message}</span>
                    <time
                      className="block text-xs text-muted-foreground"
                      dateTime={item.created_at}
                    >
                      {notificationDate(item.created_at)}
                    </time>
                  </span>
                </span>
              </button>
            ))
          ) : (
            <p className="p-4 text-sm text-muted-foreground">No notifications yet.</p>
          )}
        </div>
        {pagination && pagination.last_page > 1 && (
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs">
            <Button
              variant="outline"
              size="xs"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span className="text-muted-foreground">
              Page {pagination.current_page} of {pagination.last_page}
            </span>
            <Button
              variant="outline"
              size="xs"
              disabled={page >= pagination.last_page}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

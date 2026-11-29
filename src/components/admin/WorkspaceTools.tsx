"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bell,
  Search,
  Users,
  CalendarCheck,
  Mail,
  Map,
  MapPin,
  Compass,
  Car,
  FileText,
  PanelsTopLeft,
  type LucideIcon,
} from "lucide-react";
import { ADMIN_NAV } from "@/features/admin/navigation";
import { useAuth } from "@/lib/admin/auth";
import { api, errorMessage } from "@/lib/admin/api";
import { Button, Input, Modal, StatusBadge } from "./ui";
import { Drawer } from "./Drawer";
interface Notification {
  key: string;
  title: string;
  label: string;
  href: string;
  createdAt: string;
  read: boolean;
}
interface Result {
  module: string;
  label: string;
  status: string;
  href: string;
}
const icons: Record<string, LucideIcon> = {
  bookings: CalendarCheck,
  enquiries: CalendarCheck,
  messages: Mail,
  customers: Users,
  tours: Map,
  destinations: MapPin,
  excursions: Compass,
  vehicles: Car,
  blog: FileText,
  pages: PanelsTopLeft,
};
export function useAdminCounts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-attention-counts", user?.id],
    enabled: !!user,
    staleTime: 30000,
    refetchInterval: 60000,
    queryFn: async () => {
      const response = await api.get<Notification[]>("/admin/notifications");
      const cards: Record<string, number> = {};
      const keys: Record<string, string> = {
        bookings: "newBookings",
        enquiries: "newEnquiries",
        contacts: "newMessages",
        reviews: "pendingReviews",
      };
      for (const item of response.data)
        if (!item.read) {
          const key = keys[item.key.split(":")[0]];
          cards[key] = (cards[key] ?? 0) + 1;
        }
      return { ...response, data: { cards, items: response.data } };
    },
  });
}
export function AdminTools() {
  const { can } = useAuth();
  const router = useRouter();
  const counts = useAdminCounts();
  const [command, setCommand] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommand((open) => !open);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const pages = ADMIN_NAV.flatMap((group) =>
    group.href
      ? [{ label: group.label, href: group.href, perm: group.perm }]
      : (group.children ?? []),
  ).filter(
    (page) =>
      (!page.perm || can(page.perm)) &&
      page.label.toLowerCase().includes(query.toLowerCase()),
  );
  const records = useQuery({
    queryKey: ["admin-command-records", debounced],
    enabled: command && debounced.length >= 2,
    queryFn: () =>
      api.get<Result[]>(
        `/admin/workspace/search?search=${encodeURIComponent(debounced)}`,
      ),
  });
  const items = counts.data?.data.items ?? [];
  const total = items.filter((item) => !item.read).length;
  const navigate = (href: string) => {
    setCommand(false);
    setQuery("");
    router.push(href);
  };
  const mark = async (keys: string[], read: boolean) => {
    if (!keys.length) return;
    setBusy(true);
    try {
      await api.patch("/admin/notifications/read", { keys, read });
      await counts.refetch();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setCommand(true)}
        aria-label="Search admin (Control or Command K)"
        className="inline-flex h-11 min-w-11 items-center justify-center gap-3 rounded-xl border border-slate-200 px-2 text-sm text-slate-500 lg:px-3"
      >
        <Search className="h-4 w-4" />
        <span className="hidden 2xl:inline">Search workspace</span>
        <kbd className="hidden text-xs lg:inline">⌘/Ctrl K</kbd>
      </button>
      <button
        type="button"
        onClick={() => setNotifications(true)}
        aria-label={`Notifications: ${total} unread`}
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
      >
        <Bell className="h-5 w-5" />
        {total > 0 && (
          <span className="absolute end-0 top-0 rounded-full bg-forest-800 px-1 text-[10px] text-white">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      <Modal
        open={command}
        onClose={() => setCommand(false)}
        title="Search workspace"
      >
        <div
          onKeyDown={(event) => {
            if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
            const targets = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                "input,button[data-result]",
              ),
            );
            const index = targets.indexOf(
              document.activeElement as HTMLElement,
            );
            event.preventDefault();
            targets[
              (index + (event.key === "ArrowDown" ? 1 : -1) + targets.length) %
                targets.length
            ]?.focus();
          }}
        >
          <Input
            aria-label="Search pages and records"
            placeholder="Search records across the workspace…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="mt-4 max-h-[60dvh] overflow-y-auto">
            <p className="mb-2 text-xs font-semibold text-slate-500">Pages</p>
            {pages.map((page) => (
              <button
                data-result
                key={page.href}
                onClick={() => navigate(page.href)}
                className="block min-h-11 w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-slate-100"
              >
                {page.label}
              </button>
            ))}
            {debounced.length >= 2 && (
              <>
                <p className="mb-2 mt-4 text-xs font-semibold text-slate-500">
                  Records
                </p>
                {records.isFetching && <p role="status">Searching…</p>}
                {records.error && (
                  <p className="text-sm text-red-600">
                    {errorMessage(records.error)}
                  </p>
                )}
                {records.data?.data.map((record) => {
                  const Icon = icons[record.module] ?? FileText;
                  return (
                    <button
                      data-result
                      key={record.href}
                      onClick={() => navigate(record.href)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm hover:bg-slate-100"
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1 break-words">
                        {record.label}
                        <span className="ms-2 text-xs text-slate-500">
                          {record.module}
                        </span>
                      </span>
                      <StatusBadge status={record.status} />
                    </button>
                  );
                })}
                {!records.isFetching &&
                  !records.error &&
                  !records.data?.data.length && (
                    <p className="text-sm text-slate-500">
                      No matching records.
                    </p>
                  )}
              </>
            )}
          </div>
        </div>
      </Modal>
      <Drawer
        open={notifications}
        onClose={() => setNotifications(false)}
        title="Notifications"
      >
        <Button
          variant="outline"
          disabled={!total || busy}
          onClick={() =>
            mark(
              items.filter((item) => !item.read).map((item) => item.key),
              true,
            )
          }
        >
          Mark all read
        </Button>
        {counts.isLoading ? (
          <p role="status">Loading…</p>
        ) : counts.error ? (
          <p className="text-sm text-red-600">{errorMessage(counts.error)}</p>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((item) => (
              <article
                key={item.key}
                className={`rounded-xl border p-4 ${item.read ? "border-slate-200" : "border-forest-600 bg-forest-50"}`}
              >
                <Link
                  href={item.href}
                  onClick={() => {
                    void mark([item.key], true);
                    setNotifications(false);
                  }}
                  className="block text-sm"
                >
                  <strong>{item.title}</strong>
                  <p>{item.label}</p>
                  <time className="text-xs text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => mark([item.key], !item.read)}
                >
                  {item.read ? "Mark unread" : "Mark read"}
                </Button>
              </article>
            ))}
            {!items.length && (
              <p className="text-sm text-slate-500">
                No notifications in the last 30 days.
              </p>
            )}
            <p className="text-xs text-slate-500">
              Latest 50 items per module from the last 30 days. Refreshed every
              60 seconds.
            </p>
          </div>
        )}
      </Drawer>
    </>
  );
}

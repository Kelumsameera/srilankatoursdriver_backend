"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/admin/api";
import { Drawer } from "@/components/admin/Drawer";
import { BookingWorkspace } from "@/components/admin/BookingWorkspace";
import {
  Button,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
} from "@/components/admin/ui";
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const tones: Record<string, string> = {
  new: "bg-sky-50 text-sky-800",
  contacted: "bg-violet-50 text-violet-800",
  quoted: "bg-amber-50 text-amber-800",
  confirmed: "bg-emerald-50 text-emerald-800",
  deposit_paid: "bg-teal-50 text-teal-800",
  fully_paid: "bg-green-50 text-green-800",
  completed: "bg-slate-100 text-slate-700",
  cancelled: "bg-red-50 text-red-800",
  no_show: "bg-red-50 text-red-800",
};
interface Trip {
  _id: string;
  reference: string;
  startDate: string;
  endDate?: string;
  status: string;
  customer?: { name?: string };
}
export default function CalendarPage() {
  const [anchor, setAnchor] = useState(() => dayKey(new Date()));
  const [mode, setMode] = useState("month");
  const [selected, setSelected] = useState("");
  const date = new Date(`${anchor}T12:00:00Z`);
  const start = new Date(date);
  if (mode === "month") start.setUTCDate(1);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const days = Array.from({ length: mode === "month" ? 42 : 7 }, (_, index) => {
    const result = new Date(start);
    result.setUTCDate(result.getUTCDate() + index);
    return dayKey(result);
  });
  const query = useQuery({
    queryKey: ["booking-calendar", days[0], days.at(-1)],
    queryFn: () =>
      api.get<Trip[]>(
        `/admin/bookings/calendar?from=${days[0]}&to=${days.at(-1)}T23:59:59Z`,
      ),
  });
  const move = (amount: number) => {
    const next = new Date(date);
    if (mode === "month") {
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + amount);
    } else next.setUTCDate(next.getUTCDate() + amount * 7);
    setAnchor(dayKey(next));
  };
  return (
    <div className="space-y-5">
      <PageHeader
        title="Trip calendar"
        description="Click a trip to view its details. Up to 500 trips are shown per range."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => move(-1)}>
          Previous
        </Button>
        <strong>
          {date.toLocaleDateString("en", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </strong>
        <Button variant="outline" onClick={() => move(1)}>
          Next
        </Button>
        <Button variant="outline" onClick={() => setAnchor(dayKey(new Date()))}>
          Today
        </Button>
        <select
          aria-label="Calendar view"
          value={mode}
          onChange={(event) => setMode(event.target.value)}
          className="rounded-xl border bg-white p-3"
        >
          <option value="month">Month</option>
          <option value="week">Week</option>
        </select>
      </div>
      {query.isLoading ? (
        <LoadingBlock />
      ) : query.error ? (
        <ErrorBlock
          message={errorMessage(query.error)}
          onRetry={() => query.refetch()}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div className="grid min-w-[700px] grid-cols-7">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <div key={day} className="border-b p-3 text-sm font-medium">
                {day}
              </div>
            ))}
            {days.map((day) => (
              <section
                key={day}
                aria-label={day}
                className="min-h-32 border-b border-e border-slate-100 p-2"
              >
                <h2 className="mb-2 text-xs text-slate-500">{day.slice(5)}</h2>
                {query.data?.data
                  .filter(
                    (trip) =>
                      trip.startDate.slice(0, 10) <= day &&
                      (trip.endDate ?? trip.startDate).slice(0, 10) >= day,
                  )
                  .map((trip) => (
                    <button
                      key={trip._id}
                      type="button"
                      onClick={() => setSelected(trip._id)}
                      className={`mb-2 block w-full rounded-lg p-2 text-start text-xs ${tones[trip.status] ?? tones.quoted}`}
                    >
                      <strong className="block">{trip.reference}</strong>
                      {trip.customer?.name}
                      <span className="block">
                        {trip.status.replaceAll("_", " ")}
                      </span>
                    </button>
                  ))}
              </section>
            ))}
          </div>
        </div>
      )}
      <Drawer
        open={!!selected}
        onClose={() => setSelected("")}
        title="Booking details"
      >
        {selected && (
          <>
            <Link
              href={`/admin/bookings/${selected}`}
              className="mb-4 inline-block text-sm text-forest-700 underline"
            >
              Open full booking and status history
            </Link>
            <BookingWorkspace id={selected} />
          </>
        )}
      </Drawer>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { Card, ErrorBlock, LoadingBlock } from "./ui";
interface Metrics {
  revenue: { _id: string; amount: number }[];
  depositsPending: number;
  driversOnDuty: number;
  pickups: {
    _id: string;
    reference: string;
    customer?: { name?: string };
    pickupLocation?: string;
    pickupTime?: string;
  }[];
}
export function OperationsMetrics() {
  const { can } = useAuth();
  const query = useQuery({
    queryKey: ["operations-metrics"],
    enabled: can("bookings:read"),
    queryFn: () => api.get<Metrics>("/admin/workspace/metrics"),
    refetchInterval: 60000,
  });
  if (!can("bookings:read")) return null;
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data || query.error)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const metrics = query.data.data;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card title="Revenue this month">
          {metrics.revenue.length ? (
            metrics.revenue.map((item) => (
              <p key={item._id} className="text-2xl font-semibold">
                {item._id} {item.amount.toFixed(2)}
              </p>
            ))
          ) : (
            <p className="text-sm text-slate-500">No payments recorded.</p>
          )}
        </Card>
        <Card title="Deposits pending">
          <p className="text-3xl font-semibold">{metrics.depositsPending}</p>
        </Card>
        <Card title="Drivers on duty today">
          <p className="text-3xl font-semibold">{metrics.driversOnDuty}</p>
        </Card>
      </div>
      <Card title="Today's pickups (Sri Lanka time)">
        <ul className="divide-y divide-slate-100">
          {metrics.pickups.map((trip) => (
            <li key={trip._id}>
              <Link
                href={`/admin/bookings/${trip._id}`}
                className="block py-3 text-sm text-forest-700"
              >
                {trip.pickupTime || "Time not set"} · {trip.reference} ·{" "}
                {trip.customer?.name} · {trip.pickupLocation}
              </Link>
            </li>
          ))}
        </ul>
        {!metrics.pickups.length && (
          <p className="text-sm text-slate-500">No pickups scheduled today.</p>
        )}
      </Card>
    </div>
  );
}

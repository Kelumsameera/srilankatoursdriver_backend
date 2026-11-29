"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { RESOURCES } from "@/features/admin/resources";
import { EntityForm } from "@/components/admin/form/EntityForm";
import { ErrorBlock, LoadingBlock, PageHeader } from "@/components/admin/ui";
import type { FormSection } from "@/components/admin/form/types";
import type { GroupPrice } from "@/types/cms";

const pricingFields = RESOURCES.tours.sections.flatMap((section) => section.fields).filter((field) => ["price", "currency", "priceNote", "groupPrices"].includes(field.name));
const sections: FormSection[] = [{ title: "Pricing and calculation", description: "Total = saved price for this package, traveller count and vehicle. Per person = total ÷ travellers. Open a variation to view its calculation, or add a new variation.", fields: pricingFields }];
type Tour = Record<string, unknown> & { _id: string; title: string };

function SavedPricing({ tour }: { tour: Tour }) {
  const rows = (tour.groupPrices ?? []) as GroupPrice[];
  const currency = String(tour.currency || "USD");
  const money = (amount: number) => `${currency} ${amount.toLocaleString("en", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <h2 className="text-lg font-semibold">Current saved prices — {tour.title}</h2>
      <p className="text-sm text-slate-600">Package duration: {String(tour.durationDays ?? 1)} days. Each total covers the whole package; it is not multiplied by the number of days or people.</p>
      <div className="rounded-lg bg-slate-50 p-4 text-sm">
        <p>Total = saved price matching package + traveller count + vehicle.</p>
        <p>Per person = total / travellers (adults + children).</p>
        <p className="mt-2">These are fixed prices entered by staff. Hotel costs, vehicle daily rates, activities and profit are not calculated separately by the current system.</p>
      </div>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Saved package pricing and per-person calculations</caption>
            <thead><tr className="border-b"><th className="p-3">Travellers</th><th className="p-3">Vehicle</th><th className="p-3">Package total</th><th className="p-3">Per-person calculation</th></tr></thead>
            <tbody>{rows.map((row, index) => (
              <tr key={index} className="border-b">
                <td className="p-3">{row.persons}</td><td className="p-3">{row.vehicle || "Any vehicle"}</td>
                <td className="p-3 font-medium">{money(row.price)}</td>
                <td className="p-3">{money(row.price)} / {row.persons} = {row.persons > 0 ? money(row.price / row.persons) : "Invalid traveller count"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="text-sm text-slate-600">No group prices saved. Bookings show price on request until a matching price variation is added.</p>}
      <p className="text-sm text-slate-600">Card “from” price: {typeof tour.price === "number" ? money(tour.price) : "Price on request"}. This is set separately and is not used to calculate the booking total.</p>
    </section>
  );
}

export default function TourPricingPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ["pricing-tours", search, page], queryFn: () => api.get<Tour[]>(`/admin/tours?limit=25&page=${page}&search=${encodeURIComponent(search)}`), enabled: can("tours:read") });
  const tour = useQuery({ queryKey: ["item", "tours", selected], queryFn: () => api.get<Tour>(`/admin/tours/${selected}`), enabled: !!selected && can("tours:read") });
  if (!can("tours:read")) return <p>You do not have permission to view tour pricing.</p>;
  return (
    <div className="space-y-6">
      <PageHeader title="Tour pricing" />
      <div className="space-y-3 rounded-xl border bg-white p-5">
        <label className="block text-sm font-medium" htmlFor="pricing-search">Find a tour package</label>
        <input id="pricing-search" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="w-full rounded-lg border p-3" />
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorBlock message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : (
          <>
            <p className="text-sm text-slate-600">Browse existing prices below. Choose Edit pricing to change a package.</p>
            <div className="flex items-center gap-4 text-sm">
              <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">Previous</button>
              <span>Page {page}</span>
              <button type="button" disabled={(list.data?.data.length ?? 0) < 25} onClick={() => setPage(page + 1)} className="disabled:opacity-40">Next</button>
            </div>
          </>
        )}
      </div>
      {list.data?.data.map((item) => (
        <div key={item._id} className="space-y-3">
          <SavedPricing tour={item} />
          <button type="button" aria-expanded={selected === item._id} aria-controls={selected === item._id ? "package-pricing-editor" : undefined} onClick={() => setSelected(selected === item._id ? "" : item._id)} className="rounded-lg bg-forest-800 px-4 py-2 text-sm font-medium text-white">
            {selected === item._id ? "Close pricing editor" : can("tours:update") ? "Edit pricing" : "View pricing details"} — {item.title}
          </button>
          {selected === item._id && (tour.isLoading ? <LoadingBlock /> : tour.error ? <ErrorBlock message={errorMessage(tour.error)} onRetry={() => tour.refetch()} /> : tour.data && (
            <div id="package-pricing-editor">
              <EntityForm key={selected} sections={sections} initial={tour.data.data} readOnly={!can("tours:update")} submitLabel="Save pricing" onSubmit={async (payload) => {
                await api.put(`/admin/tours/${selected}`, payload);
                await Promise.all([
                  qc.invalidateQueries({ queryKey: ["item", "tours", selected] }),
                  qc.invalidateQueries({ queryKey: ["list", "tours"] }),
                  qc.invalidateQueries({ queryKey: ["pricing-tours"] }),
                ]);
              }} />
            </div>
          ))}
        </div>
      ))}
      {list.data && !list.data.data.length && <p className="text-sm text-slate-600">No tour packages found.</p>}
    </div>
  );
}

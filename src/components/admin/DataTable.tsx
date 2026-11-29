"use client";
import { useState, type ReactNode } from "react";
import { Button } from "./ui";
export interface DataColumn<T> { key: string; label: string; render: (row: T) => ReactNode; }
export function DataTable<T extends { _id: string }>({ rows, columns, actions, bulkActions = [] }: { rows: T[]; columns: DataColumn<T>[]; actions?: (row: T) => ReactNode; bulkActions?: { label: string; run: (rows: T[]) => Promise<void> }[] }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const visible = columns.filter((column) => !hidden.includes(column.key));
  const picked = rows.filter((row) => selected.includes(row._id));
  const toggle = (id: string) => setSelected((previous) => previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id]);
  const checkbox = (row: T) => bulkActions.length > 0 && <input type="checkbox" aria-label={`Select record ${row._id}`} checked={selected.includes(row._id)} onChange={() => toggle(row._id)} />;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3"><details className="relative"><summary className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm">Columns</summary><div className="absolute start-0 z-20 mt-2 min-w-52 space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">{columns.map((column) => <label key={column.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!hidden.includes(column.key)} disabled={visible.length === 1 && !hidden.includes(column.key)} onChange={() => setHidden((previous) => previous.includes(column.key) ? previous.filter((key) => key !== column.key) : [...previous, column.key])} />{column.label}</label>)}</div></details>
      {bulkActions.length > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rows.length > 0 && picked.length === rows.length} onChange={(event) => setSelected(event.target.checked ? rows.map((row) => row._id) : [])} />Select page ({picked.length})</label>}
      {picked.length > 0 && bulkActions.map((action) => <Button key={action.label} variant="outline" loading={busy} onClick={async () => { setBusy(true); try { await action.run(picked); setSelected([]); } finally { setBusy(false); } }}>{action.label}</Button>)}
    </div>
    <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block"><table className="w-full text-sm"><thead><tr>{bulkActions.length > 0 && <th className="p-3"><span className="sr-only">Select</span></th>}{visible.map((column) => <th key={column.key} scope="col" className="p-3 text-start">{column.label}</th>)}{actions && <th className="p-3 text-end">Actions</th>}</tr></thead><tbody>{rows.map((row) => <tr key={row._id} className="border-t border-slate-100">{bulkActions.length > 0 && <td className="p-3">{checkbox(row)}</td>}{visible.map((column) => <td key={column.key} className="max-w-80 break-words p-3">{column.render(row)}</td>)}{actions && <td className="p-3">{actions(row)}</td>}</tr>)}</tbody></table></div>
    <div className="space-y-3 md:hidden">{rows.map((row) => <article key={row._id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">{checkbox(row)}<dl className="space-y-3">{visible.map((column) => <div key={column.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3"><dt className="text-xs font-medium text-slate-500">{column.label}</dt><dd className="min-w-0 break-words text-sm">{column.render(row)}</dd></div>)}</dl>{actions && <div className="border-t border-slate-100 pt-3">{actions(row)}</div>}</article>)}</div>
    {!rows.length && <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No records match. Try clearing your filters.</p>}
  </div>;
}

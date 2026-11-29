"use client";
import { Input, Label } from "./ui";
import { useId } from "react";
export function DateRangePicker({ from, to, onChange }: { from: string; to: string; onChange: (range: { from: string; to: string }) => void }) {
  const id = useId();
  return <fieldset className="flex min-w-0 flex-wrap gap-3"><legend className="sr-only">Date range</legend>
    <div><Label htmlFor={`${id}-from`}>From</Label><Input id={`${id}-from`} type="date" value={from} max={to || undefined} onChange={(event) => onChange({ from: event.target.value, to })} /></div>
    <div><Label htmlFor={`${id}-to`}>To</Label><Input id={`${id}-to`} type="date" value={to} min={from || undefined} onChange={(event) => onChange({ from, to: event.target.value })} /></div>
  </fieldset>;
}

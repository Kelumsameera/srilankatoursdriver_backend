export interface GroupPrice {
  persons: number;
  price: number;
  vehicle?: string;
}

/** The price-list row for exactly this many travellers (none above the largest group listed). */
export function groupPriceFor(rows: GroupPrice[] | undefined, persons: number, vehicle?: string): GroupPrice | undefined {
  if (!rows?.length || !Number.isFinite(persons) || persons < 1) return undefined;
  const matches = rows.filter((r) => r.persons === persons);
  if (vehicle) return matches.find((r) => r.vehicle === vehicle);
  return matches.length === 1 ? matches[0] : matches.find((r) => !r.vehicle);
}

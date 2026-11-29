import { Booking } from "../models/Booking.js";
export async function dispatchConflicts(id: string, data: Record<string, unknown>): Promise<Array<{ _id: unknown; reference?: string }>> {
  const vehicle = data.dispatchVehicle ?? data.vehicle;
  const assignments = [...(data.driver ? [{ driver: data.driver }] : []), ...(vehicle ? [{ dispatchVehicle: vehicle }, { vehicle }] : [])];
  if (!assignments.length || !data.startDate || ["cancelled", "completed", "no_show"].includes(String(data.status))) return [];
  const filter: any = {
    _id: { $ne: id },
    status: { $nin: ["cancelled", "completed", "no_show"] },
    $and: [
      { $or: assignments },
      { startDate: { $lte: data.endDate ?? data.startDate } },
      { $or: [{ endDate: { $gte: data.startDate } }, { endDate: null, startDate: { $gte: data.startDate } }] },
    ],
  };
  return (Booking.find(filter).select("reference").limit(50).lean() as any);
}

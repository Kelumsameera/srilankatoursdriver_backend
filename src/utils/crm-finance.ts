export const PAYMENT_METHODS = ["cash", "bank", "card", "online"] as const;
export function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
export function paymentSummary(
  total: number,
  deposit: number,
  payments: { amount: number }[],
) {
  const paid = money(
    payments.reduce((sum, payment) => sum + payment.amount, 0),
  );
  return {
    total: money(total),
    paid,
    balance: money(Math.max(0, total - paid)),
    depositDue: money(Math.max(0, Math.min(total, deposit) - paid)),
    overpaid: money(Math.max(0, paid - total)),
    status:
      paid === 0
        ? "unpaid"
        : paid >= total
          ? "fully_paid"
          : paid >= deposit && deposit > 0
            ? "deposit_paid"
            : "part_paid",
  };
}
export function quoteSummary(
  items: { quantity: number; unitPrice: number }[],
  discount: number,
) {
  const subtotal = money(
    items.reduce((sum, item) => sum + money(item.quantity * item.unitPrice), 0),
  );
  if (discount > subtotal) throw new Error("Discount cannot exceed subtotal");
  return {
    subtotal,
    discount: money(discount),
    total: money(subtotal - discount),
  };
}

const whole = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
const fraction = new Intl.NumberFormat("en-NG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNaira(kobo: number): string {
  if (kobo === 0) return "Free";
  return `₦${(kobo % 100 === 0 ? whole : fraction).format(kobo / 100)}`;
}

/** An amount of money, zero included ("₦0"): revenue and totals, never a ticket price. */
export function formatAmount(kobo: number): string {
  return kobo === 0 ? "₦0" : formatNaira(kobo);
}

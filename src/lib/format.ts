const whole = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
const fraction = new Intl.NumberFormat("en-NG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNaira(kobo: number): string {
  if (kobo === 0) return "Free";
  return `₦${(kobo % 100 === 0 ? whole : fraction).format(kobo / 100)}`;
}

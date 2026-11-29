export function gbp(pounds: number, opts: { pence?: boolean } = {}): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: opts.pence ? 2 : 0,
    minimumFractionDigits: opts.pence ? 2 : 0,
  }).format(Math.round(pounds * (opts.pence ? 100 : 1)) / (opts.pence ? 100 : 1));
}

export function kwh(n: number): string {
  return `${Math.round(n).toLocaleString("en-GB")} kWh`;
}

import Link from "next/link";
import { siteConfig } from "@/config/site";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 text-sm text-muted-foreground sm:grid-cols-[2fr_1fr_1fr]">
        <div className="space-y-2">
          <p className="font-medium text-foreground">{siteConfig.name}</p>
          <p>
            Independent estimates using published Ofgem price cap rates and live supplier prices. Not regulated financial
            advice. Always check prices with the supplier before you switch.
          </p>
        </div>
        <nav aria-label="Product" className="flex flex-col gap-2">
          <Link className="hover:text-foreground" href="/check">Check my home</Link>
          <Link className="hover:text-foreground" href="/how-it-works">How we calculate</Link>
        </nav>
        <nav aria-label="Legal" className="flex flex-col gap-2">
          <Link className="hover:text-foreground" href="/privacy">Privacy</Link>
          <Link className="hover:text-foreground" href="/terms">Terms and disclaimer</Link>
        </nav>
      </div>
    </footer>
  );
}

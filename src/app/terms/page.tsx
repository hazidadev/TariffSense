import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Terms and disclaimer", alternates: { canonical: "/terms" } };

export default function Terms() {
  return (
    <Prose>
      <h1>Terms and disclaimer</h1>
      <h2>Estimates, not advice</h2>
      <p>
        {siteConfig.name} gives estimates to help you compare energy tariffs. It is not regulated financial advice. Your real costs depend on how much energy
        you actually use, when you use it, and on prices that suppliers can change at any time.
      </p>
      <h2>Check before you switch</h2>
      <p>
        Always confirm the unit rates, standing charges, exit fees and contract terms with the supplier before you sign up. The supplier&apos;s quote is
        what you&apos;ll pay.
      </p>
      <h2>Coverage</h2>
      <p>
        We cover domestic energy in England, Scotland and Wales. We don&apos;t yet have prices from every supplier, so there may be cheaper deals we
        can&apos;t see. We tell you which sources each result uses.
      </p>
      <h2>Links and commission</h2>
      <p>
        Some &quot;switch&quot; links may earn us a fee. When they do, we say so next to the link. Fees never change the order of results: tariffs are always ranked by
        estimated cost for your home.
      </p>
    </Prose>
  );
}

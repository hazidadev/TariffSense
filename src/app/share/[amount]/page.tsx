import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { siteConfig } from "@/config/site";

/** Only a whole-pound amount is ever in the URL: no personal details are shared. */
function parseAmount(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 100000 ? n : null;
}

export async function generateMetadata({ params }: PageProps<"/share/[amount]">): Promise<Metadata> {
  const amount = parseAmount((await params).amount);
  const title = amount ? `I could save £${amount.toLocaleString("en-GB")} a year on energy` : siteConfig.tagline;
  return {
    title: { absolute: title },
    description: "Check your home in 2 minutes and see the cheapest gas and electricity tariff for you.",
    openGraph: { title, description: "Find the cheapest energy tariff for your home in 2 minutes." },
    robots: { index: false },
  };
}

async function Amount({ params }: { params: PageProps<"/share/[amount]">["params"] }) {
  await connection();
  const amount = parseAmount((await params).amount);
  return amount ? (
    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
      Someone just found a <span className="text-saving">£{amount.toLocaleString("en-GB")}</span> a year saving on their energy
    </h1>
  ) : (
    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Find your cheapest energy tariff</h1>
  );
}

export default function SharePage({ params }: PageProps<"/share/[amount]">) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-20 text-center">
      <Suspense fallback={<div className="h-20 w-full animate-pulse rounded-xl bg-muted" />}>
        <Amount params={params} />
      </Suspense>
      <p className="text-lg text-muted-foreground">How much could you save? It takes about 2 minutes, with no sign-up.</p>
      <Link href="/check" className={buttonVariants({ size: "lg", className: "h-12 px-6 text-base" })}>
        Check my home <ArrowRight aria-hidden />
      </Link>
    </div>
  );
}

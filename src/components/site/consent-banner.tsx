"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { getConsent, setConsent } from "@/lib/client/consent";

function subscribe(cb: () => void) {
  window.addEventListener("consentchange", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("consentchange", cb);
    window.removeEventListener("storage", cb);
  };
}

export function ConsentBanner() {
  // On the server (and during hydration) treat consent as given so the banner never flashes.
  const consent = useSyncExternalStore(subscribe, getConsent, () => "essential" as const);
  if (consent !== null) return null;
  return (
    <div role="region" aria-label="Cookie choices" className="fixed inset-x-0 bottom-0 z-40 p-3 sm:p-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border bg-card p-4 text-sm shadow-lg sm:flex-row sm:items-center">
        <p className="text-muted-foreground sm:flex-1">
          We only use essential storage to make this site work, and never advertising cookies. You can allow anonymous usage stats
          to help us improve. <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">Privacy policy</Link>
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="lg" onClick={() => setConsent("essential")}>Essential only</Button>
          <Button size="lg" onClick={() => setConsent("all")}>Allow stats</Button>
        </div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };

export default function Offline() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">You&apos;re offline</h1>
      <p className="text-muted-foreground">We need a connection to fetch today&apos;s energy prices. Reconnect and try again.</p>
    </div>
  );
}

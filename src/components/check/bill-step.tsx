"use client";

import { Camera, CheckCircle2, FileUp, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import type { BillPatch } from "@/lib/bill/to-draft";
import type { Draft } from "@/lib/client/storage";

const MAX_UPLOAD = 4 * 1024 * 1024;

/** Shrink photos before upload: phone photos are often 5-10 MB, and 2000px is plenty to read a bill. */
async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "bill.jpg", { type: "image/jpeg" }) : file;
  } catch {
    // HEIC and other formats the browser can't decode: send as-is and let the server decide.
    return file;
  }
}

const ERRORS: Record<string, string> = {
  not_configured: "Bill reading isn't switched on yet. Please answer the questions instead.",
  too_large: "That file is too big. Try a photo, or a PDF under 4 MB.",
  unsupported_type: "Please upload a photo (JPEG or PNG) or a PDF.",
  not_a_bill: "That doesn't look like a gas or electricity bill. Try another page, or your annual statement.",
  unreadable: "We couldn't read the details from that file. Try a clearer photo, or the PDF from your supplier's website or app.",
  busy: "We couldn't read it just now. Please try again in a minute.",
  limit_user: "You've reached today's limit for bill uploads. Answer a few quick questions instead, or try again tomorrow.",
  limit_total: "Bill reading is very busy today. Answer a few quick questions instead, or try again tomorrow.",
};

export function BillStep({
  draft,
  onApply,
  onSkip,
  onContinue,
}: {
  draft: Draft;
  onApply: (patch: BillPatch & { billFound: string[]; billNotes?: string | null; regionName?: string }) => void;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "reading" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function upload(raw: File | undefined) {
    if (!raw) return;
    setStatus("reading");
    setError(null);
    try {
      const file = await prepareFile(raw);
      if (file.size > MAX_UPLOAD) throw new Error("too_large");
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${siteConfig.apiBase}/api/bill`, { method: "POST", body: form });
      const body = await res.json().catch(() => ({ error: "busy" }));
      if (!res.ok) throw new Error(body.error ?? "busy");

      const patch = body.patch as BillPatch;
      let regionName: string | undefined;
      if (patch.postcode) {
        const r = await fetch(`${siteConfig.apiBase}/api/region?postcode=${encodeURIComponent(patch.postcode)}`)
          .then((x) => x.json())
          .catch(() => null);
        if (r?.ok) {
          regionName = r.region.name;
          patch.postcode = r.postcode;
        } else delete patch.postcode;
      }
      onApply({ ...patch, billFound: body.found, billNotes: body.notes, regionName });
      setStatus("idle");
    } catch (e) {
      setStatus("error");
      setError(ERRORS[(e as Error).message] ?? ERRORS.busy);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
      if (cameraRef.current) cameraRef.current.value = "";
    }
  }

  if (draft.billFound?.length) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-saving/30 bg-saving-soft p-5">
          <p className="font-medium">Here&apos;s what we found on your bill</p>
          <ul className="mt-3 space-y-2 text-sm">
            {draft.billFound.map((f) => (
              <li key={f} className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-saving" aria-hidden />
                {f}
              </li>
            ))}
            {draft.regionName && (
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-saving" aria-hidden />
                Area: {draft.regionName}
              </li>
            )}
          </ul>
          {draft.billNotes && <p className="mt-3 text-sm text-muted-foreground">Worth checking: {draft.billNotes}</p>}
        </div>
        <p className="text-sm text-muted-foreground">
          We&apos;ve filled these in for you. A few more quick questions about your home and you&apos;re done. You can change anything with the Back button.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button size="lg" className="h-12 px-5 text-base" onClick={onContinue}>
            Continue
          </Button>
          <Button variant="ghost" size="lg" className="h-12" onClick={() => fileRef.current?.click()}>
            Upload a different bill
          </Button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={status === "reading"}
          onClick={() => fileRef.current?.click()}
          className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-card p-5 text-center transition-colors hover:border-primary hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
        >
          <FileUp className="size-6 text-primary" aria-hidden />
          <span className="font-medium">Upload a bill</span>
          <span className="text-sm text-muted-foreground">PDF or photo</span>
        </button>
        <button
          type="button"
          disabled={status === "reading"}
          onClick={() => cameraRef.current?.click()}
          className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border bg-card p-5 text-center transition-colors hover:border-primary/50 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
        >
          <Camera className="size-6 text-primary" aria-hidden />
          <span className="font-medium">Take a photo</span>
          <span className="text-sm text-muted-foreground">Of the page with your rates</span>
        </button>
      </div>
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Upload a bill" onChange={(e) => upload(e.target.files?.[0])} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo of your bill" onChange={(e) => upload(e.target.files?.[0])} />

      <div aria-live="polite" className="min-h-6 text-sm">
        {status === "reading" && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Reading your bill… this takes about 15 seconds.
          </p>
        )}
        {status === "error" && <p className="text-destructive">{error}</p>}
      </div>

      <ul className="space-y-1.5 text-sm text-muted-foreground">
        <li className="flex gap-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Best: your latest bill or annual statement. It shows your yearly kWh, rates and when your deal ends.
        </li>
        <li className="flex gap-2">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          We only read your tariff details, and we don&apos;t keep the file. Your name and account number aren&apos;t stored.
        </li>
      </ul>

      <Button variant="outline" size="lg" className="h-12 w-full text-base sm:w-auto" onClick={onSkip} disabled={status === "reading"}>
        No bill to hand? Answer a few questions instead
      </Button>
    </div>
  );
}

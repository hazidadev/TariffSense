import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { NextResponse } from "next/server";
import { billExtractionSchema } from "@/lib/bill/schema";
import { billToPatch } from "@/lib/bill/to-draft";
import { billLimiter, clientKey } from "@/lib/rate-limit";

/** Reading a multi-page PDF can take a while. */
export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is ~4.5 MB
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

const SYSTEM = `You read UK household energy bills and annual statements and extract tariff details as JSON.

Rules:
- Only report values printed on the document. If something isn't shown, use null. Never estimate or guess.
- Annual usage: use the "estimated annual consumption" (or "your annual usage") figure in kWh. UK bills must print this. Do not use the kWh for the billing period alone. If gas is only shown in m3 or units, leave gas annualKwh null.
- Rates: report pence per kWh and pence per day. Convert pounds to pence (e.g. £0.2450 -> 24.5). If the bill lists rates excluding VAT and states the VAT rate, add that VAT; if rates already include VAT, keep them.
- Economy 7 / day-night tariffs: fill dayRateP and nightRateP and leave unitRateP null.
- Do not extract names, account numbers, meter serial numbers or the full address. The postcode only is fine.
- If the document is not a UK household gas or electricity bill, set isEnergyBill to false and everything else to null.`;

/**
 * POST /api/bill  (multipart/form-data, field "file": JPEG/PNG/WebP image or PDF)
 * Reads the bill with Claude and returns questionnaire answers to pre-fill.
 * The file is processed in memory and never stored.
 */
export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
  } catch {
    return NextResponse.json({ error: "invalid_upload" }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: "invalid_upload" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const isPdf = file.type === "application/pdf";
  const isImage = (IMAGE_TYPES as readonly string[]).includes(file.type);
  if (!isPdf && !isImage) return NextResponse.json({ error: "unsupported_type" }, { status: 415 });

  // Only uploads that reach the bill reader count towards the limit.
  const key = clientKey(request);
  const allowed = billLimiter.take(key);
  if (!allowed.ok) {
    return NextResponse.json({ error: allowed.reason === "per_user" ? "limit_user" : "limit_total" }, { status: 429 });
  }

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const documentBlock: Anthropic.Beta.BetaContentBlockParam = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
    : { type: "image", source: { type: "base64", media_type: file.type as ImageType, data } };

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "medium", format: betaZodOutputFormat(billExtractionSchema) },
      messages: [
        {
          role: "user",
          content: [documentBlock, { type: "text", text: "Extract the tariff details from this energy bill." }],
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return NextResponse.json({ error: "unreadable" }, { status: 422 });
    }
    const extraction = response.parsed_output;
    if (!extraction.isEnergyBill) return NextResponse.json({ error: "not_a_bill" }, { status: 422 });

    const { patch, found } = billToPatch(extraction);
    if (!found.length) return NextResponse.json({ error: "unreadable" }, { status: 422 });
    return NextResponse.json({ patch, found, notes: extraction.notes }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (!(error instanceof Anthropic.BadRequestError)) billLimiter.refund(key);
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "busy" }, { status: 503 });
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("[bill] bad request:", error.message);
      return NextResponse.json({ error: "unreadable" }, { status: 422 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`[bill] API error ${error.status}:`, error.message);
      return NextResponse.json({ error: "busy" }, { status: 503 });
    }
    console.error("[bill] unexpected error", error);
    return NextResponse.json({ error: "busy" }, { status: 503 });
  }
}

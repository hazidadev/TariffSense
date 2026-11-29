import { NextResponse } from "next/server";
import { priceCapByPayment } from "@/lib/data/price-cap";
import { getTariffData } from "@/lib/data/provider";
import { REGION_NAMES } from "@/lib/data/regions";
import { resolveRegion } from "@/lib/data/resolve-region";
import { answersSchema } from "@/lib/engine/answers";
import { ukToday } from "@/lib/engine/dates";
import { buildQuote } from "@/lib/engine/quote";

/**
 * POST /api/quote
 * Body: questionnaire answers (see answersSchema). Nothing is stored.
 * 200 -> Quote; 400 -> invalid answers; 422 -> postcode can't be placed (UI asks for a region).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = answersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_answers", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  const answers = parsed.data;

  let region: { id: NonNullable<typeof answers.regionId>; name: string };
  if (answers.regionId) {
    region = { id: answers.regionId, name: REGION_NAMES[answers.regionId] };
  } else {
    const r = await resolveRegion(answers.postcode);
    if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 422 });
    region = r.region;
  }

  const today = ukToday();
  const data = await getTariffData({ regionId: region.id, today });
  const quote = buildQuote({
    answers,
    region,
    today,
    capByPayment: priceCapByPayment(region.id),
    tariffs: data.tariffs,
    segExport: data.segExport,
    dataSources: data.sources,
  });

  return NextResponse.json(quote, { headers: { "cache-control": "no-store" } });
}

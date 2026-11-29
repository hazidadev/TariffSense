import { NextResponse, type NextRequest } from "next/server";
import { resolveRegion } from "@/lib/data/resolve-region";

/** GET /api/region?postcode=SW1A2AA -> { ok, region } so the questionnaire can confirm the area early. */
export async function GET(request: NextRequest) {
  const postcode = request.nextUrl.searchParams.get("postcode") ?? "";
  const result = await resolveRegion(postcode.slice(0, 10));
  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}

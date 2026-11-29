import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const alt = "Energy saving result";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ amount: string }> }) {
  const n = Number((await params).amount);
  const amount = Number.isInteger(n) && n > 0 && n < 100000 ? n : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg,#e9f7f1,#f7fbfa)", color: "#14272b", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 700 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: "#0f766e", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 34 }}>⚡</div>
          {siteConfig.name}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 44, color: "#47606a" }}>{amount ? "I could save" : "Find your cheapest"}</div>
          <div style={{ fontSize: 120, fontWeight: 800, color: "#16794a", lineHeight: 1 }}>
            {amount ? `£${amount.toLocaleString("en-GB")} a year` : "energy tariff"}
          </div>
          <div style={{ fontSize: 44, color: "#47606a" }}>{amount ? "on my energy bills" : "in 2 minutes"}</div>
        </div>
        <div style={{ fontSize: 32, color: "#0f766e" }}>Check your home in 2 minutes. Free, no sign-up.</div>
      </div>
    ),
    size,
  );
}

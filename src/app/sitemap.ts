import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/check", "/how-it-works", "/privacy", "/terms"].map((p) => ({
    url: `${siteConfig.url}${p}`,
    changeFrequency: p === "" || p === "/how-it-works" ? "weekly" : "monthly",
    priority: p === "" ? 1 : 0.6,
  }));
}

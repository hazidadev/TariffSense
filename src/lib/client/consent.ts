"use client";

/** Cookie/storage consent. Analytics must only load when this returns "all". */
export type Consent = "all" | "essential";
const KEY = "consent.v1";

export function getConsent(): Consent | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "all" || v === "essential" ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(v: Consent) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage blocked: banner will show again next visit */
  }
  window.dispatchEvent(new CustomEvent("consentchange", { detail: v }));
}

export function hasAnalyticsConsent(): boolean {
  return getConsent() === "all";
}

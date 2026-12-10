"use client";

import type { Answers } from "@/lib/engine/answers";

/** Answers live in sessionStorage only (cleared when the tab closes). Never sent anywhere but /api/quote. */
const DRAFT = "draft.v1";
const ANSWERS = "answers.v1";

function read<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or storage full: the flow still works in memory */
  }
}

export type Draft = Partial<Answers> & {
  step?: number;
  regionName?: string;
  /** What we read from an uploaded bill, shown back to the user. */
  billFound?: string[];
  billNotes?: string | null;
  billSkipped?: boolean;
};

export const loadDraft = () => read<Draft>(DRAFT) ?? {};
export const saveDraft = (d: Draft) => write(DRAFT, d);
export const loadAnswers = () => read<Answers>(ANSWERS);
export const saveAnswers = (a: Answers) => write(ANSWERS, a);
export function clearAll() {
  try {
    sessionStorage.removeItem(DRAFT);
    sessionStorage.removeItem(ANSWERS);
  } catch {
    /* ignore */
  }
}

import type { Metadata } from "next";
import { Questionnaire } from "@/components/check/questionnaire";

export const metadata: Metadata = {
  title: "Check your home",
  description: "Answer a few quick questions to find the cheapest energy tariff for your home.",
  alternates: { canonical: "/check" },
};

export default function CheckPage() {
  return <Questionnaire />;
}

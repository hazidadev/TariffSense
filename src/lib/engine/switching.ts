import type { Answers } from "./answers";
import { displayName, type RankedTariff } from "./compare";
import { daysBetween, formatUkMonth } from "./dates";

export interface SwitchStep {
  title: string;
  detail: string;
}

/** A step-by-step guide to switching, tailored to the user's situation. */
export function switchingGuide(
  a: Answers,
  recommended: RankedTariff | undefined,
  today: string,
  opts: { smartMeterUnlockPounds?: number } = {},
): SwitchStep[] {
  const steps: SwitchStep[] = [];

  if (a.currentTariffType === "fixed") {
    let detail =
      "Look for the end date and exit fee on your latest bill or in your online account. You can leave without an exit fee in the last 49 days of a fixed deal.";
    if (a.fixedEndMonth) {
      const end = `${a.fixedEndMonth}-28`;
      const days = daysBetween(today, end);
      if (days <= 49) {
        detail = `Your deal ends around ${formatUkMonth(a.fixedEndMonth)}, so you're in (or close to) the 49-day window where you can switch with no exit fee. Now is the time to act.`;
      } else {
        detail += ` Your deal ends around ${formatUkMonth(a.fixedEndMonth)}. If the saving below is bigger than your exit fees, it can still be worth switching now.`;
      }
    }
    steps.push({ title: "Check when your current deal ends", detail });
  }

  steps.push({
    title: "Have these ready (2 minutes)",
    detail:
      "Your postcode, your current supplier's name, and a recent bill or your yearly kWh if you have it. Your supplier's website or app shows your usage.",
  });

  if (recommended) {
    const t = recommended.tariff;
    const needsDD = t.paymentMethod === "direct_debit" && a.payment !== "direct_debit";
    steps.push({
      title: `Sign up for ${displayName(t)}`,
      detail: `Go to ${t.supplier}'s website or app and choose "${t.name}"${needsDD ? ", paying by monthly Direct Debit" : ""}. Check that the unit rates and standing charges they quote match the ones we show. Prices can change daily.${
        t.requires?.smartMeter ? " You'll need a smart meter, which they install for free." : ""
      }`,
    });
  } else {
    steps.push(
      (opts.smartMeterUnlockPounds ?? 0) > 0
        ? {
            title: "Get a smart meter first",
            detail: `With your current meter, none of the deals we checked beat what you pay. Ask your supplier for a free smart meter, which unlocks tariffs worth about £${Math.round(opts.smartMeterUnlockPounds!)} a year, then come back and switch.`,
          }
        : {
            title: "Stay put for now",
            detail:
              "None of the deals we could check beat what you pay today. Check again before the price cap next changes.",
          },
    );
  }

  const window = recommended?.ratesToday.offPeakWindow;
  if (a.ev && window && recommended?.tariff.requires?.electricVehicle) {
    steps.push({
      title: `Set your EV to charge between ${window}`,
      detail:
        "Your saving assumes your car charges in the cheap window. Set a schedule in your car's or charger's app as soon as the tariff starts.",
    });
  }

  steps.push({
    title: "Your new supplier does the rest",
    detail:
      "You don't need to contact your old supplier. Under Ofgem's rules a switch should take no more than 5 working days, your supply won't be cut off, and you have 14 days to change your mind.",
  });
  steps.push({
    title: "Give a meter reading on switch day",
    detail:
      "This makes sure your final bill from your old supplier is accurate. Smart meters send this automatically. Any credit left on your old account must be refunded, usually within 14 days.",
  });

  if (a.payment === "prepayment") {
    steps.push({
      title: "Prepayment? You can still switch",
      detail:
        "Most prepayment customers can switch even if they owe up to £500 per fuel, because the debt can move with you. With a smart prepay meter, ask your new supplier whether moving to Direct Debit (credit mode) is cheaper.",
    });
  }

  steps.push({
    title: "Set a reminder",
    detail: recommended?.tariff.type === "fixed" && recommended.tariff.termMonths
      ? `Put a reminder in your calendar for ${recommended.tariff.termMonths - 2} months' time. When a fixed deal ends you're moved to a standard variable tariff, which is usually more expensive.`
      : "Variable prices change with the price cap every 3 months, so check again before each change.",
  });

  return steps;
}

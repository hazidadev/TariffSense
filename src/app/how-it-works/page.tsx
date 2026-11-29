import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
import { priceCapMeta } from "@/lib/data/price-cap";
import { ASSUMPTIONS, TDCV, TIP_ASSUMPTIONS } from "@/lib/engine/constants";

export const metadata: Metadata = {
  title: "How we calculate your saving",
  description: "Exactly how we estimate your energy use, price every tariff, and work out your saving. Our data sources and every assumption.",
  alternates: { canonical: "/how-it-works" },
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const n = (x: number) => x.toLocaleString("en-GB");

export default function HowItWorks() {
  return (
    <Prose>
      <h1>How we calculate your saving</h1>
      <p>
        We want you to be able to check our working. Here is exactly what we do, where our numbers come from, and which parts are
        estimates.
      </p>

      <h2>1. Your energy use</h2>
      <p>We use the most accurate information you give us, in this order:</p>
      <ul>
        <li><strong>Your yearly kWh</strong>, from your annual statement or supplier app.</li>
        <li><strong>Your monthly bill.</strong> We work backwards using today&apos;s price cap rates for your region. Monthly Direct Debits are often set higher or lower than what you really use, so this is less exact.</li>
        <li>
          <strong>Ofgem&apos;s typical consumption values</strong>, adjusted for your home&apos;s size, type, number of people and when you&apos;re at home.
        </li>
      </ul>
      <table>
        <thead>
          <tr><th>Ofgem typical use (kWh a year)</th><th>Low</th><th>Medium</th><th>High</th></tr>
        </thead>
        <tbody>
          <tr><td>Electricity, single rate</td><td>{n(TDCV.electricitySingle.low)}</td><td>{n(TDCV.electricitySingle.medium)}</td><td>{n(TDCV.electricitySingle.high)}</td></tr>
          <tr><td>Electricity, multi-rate (e.g. Economy 7)</td><td>{n(TDCV.electricityMulti.low)}</td><td>{n(TDCV.electricityMulti.medium)}</td><td>{n(TDCV.electricityMulti.high)}</td></tr>
          <tr><td>Gas</td><td>{n(TDCV.gas.low)}</td><td>{n(TDCV.gas.medium)}</td><td>{n(TDCV.gas.high)}</td></tr>
        </tbody>
      </table>
      <p>
        Source: <a href={TDCV.sourceUrl}>Ofgem, Review of typical domestic consumption values (decision, 2026)</a>. Economy 7 homes are split{" "}
        {pct(TDCV.e7Split.peak)} day and {pct(TDCV.e7Split.offPeak)} night, as Ofgem does.
      </p>
      <p>
        If you have an electric car and didn&apos;t give us your usage, we add charging at {ASSUMPTIONS.evMilesPerKwh} miles per kWh. For heat pumps we
        convert typical heating demand using a boiler efficiency of {pct(ASSUMPTIONS.boilerEfficiency)} and a heat pump efficiency (SCOP) of {ASSUMPTIONS.heatPumpScop}.
      </p>

      <h2>2. Pricing every tariff</h2>
      <p>For each tariff we add up, for every day of the next 12 months:</p>
      <ul>
        <li>the daily standing charge for electricity (and gas), plus</li>
        <li>your daily kWh multiplied by the unit rate, plus</li>
        <li>VAT: 5% on gas, and on electricity 0% from 1 October 2026 to 30 June 2027 and 5% after that.</li>
      </ul>
      <p>
        For time-of-use tariffs like Economy 7 or EV tariffs, we split your electricity into the cheap and the standard rate. EV charging is assumed to
        happen in the cheap window. Other household use is put in the cheap window at {pct(ASSUMPTIONS.baseOffPeakSharePerHour)} per cheap hour, because
        overnight use is lower than daytime use. Storage heater homes use Ofgem&apos;s night split.
      </p>

      <h2>3. Price changes we already know about</h2>
      <p>
        Ofgem announces the price cap ahead of time. We currently have the rates for {priceCapMeta.periods.map((p) => p.label).join(" and ")}. Standard
        variable tariffs follow these. Other variable tariffs are assumed to move by the same percentage as the cap once their own new prices aren&apos;t
        published yet. After the last announced quarter, we assume prices stay the same, and we label the result as an estimate.
      </p>
      <p>Fixed tariffs keep the same rates for their whole term. If you tell us your fixed deal ends soon, we price the rest of the year at the price cap.</p>

      <h2>4. Your saving</h2>
      <p>
        Your saving is the 12-month cost of what you pay now minus the 12-month cost of the new tariff. &quot;What you pay now&quot; is your own rates if you gave
        them, otherwise the price cap for your region and payment method. We only recommend a switch that saves money. If you care most about a fixed price
        or green energy, we pick the cheapest tariff that matches. Exit fees aren&apos;t included, because you only pay them if you leave early.
      </p>

      <h2>5. Bonus savings</h2>
      <p>These use your own usage and rates. The percentages are our rough estimates:</p>
      <ul>
        <li>Turning the thermostat down 1°C: {pct(TIP_ASSUMPTIONS.thermostatDownOneDegreeHeatingSaving)} of heating energy.</li>
        <li>Lowering boiler flow temperature: {pct(TIP_ASSUMPTIONS.boilerFlowTempGasSaving)} of gas.</li>
        <li>Draught-proofing: {pct(TIP_ASSUMPTIONS.draughtProofingHeatingSaving)} of heating energy.</li>
        <li>Switching devices off standby: {pct(TIP_ASSUMPTIONS.standbyElectricitySaving)} of electricity.</li>
        <li>Moving appliances to the cheap window: {pct(TIP_ASSUMPTIONS.shiftableElectricityShare)} of electricity.</li>
        <li>Heating is assumed to be {pct(ASSUMPTIONS.spaceHeatingShareOfGas)} of gas use in a gas-heated home.</li>
      </ul>

      <h2>Where our prices come from</h2>
      <ul>
        <li><a href={priceCapMeta.source}>Ofgem: energy price cap rates by region</a>, for every region and payment method.</li>
        <li>Supplier prices from public supplier data (currently the <a href="https://developer.octopus.energy/rest/">Octopus Energy public API</a>), refreshed every hour.</li>
        <li>Tariffs our team adds by hand, each linked to the supplier&apos;s own published price.</li>
      </ul>
      <p>
        We never invent prices. If a source can&apos;t be loaded, we tell you and show what we do have. We don&apos;t yet cover every supplier in the market, so
        a cheaper deal may exist elsewhere.
      </p>
    </Prose>
  );
}

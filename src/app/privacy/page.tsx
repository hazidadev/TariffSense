import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  return (
    <Prose>
      <h1>Privacy policy</h1>
      <p>Last updated: November 2026. {siteConfig.name} is designed to collect as little about you as possible.</p>

      <h2>What we use, and why</h2>
      <ul>
        <li>
          <strong>Your questionnaire answers</strong> (postcode, home details, usage) are sent to our server only to calculate your results. They are not
          saved in a database or log. In your browser they&apos;re kept in session storage, which clears when you close the tab.
        </li>
        <li>
          <strong>The optional benefits question</strong> is used only to show help you may qualify for. It&apos;s never stored. You can always choose &quot;Prefer not
          to say&quot;.
        </li>
        <li>
          <strong>Your postcode</strong> is used to find your electricity region. If our own table can&apos;t place it, we look it up with the Octopus Energy
          public API, sending the postcode only.
        </li>
        <li>
          <strong>Bills you upload</strong> are sent securely to Anthropic, the AI provider we use to read them, only to pick out your tariff details
          (supplier, rates, yearly usage, deal end date and postcode). We tell it not to pick out your name, account number or full address. We don&apos;t
          store the file, and you can always answer the questions instead.
        </li>
        <li><strong>Share links</strong> contain only your rounded saving amount, never your answers.</li>
        <li>
          <strong>Accounts</strong> (coming soon) will store your saved profile and alert settings, so we can email you when a cheaper tariff appears. You
          will be able to delete your account and all its data at any time.
        </li>
      </ul>

      <h2>Cookies and storage</h2>
      <p>
        We use essential browser storage to remember your answers during your visit and your cookie choice. We don&apos;t use advertising cookies. Anonymous
        usage statistics are only enabled if you choose &quot;Allow stats&quot;.
      </p>

      <h2>Your rights (UK GDPR)</h2>
      <p>
        You can ask to access, correct or delete any data we hold about you, or object to how we use it, by emailing{" "}
        <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>. You can also complain to the{" "}
        <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner&apos;s Office</a>.
      </p>
      <p>We never sell your data.</p>
    </Prose>
  );
}

import { Button } from "@/components/ui/button";
import { writerFineRules } from "@/lib/writer-finance";

const obligations = [
  [
    "Writer responsibilities",
    [
      "Review the scope, price and deadline before confirming. Flag missing instructions or capacity problems early and request extensions before the deadline.",
      "Provide original work that follows the brief, accurately cites sources and uses material you have permission to use. Keep customer materials private and submit files through the order workspace.",
      "Communicate professionally with Support and complete agreed revisions. Keep your contact and payout details accurate.",
    ],
  ],
  [
    "WritersWave responsibilities",
    [
      "Make the brief, writer price and deadline visible before confirmation. Record material changes to the assignment and explain requirements for revisions.",
      "Review submitted work and record approved earnings, bonuses and any permitted fine with its reason. Give writers access to their financial statements and a way to dispute an entry.",
      "Review payout requests on the published schedule, protect payout details and record the outcome and reference when a payment is sent.",
    ],
  ],
  [
    "Disputes and account rules",
    [
      "Open an order or payout ticket if you dispute a fine, payment or interpretation of the brief. Include the order reference, the entry being disputed and supporting details.",
      "Support reviews the order history and supporting evidence. If a fine is reversed, the reversal appears as a credit alongside the original entry in your financial records.",
      "Use your own account and protect your login. Report suspected misuse promptly. These rules operate alongside the applicable writer agreement and legal requirements.",
    ],
  ],
] as const;

export function WriterLegal({ onSupport }: { onSupport: () => void }) {
  return (
    <section className="space-y-4">
      <h1 className="font-sans text-2xl font-bold">Legal</h1>
      <details
        open
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <summary className="cursor-pointer font-semibold">Fines policy</summary>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            Support may record a fine when the applicable writer agreement and
            law permit the deduction. Each fine is tied to an accepted order and
            includes a reason. These limits are maximums. The total fines on an
            order cannot exceed the writer’s order price.
          </p>
          <ul className="divide-y rounded-lg border px-3.5">
            {Object.values(writerFineRules).map((rule) => (
              <li
                key={rule.label}
                className="grid gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_4rem]"
              >
                <div>
                  <p className="font-semibold text-slate-900">{rule.label}</p>
                  <p>{rule.help}</p>
                </div>
                <p className="font-semibold tabular-nums text-indigo-900 sm:text-right">
                  Up to {rule.cap}
                </p>
              </li>
            ))}
          </ul>
          <p>
            Overdue orders and revisions show a 20-minute reminder. Support
            reviews delays and account circumstances before recording any fine.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onSupport}>
            Dispute a fine or ask a question
          </Button>
        </div>
      </details>
      {obligations.map(([title, points]) => (
        <details
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          key={title}
        >
          <summary className="cursor-pointer font-semibold">{title}</summary>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

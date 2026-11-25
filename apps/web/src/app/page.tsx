import { BrandsSection } from "@/components/layouts/brands-section/brands-section.component";
import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { DealsSection } from "@/components/layouts/deals-section/deals-section.component";
import { Header } from "@/components/layouts/header/header.component";

const FEATURES = [
  {
    title: "Scan, don't type",
    body: "Point your camera at a fiscal receipt. The QR code and on-device OCR do the rest — nothing ever leaves your phone.",
  },
  {
    title: "Your real spend",
    body: "See what you actually pay for groceries, by store and by category — not an estimate, your own receipts.",
  },
  {
    title: "Your personal inflation",
    body: "The same basket, priced now vs. 3, 6, or 12 months ago. One honest number, not a national average.",
  },
  {
    title: "Promotions that matter",
    body: "A nudge when something you actually buy goes on sale at a store you actually use — nothing else.",
  },
];

export default function LandingPage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainHero />
        <DealsSection />

        <section className="mx-auto flex max-w-3xl flex-col gap-6 px-6 pb-16 text-center">
          <p className="text-lg text-slate text-balance">
            Photograph your fiscal receipts. See your real spending, your
            personal inflation rate, and promotions on the products you
            actually buy — not a stateless price-comparison site guessing on
            your behalf.
          </p>
          <div className="flex items-center justify-center gap-4">
            <a
              href="mailto:contact@smetka.mk?subject=Notify%20me%20when%20Сметка%20launches"
              className="rounded-chip bg-ink px-6 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-hover"
            >
              Notify me at launch
            </a>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-24">
          <div className="grid gap-6 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="rounded-2xl border border-ink-2/10 p-6"
              >
                <h2 className="text-base font-semibold">{feature.title}</h2>
                <p className="mt-2 text-sm text-slate">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        <BrandsSection />

        <footer className="mx-auto max-w-5xl px-6 pb-12 text-center text-xs text-slate">
          Receipt images never leave your device. No purchases sold, ever.
        </footer>
      </main>
    </>
  );
}

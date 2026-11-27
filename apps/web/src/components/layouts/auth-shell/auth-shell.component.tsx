import { BgGlassmorphism } from '../bg-glassmorphism/bg-glassmorphism.component';
import type { IAuthShellProps } from './auth-shell.types';

export const AuthShell = ({ eyebrow, title, subtitle, children, footer }: IAuthShellProps) => {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="relative flex flex-col justify-between gap-10 overflow-hidden bg-ink px-8 py-8 text-paper lg:w-[42%] lg:px-14 lg:py-14">
        <BgGlassmorphism />

        <div className="relative">
          <span className="font-brand text-xl">Сметка</span>
        </div>

        <div className="relative hidden flex-col gap-4 lg:flex">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/50">
            {/* next phase (receipt scanning): Know what you actually spend */}
            Know what your groceries actually cost
          </p>
          {/* next phase (receipt scanning): put this pitch back
          <p className="max-w-sm text-2xl leading-snug">
            Photograph a receipt. See your real spending, your personal
            inflation rate, and promotions on what you actually buy.
          </p> */}
          <p className="max-w-sm text-2xl leading-snug">
            Every chain&apos;s prices and promotions, side by side.
          </p>
        </div>

        <p className="relative hidden font-mono text-[11px] tracking-[0.14em] text-paper/40 lg:block">
          North Macedonia
        </p>
      </aside>

      <main className="relative flex flex-1 items-center justify-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-teal">{eyebrow}</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight text-ink-2">{title}</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate">{subtitle}</p>

          <div className="mt-8">{children}</div>

          {footer ? <div className="mt-8 text-sm text-slate">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
};

import Link from 'next/link';

import type { IAdminShellProps } from './admin-shell.types';

// thin header/nav for the admin section — not AuthShell (that's login-page
// marketing chrome) and not Header (that's the public-site nav); a
// separate, much simpler shell for a data-review UI.
export const AdminShell = ({ title, children, wide }: IAdminShellProps) => {
  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center justify-between border-b border-ink-2/10 px-6 py-5 sm:px-10">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-sm font-medium text-slate hover:text-foreground">
            ← Сметка
          </Link>
          <span className="text-sm font-semibold text-foreground">{title}</span>
        </div>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/admin/to-review" className="text-slate hover:text-foreground">
            To review
          </Link>
          <Link href="/admin/review" className="text-slate hover:text-foreground">
            Quality review
          </Link>
          <Link href="/admin/catalog" className="text-slate hover:text-foreground">
            Catalog
          </Link>
          <Link href="/admin/brands" className="text-slate hover:text-foreground">
            Brands
          </Link>
          <Link href="/admin/manufacturers" className="text-slate hover:text-foreground">
            Manufacturers
          </Link>
          <Link href="/admin/chains" className="text-slate hover:text-foreground">
            Chains
          </Link>
          <Link href="/admin/runs" className="text-slate hover:text-foreground">
            Runs
          </Link>
        </nav>
      </header>
      <main className={`mx-auto px-6 py-8 sm:px-10 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}>{children}</main>
    </div>
  );
};

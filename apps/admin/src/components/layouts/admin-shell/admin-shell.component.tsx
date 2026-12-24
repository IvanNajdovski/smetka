'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useSuspiciousVisitorsQuery } from '@/api/queries/traffic/traffic.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { SITE_URL } from '@/utils/constants/site.constants';

import { ADMIN_NAV_GROUPS, SUSPICIOUS_HREF, TRAFFIC_HREF } from './admin-shell.constants';
import type { IAdminShellProps } from './admin-shell.types';

// the admin section's frame — not AuthShell (login-page marketing chrome)
// and not Header (the public-site nav). A sidebar on wide screens; on
// narrow ones it becomes a top bar with the same links in a scrolling row.
export const AdminShell = ({ title, children, wide }: IAdminShellProps) => {
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const { data: suspicious = 0 } = useSuspiciousVisitorsQuery();
  // the Traffic item opens the suspicious visitors while there are any
  const linkOf = (href: string) => (href === TRAFFIC_HREF && suspicious ? SUSPICIOUS_HREF : href);
  const countOf = (href: string) =>
    href === TRAFFIC_HREF && suspicious ? (
      <span className="ml-1.5 rounded-chip bg-danger-soft px-1.5 text-xs font-medium tabular-nums text-danger" title="Suspicious visitors in the last 7 days">
        {suspicious}
      </span>
    ) : null;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-6 border-r border-line bg-surface px-3 py-5 lg:flex">
        <Link href="/" className="flex items-baseline gap-2 px-3">
          <span className="font-brand text-lg text-foreground">Сметка</span>
          <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal">Admin</span>
        </Link>
        <nav className="flex flex-col gap-5" aria-label="Admin sections">
          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate">{group.label}</div>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={linkOf(item.href)}
                      aria-current={isActive(item.href) ? 'page' : undefined}
                      className={`block rounded-lg px-3 py-1.5 text-sm transition-colors ${
                        isActive(item.href)
                          ? 'bg-teal-soft font-medium text-teal'
                          : 'text-ink-2 hover:bg-ink-2/5 hover:text-foreground'
                      }`}
                    >
                      {item.label}
                      {countOf(item.href)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 px-3 text-xs">
          <a href={SITE_URL} className="text-slate hover:text-foreground">
            ← Public site
          </a>
          <button type="button" onClick={signOut} className="text-left text-slate hover:text-foreground">
            Log out{user ? ` (${user.email})` : ''}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 border-b border-line bg-background px-4 pt-3 lg:hidden">
          <div className="flex items-center justify-between">
            <Link href="/" className="font-brand text-base text-foreground">
              Сметка
            </Link>
            <span className="text-sm text-slate">{title}</span>
          </div>
          <nav className="-mx-4 mt-2 flex gap-1 overflow-x-auto px-4 pb-2" aria-label="Admin sections">
            {ADMIN_NAV_GROUPS.flatMap((group) => group.items).map((item) => (
              <Link
                key={item.href}
                href={linkOf(item.href)}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`shrink-0 rounded-chip px-3 py-1 text-sm ${
                  isActive(item.href) ? 'bg-teal-soft font-medium text-teal' : 'text-slate hover:text-foreground'
                }`}
              >
                {item.label}
                {countOf(item.href)}
              </Link>
            ))}
          </nav>
        </header>
        <main className={`px-4 py-6 lg:px-8 lg:py-8 ${wide ? 'max-w-[112rem]' : 'max-w-3xl'}`}>{children}</main>
      </div>
    </div>
  );
};

import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ChevronRight,
  ClipboardList,
  Circle,
  LayoutDashboard,
  LogOut,
  Truck,
  Users,
  AlertTriangle,
  ListOrdered,
  Waypoints,
  Menu,
  X,
  Radio,
  FileBadge2,
  FileText,
  BarChart3,
  Activity,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/useAuth';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LiveClock } from '@/components/LiveClock';
import { cn } from '@/utils/cn';
import { enumLabel } from '@/utils/enum-labels';
import type { Role } from '@/types';

const nav: { to: string; labelKey: string; icon: typeof Users; roles?: Role[] }[] = [
  { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR'] },
  { to: '/company-workspace', labelKey: 'nav.companyWorkspace', icon: Building2, roles: ['TRANSPORT_COMPANY'] },
  { to: '/driver-workspace', labelKey: 'nav.driverWorkspace', icon: Users, roles: ['DRIVER'] },
  { to: '/individual-workspace', labelKey: 'nav.individualWorkspace', icon: Truck, roles: ['INDIVIDUAL_CARRIER'] },
  {
    to: '/users',
    labelKey: 'nav.users',
    icon: Users,
    roles: ['ADMIN'],
  },
  {
    to: '/companies',
    labelKey: 'nav.companies',
    icon: Building2,
    roles: ['ADMIN', 'SUPERVISOR'],
  },
  {
    to: '/vehicles',
    labelKey: 'nav.vehicles',
    icon: Truck,
    roles: [
      'ADMIN',
      'SUPERVISOR',
      'TRANSPORT_COMPANY',
      'INDIVIDUAL_CARRIER',
    ],
  },
  {
    to: '/transport-requests',
    labelKey: 'nav.requests',
    icon: ClipboardList,
    roles: [
      'ADMIN',
      'SUPERVISOR',
      'CONTROLLER',
      'TRANSPORT_COMPANY',
      'INDIVIDUAL_CARRIER',
      'LOGISTICS_OPERATOR',
    ],
  },
  {
    to: '/objections',
    labelKey: 'nav.objections',
    icon: AlertTriangle,
    roles: [
      'ADMIN',
      'CONTROLLER',
      'SUPERVISOR',
      'TRANSPORT_COMPANY',
      'DRIVER',
      'INDIVIDUAL_CARRIER',
      'LOGISTICS_OPERATOR',
    ],
  },
  { to: '/allocation', labelKey: 'nav.allocation', icon: Waypoints, roles: ['ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR'] },
  { to: '/queue', labelKey: 'nav.queue', icon: ListOrdered, roles: ['ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR', 'INDIVIDUAL_CARRIER'] },
  { to: '/permits', labelKey: 'nav.permits', icon: FileBadge2, roles: ['ADMIN', 'CONTROLLER', 'SUPERVISOR'] },
  { to: '/documents', labelKey: 'nav.documents', icon: FileText, roles: ['ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR'] },
  {
    to: '/queue/operations',
    labelKey: 'nav.queueOperations',
    icon: Radio,
    roles: [
      'ADMIN',
      'SUPERVISOR',
      'LOGISTICS_OPERATOR',
      'TRANSPORT_COMPANY',
      'INDIVIDUAL_CARRIER',
    ],
  },
  {
    to: '/reports',
    labelKey: 'nav.reports',
    icon: BarChart3,
    roles: [
      'ADMIN',
      'SUPERVISOR',
      'CONTROLLER',
      'LOGISTICS_OPERATOR',
      'TRANSPORT_COMPANY',
      'DRIVER',
      'INDIVIDUAL_CARRIER',
    ],
  },
  {
    to: '/operations-timeline',
    labelKey: 'nav.operationsTimeline',
    icon: Activity,
    roles: [
      'ADMIN',
      'SUPERVISOR',
      'CONTROLLER',
      'LOGISTICS_OPERATOR',
      'TRANSPORT_COMPANY',
      'INDIVIDUAL_CARRIER',
    ],
  },
];

function SidebarNavLink({
  to,
  end,
  icon: Icon,
  label,
  onNavigate,
}: {
  to: string;
  end?: boolean;
  icon: typeof Users;
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[13px] font-semibold transition duration-200',
          isActive
            ? 'bg-(--accent) text-white shadow-lg shadow-orange-500/15'
            : 'text-(--text-muted) hover:translate-x-0.5 hover:bg-(--surface-muted) hover:text-(--text) rtl:hover:-translate-x-0.5',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={17} strokeWidth={2.1} aria-hidden="true" />
          <span className="flex-1">{label}</span>
          {isActive ? <ChevronRight className="rtl:rotate-180" size={14} /> : null}
          {isActive ? <span className="sr-only">(current)</span> : null}
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();

  return (
    <>
      <div className="px-5 pb-5 pt-6">
        <div className="flex items-center gap-3">
          <div className="relative grid h-11 w-11 place-items-center rounded-2xl bg-(--accent) text-white shadow-lg shadow-orange-500/20">
            <Truck size={22} strokeWidth={2.3} aria-hidden="true" />
            <span className="absolute -end-1 -top-1 h-3 w-3 rounded-full border-2 border-(--surface) bg-(--success)" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-[-0.04em] text-(--text)">
              {t('app.shortName')}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-(--text-subtle)">
              {t('app.operations')}
            </div>
          </div>
        </div>
      </div>
      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-2"
        aria-label={t('common.mainNavigation')}
      >
        {nav
          .filter((item) => !item.roles || hasRole(...item.roles))
          .map((item) => (
            <SidebarNavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              icon={item.icon}
              label={t(item.labelKey)}
              onNavigate={onNavigate}
            />
          ))}
      </nav>
      <div className="m-3 rounded-2xl border border-(--border) bg-(--surface-muted) p-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-(--accent-soft) text-sm font-extrabold text-(--accent)">
            {user?.fullName?.trim().charAt(0).toUpperCase() || 'T'}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{user?.fullName}</div>
            <div className="mt-0.5 truncate text-[11px] text-(--text-muted)">
              {enumLabel(t, 'roles', user?.role)}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate?.();
            navigate('/login');
          }}
          className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-transparent px-2 text-xs font-bold text-(--text-muted) transition hover:border-(--border) hover:bg-(--surface) hover:text-(--danger)"
        >
          <LogOut size={16} aria-hidden="true" />
          {t('common.logout')}
        </button>
      </div>
    </>
  );
}

export function AppLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.classList.toggle('nav-locked', mobileOpen);
    return () => document.body.classList.remove('nav-locked');
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <div className="flex min-h-screen bg-(--bg) text-(--text)">
      {/* Desktop sidebar */}
      <aside
        className="sticky top-0 z-30 hidden h-screen w-[var(--sidebar-w)] shrink-0 flex-col border-e border-(--border) bg-(--surface) lg:flex"
        aria-label={t('common.sidebar')}
      >
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-(--overlay)"
            aria-label={t('common.closeMenu')}
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="absolute inset-y-0 inset-s-0 flex w-[min(18rem,88vw)] flex-col border-e border-(--border) bg-(--surface) shadow-(--shadow-card-hover)"
            aria-label={t('common.sidebar')}
          >
            <div className="flex items-center justify-between border-b border-(--border-soft) px-4 py-3">
              <span className="text-sm font-bold">{t('app.shortName')}</span>
              <button
                type="button"
                className="grid h-10 w-10 place-items-center rounded-xl border border-(--border)"
                aria-label={t('common.closeMenu')}
                onClick={() => setMobileOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[var(--header-h)] items-center gap-3 border-b border-(--border-soft) bg-(--surface)/88 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            type="button"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-(--border) bg-(--surface) lg:hidden"
            aria-label={t('common.openMenu')}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={18} />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 truncate text-sm font-bold text-(--text)">
              <Circle size={7} className="fill-(--success) text-(--success)" />
              {t('app.tagline')}
            </div>
            <div className="mt-0.5 hidden truncate text-[11px] text-(--text-muted) sm:block">
              {t('app.name')}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LiveClock className="hidden md:flex" />
            <LiveClock className="flex md:hidden" compact />
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>
        <main
          className="relative flex-1 overflow-auto p-4 sm:p-6 lg:p-8"
          id="main-content"
          tabIndex={-1}
        >
          <div className="mx-auto w-full max-w-[1600px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

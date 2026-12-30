import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Compass,
  Home,
  Library,
  Menu,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  matchPrefix?: string[];
}

const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/play', label: 'Play', icon: Music2, matchPrefix: ['/play'] },
  { to: '/create', label: 'Create', icon: Sparkles, matchPrefix: ['/create'] },
  { to: '/riyaz', label: 'Riyaz', icon: Compass, matchPrefix: ['/riyaz'] },
  { to: '/library', label: 'Library', icon: Library, matchPrefix: ['/library'] },
];

const SECONDARY_NAV: NavItem[] = [
  { to: '/progress', label: 'Progress', icon: Activity, matchPrefix: ['/progress'] },
  { to: '/guide', label: 'Guide', icon: BookOpen, matchPrefix: ['/guide'] },
  { to: '/settings', label: 'Settings', icon: Settings, matchPrefix: ['/settings'] },
];

function isRouteActive(pathname: string, item: NavItem): boolean {
  if (item.to === '/') return pathname === '/';
  if (item.matchPrefix) {
    return item.matchPrefix.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
  return pathname === item.to;
}

interface AppShellProps {
  children: ReactNode;
  /** Full-bleed workspaces (performance stages, active Riyaz session) hide extra padding. */
  fullBleed?: boolean;
  /** Start desktop sidebar collapsed for maximum playable canvas. */
  defaultCollapsed?: boolean;
}

export function AppShell({
  children,
  fullBleed = false,
  defaultCollapsed = false,
}: AppShellProps) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#0D0E12] text-[#F3F0E9]">
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden shrink-0 flex-col border-r border-[rgba(243,240,233,0.08)] bg-[#111318] transition-[width] duration-200 md:flex ${
          collapsed ? 'w-[60px]' : 'w-[208px]'
        }`}
      >
        {/* Brand */}
        <div className="flex h-14 items-center justify-between px-3.5">
          <NavLink
            to="/"
            className="flex min-w-0 items-center gap-2.5 focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#DDB77A]/35 bg-[#DDB77A]/12"
            >
              <span className="h-3.5 w-[2px] rounded-full bg-[#DDB77A]" />
            </span>
            {!collapsed && (
              <span className="truncate font-display text-xl leading-none tracking-[0.02em] text-[#F3F0E9]">
                AirStrings
              </span>
            )}
          </NavLink>
        </div>

        {/* Main navigation links */}
        <nav className="flex flex-1 flex-col gap-1 px-2 py-2">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(location.pathname, item);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                data-testid={`nav-${item.label.toLowerCase()}`}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-medium transition ${
                  active
                    ? 'bg-[#DDB77A]/14 text-[#DDB77A]'
                    : 'text-[#9599A5] hover:bg-[#17191F] hover:text-[#F3F0E9]'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}

          <div className="my-2 border-t border-[rgba(243,240,233,0.06)]" />

          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(location.pathname, item);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                data-testid={`nav-${item.label.toLowerCase()}`}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-medium transition ${
                  active
                    ? 'bg-[#DDB77A]/14 text-[#DDB77A]'
                    : 'text-[#9599A5] hover:bg-[#17191F] hover:text-[#F3F0E9]'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <div className="border-t border-[rgba(243,240,233,0.06)] p-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[#9599A5] hover:bg-[#17191F] hover:text-[#F3F0E9]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span className="truncate">Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main workspace viewport */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <main
          className={
            fullBleed
              ? 'relative min-h-0 flex-1 overflow-hidden pb-[56px] md:pb-0'
              : 'studio-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-20 sm:px-7 sm:pt-7 md:pb-10'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-[56px] items-center justify-around border-t border-[rgba(243,240,233,0.1)] bg-[#111318]/96 px-1 backdrop-blur-lg md:hidden"
      >
        {[PRIMARY_NAV[0]!, PRIMARY_NAV[1]!, PRIMARY_NAV[3]!, PRIMARY_NAV[4]!].map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(location.pathname, item);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className={`flex min-w-[54px] flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
                active ? 'text-[#DDB77A]' : 'text-[#9599A5]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-label="More destinations"
          className={`flex min-w-[54px] flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
            moreOpen ||
            location.pathname.startsWith('/create') ||
            location.pathname.startsWith('/progress') ||
            location.pathname.startsWith('/guide') ||
            location.pathname.startsWith('/settings')
              ? 'text-[#DDB77A]'
              : 'text-[#9599A5]'
          }`}
        >
          {moreOpen ? <X className="h-[18px] w-[18px]" /> : <Menu className="h-[18px] w-[18px]" />}
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="fixed inset-x-3 bottom-[64px] rounded-2xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {[PRIMARY_NAV[2]!, ...SECONDARY_NAV].map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(location.pathname, item);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                    active ? 'bg-[#DDB77A]/14 text-[#DDB77A]' : 'text-[#F3F0E9]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

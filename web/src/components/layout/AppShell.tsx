'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Bell,
  Bot,
  Briefcase,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Contrast,
  Cpu,
  FileBarChart,
  HeartHandshake,
  Home,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { formatINR } from '@/lib/format';
import { GlobalModals } from '@/components/modals/GlobalModals';
import { LIVE } from '@/services/api/client';
import { MotionConfig } from 'framer-motion';

const CONTRAST_KEY = 'finnexus-contrast';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeColor?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const currentTab = searchParams.get('tab');
  const {
    user,
    theme,
    toggleTheme,
    highContrast,
    setHighContrast,
    sandboxStreaming,
    activeContext,
    activeAccountId,
    setActiveAccountId,
    accounts,
    transactions,
    approvals,
    anomalies,
    notifications,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileNavOpen,
    setMobileNavOpen,
    markNotificationRead,
    markAllNotificationsRead,
    addTransaction,
  } = useFinNexusStore(
    useShallow((s) => ({ user: s.user, theme: s.theme, toggleTheme: s.toggleTheme, highContrast: s.highContrast, setHighContrast: s.setHighContrast, sandboxStreaming: s.sandboxStreaming, activeContext: s.activeContext, activeAccountId: s.activeAccountId, setActiveAccountId: s.setActiveAccountId, accounts: s.accounts, transactions: s.transactions, approvals: s.approvals, anomalies: s.anomalies, notifications: s.notifications, sidebarCollapsed: s.sidebarCollapsed, setSidebarCollapsed: s.setSidebarCollapsed, mobileNavOpen: s.mobileNavOpen, setMobileNavOpen: s.setMobileNavOpen, markNotificationRead: s.markNotificationRead, markAllNotificationsRead: s.markAllNotificationsRead, addTransaction: s.addTransaction }))
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Accessible mode is remembered per browser, so it survives reloads and sign-outs.
  useEffect(() => {
    if (localStorage.getItem(CONTRAST_KEY) === 'more') setHighContrast(true);
  }, [setHighContrast]);

  useEffect(() => {
    if (highContrast) document.documentElement.setAttribute('data-contrast', 'more');
    else document.documentElement.removeAttribute('data-contrast');
  }, [highContrast]);

  const toggleHighContrast = () => {
    const on = !highContrast;
    setHighContrast(on);
    if (on) localStorage.setItem(CONTRAST_KEY, 'more');
    else localStorage.removeItem(CONTRAST_KEY);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMobileNavOpen(false);
      setAccountMenuOpen(false);
      setNotifMenuOpen(false);
      setProfileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMobileNavOpen]);

  // Reflow charts cleanly when sidebar opens or closes
  useEffect(() => {
    const t = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 220);
    return () => clearTimeout(t);
  }, [sidebarCollapsed]);

  // Mock mode only: with the live backend the server generates the stream
  useEffect(() => {
    if (LIVE || !sandboxStreaming) return;
    const merchants = [
      { m: 'Swiggy Food Delivery', c: 'Dining & Food', amt: 48_000, acc: 'acc_personal_01', t: 'debit' as const },
      { m: 'Kaveri Supermart Hub', c: 'Customer Collection', amt: 420_000, acc: 'acc_business_01', t: 'credit' as const },
      { m: 'Blinkit Express', c: 'Groceries', amt: 62_000, acc: 'acc_parent_01', t: 'debit' as const },
      { m: 'Namma Metro SmartCard', c: 'Utilities', amt: 25_000, acc: 'acc_personal_01', t: 'debit' as const },
    ];
    let idx = 0;
    const timer = setInterval(() => {
      const sample = merchants[idx % merchants.length];
      idx++;
      addTransaction({
        merchant: sample.m,
        description: 'Live Transaction Stream',
        category: sample.c,
        type: sample.t,
        paymentMethod: 'UPI',
        accountId: sample.acc,
        amountPaise: sample.amt,
        isSimulated: true,
      });
    }, 6500);
    return () => clearInterval(timer);
  }, [sandboxStreaming, addTransaction]);

  const isAuthRoute =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/onboarding' ||
    pathname === '/workspace';

  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
  const pendingAnomalies = anomalies.filter((a) => a.status === 'pending').length;
  const unreadNotifs = notifications.filter((n) => !n.isRead).length;

  const navGroups: NavGroup[] = useMemo(() => {
    const commandItem: NavItem = {
      label:
        activeContext === 'personal'
          ? 'Personal Command'
          : activeContext === 'family'
          ? 'Family Command'
          : activeContext === 'business'
          ? 'Business Command'
          : 'Command Center',
      href: '/',
      icon: Home,
    };

    const systemGroup: NavGroup = {
      title: 'SYSTEM',
      items: [
        {
          label: 'Reports & Exports',
          href: '/reports',
          icon: FileBarChart,
        },
      ],
    };

    if (activeContext === 'personal') {
      return [
        {
          title: 'WORKSPACE',
          items: [
            commandItem,
            { label: 'Personal Finance', href: '/personal', icon: Wallet },
            { label: 'Wealth & Investments', href: '/wealth', icon: TrendingUp },
            { label: 'Retirement & Life', href: '/life-planning', icon: Compass },
          ],
        },
        {
          title: 'INTELLIGENCE',
          items: [
            { label: 'AI Companion', href: '/ai-assistant', icon: HeartHandshake },
            {
              label: 'Anomaly Detection',
              href: '/anomalies',
              icon: ShieldAlert,
              badge: pendingAnomalies,
              badgeColor: 'bg-[#FF5B70] text-white',
            },
          ],
        },
        systemGroup,
      ];
    }

    if (activeContext === 'family') {
      return [
        {
          title: 'WORKSPACE',
          items: [
            commandItem,
            {
              label: 'Parent Portal',
              href: '/family/parent',
              icon: ShieldCheck,
              badge: pendingApprovals,
              badgeColor: 'bg-[#FFB547] text-[#080B12]',
            },
            { label: 'Child & Teen Hub', href: '/family/child', icon: Sparkles },
            { label: 'Retirement & Life', href: '/life-planning', icon: Compass },
          ],
        },
        {
          title: 'INTELLIGENCE',
          items: [
            { label: 'AI Companion', href: '/ai-assistant', icon: HeartHandshake },
          ],
        },
        systemGroup,
      ];
    }

    if (activeContext === 'business') {
      return [
        {
          title: 'WORKSPACE',
          items: [
            commandItem,
            { label: 'Business Operations', href: '/business', icon: Briefcase },
            { label: 'Forecasting & Scenarios', href: '/forecasting', icon: Cpu },
          ],
        },
        {
          title: 'INTELLIGENCE',
          items: [
            { label: 'AI Agent Observatory', href: '/agents', icon: Bot },
            {
              label: 'Anomaly Detection',
              href: '/anomalies',
              icon: ShieldAlert,
              badge: pendingAnomalies,
              badgeColor: 'bg-[#FF5B70] text-white',
            },
          ],
        },
        systemGroup,
      ];
    }

    return [
      {
        title: 'WORKSPACES',
        items: [
          commandItem,
          { label: 'Personal Finance', href: '/personal', icon: Wallet },
          {
            label: 'Parent Portal',
            href: '/family/parent',
            icon: ShieldCheck,
            badge: pendingApprovals,
            badgeColor: 'bg-[#FFB547] text-[#080B12]',
          },
          { label: 'Child & Teen Hub', href: '/family/child', icon: Sparkles },
          { label: 'Business Operations', href: '/business', icon: Briefcase },
          { label: 'Wealth & Investments', href: '/wealth', icon: TrendingUp },
          { label: 'Retirement & Life', href: '/life-planning', icon: Compass },
        ],
      },
      {
        title: 'INTELLIGENCE',
        items: [
          { label: 'AI Companion', href: '/ai-assistant', icon: HeartHandshake },
          { label: 'AI Agent Observatory', href: '/agents', icon: Bot },
          {
            label: 'Anomaly Detection',
            href: '/anomalies',
            icon: ShieldAlert,
            badge: pendingAnomalies,
            badgeColor: 'bg-[#FF5B70] text-white',
          },
          { label: 'Forecasting & Scenarios', href: '/forecasting', icon: Cpu },
        ],
      },
      systemGroup,
    ];
  }, [activeContext, pendingApprovals, pendingAnomalies]);

  const contextAccounts = useMemo(() => {
    if (activeContext === 'personal') {
      return accounts.filter((a) => a.type === 'personal' || a.type === 'savings');
    }
    if (activeContext === 'family') {
      return accounts.filter((a) => a.type === 'family_parent' || a.type === 'family_teen');
    }
    if (activeContext === 'business') {
      return accounts.filter((a) => a.type === 'business');
    }
    return accounts;
  }, [accounts, activeContext]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { txns: [], routes: [] };
    const allowedAccountIds = new Set(contextAccounts.map((a) => a.id));
    const txns = transactions
      .filter(
        (t) =>
          allowedAccountIds.has(t.accountId) &&
          (t.merchant.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q))
      )
      .slice(0, 5);
    const routes = navGroups
      .flatMap((g) => g.items)
      .filter((i) => i.label.toLowerCase().includes(q))
      .slice(0, 5);
    return { txns, routes };
  }, [searchQuery, transactions, contextAccounts, navGroups]);

  const activeAccount = accounts.find((a) => a.id === activeAccountId);

  if (isAuthRoute) {
    return (
      <>
        <main id="main-content" className="contents">
          {children}
        </main>
        <GlobalModals />
      </>
    );
  }

  const toggleGroup = (title: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div
        className={`h-14 flex items-center border-b border-[var(--border-subtle)] shrink-0 ${
          sidebarCollapsed && !isMobile ? 'px-2 justify-between gap-1' : 'px-4 justify-between'
        }`}
      >
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div
            className={`rounded-xl bg-gradient-to-br from-[#38D9FF] via-[#5378FF] to-[#9B7CFF] flex items-center justify-center shadow-md shrink-0 ${
              sidebarCollapsed && !isMobile ? 'h-7 w-7' : 'h-8 w-8'
            }`}
          >
            <span className="text-[11px] font-black text-[#080B12] tracking-tighter">FN</span>
          </div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-[var(--text-primary)] truncate">
                FinNexus <span className="text-[#38D9FF]">OS</span>
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate capitalize">
                {activeContext === 'all' ? 'Unified Financial Intel' : `${activeContext} Workspace`}
              </div>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)] shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse to icon rail'}
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Main" className={`flex-1 overflow-y-auto py-3 space-y-3 ${sidebarCollapsed && !isMobile ? 'px-2' : 'px-2.5 space-y-4'}`}>
        {navGroups.map((group) => {
          const isGroupCollapsed = collapsedGroups[group.title] && !(sidebarCollapsed && !isMobile);
          return (
            <div key={group.title}>
              {(!sidebarCollapsed || isMobile) ? (
                <button
                  aria-expanded={!isGroupCollapsed}
                  onClick={() => toggleGroup(group.title)}
                  className="w-full flex items-center justify-between px-2.5 mb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${isGroupCollapsed ? '-rotate-90' : ''}`}
                  />
                </button>
              ) : (
                <div className="border-t border-[var(--border-subtle)]/60 mx-1 mb-2 first:hidden" />
              )}
              {!isGroupCollapsed && (
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const [baseHref, queryPart] = item.href.split('?');
                    const itemTab = queryPart ? new URLSearchParams(queryPart).get('tab') : null;
                    const active =
                      baseHref === '/'
                        ? pathname === '/' || pathname === '/dashboard'
                        : pathname === baseHref &&
                          (itemTab ? currentTab === itemTab : !currentTab || currentTab === 'overview' || currentTab === 'retirement' || currentTab === 'notifications');
                    const Icon = item.icon;
                    const isIconRail = sidebarCollapsed && !isMobile;
                    return (
                      <Link
                        key={item.href + item.label}
                        href={item.href}
                        onClick={() => isMobile && setMobileNavOpen(false)}
                        aria-label={isIconRail ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        title={isIconRail ? item.label : undefined}
                        className={`relative flex items-center rounded-lg text-xs font-medium transition-colors ${
                          isIconRail
                            ? 'justify-center py-2 px-0'
                            : 'justify-between gap-2.5 px-2.5 py-1.5'
                        } ${
                          active
                            ? 'bg-[#38D9FF]/12 text-[#38D9FF] border border-[#38D9FF]/25'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] border border-transparent'
                        }`}
                      >
                        <div className={`flex items-center min-w-0 ${isIconRail ? 'justify-center' : 'gap-2.5'}`}>
                          <Icon className="h-4 w-4 shrink-0" />
                          {!isIconRail && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </div>
                        {!isIconRail &&
                          typeof item.badge === 'number' &&
                          item.badge > 0 && (
                            <span
                              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                                item.badgeColor || 'bg-[#38D9FF] text-[#080B12]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        {isIconRail && typeof item.badge === 'number' && item.badge > 0 && (
                          <span className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-[#FFB547]" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom Workspace Status */}
      {(!sidebarCollapsed || isMobile) && (
        <div className="p-3 border-t border-[var(--border-subtle)] text-[11px] space-y-1.5">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span>Active Workspace</span>
            <span className="font-mono text-[#38D9FF] capitalize">{activeContext === 'all' ? 'Unified' : activeContext}</span>
          </div>
          <Link
            href="/login"
            className="block w-full text-center py-1.5 rounded-lg surface-elevated text-[var(--text-secondary)] hover:text-[#38D9FF] transition-colors"
          >
            Switch Account
          </Link>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen w-full flex bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-x-clip">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Desktop Left Sidebar — Fixed Full Height (Expands/Collapses to Icon Rail) */}
      <aside
        className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-40 h-dvh bg-[var(--bg-secondary)] border-r border-[var(--border-subtle)] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside role="dialog" aria-modal="true" aria-label="Navigation menu" className="relative z-10 w-72 bg-[var(--bg-secondary)] border-r border-[var(--border-subtle)] h-dvh">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column — Auto-justifies width to icon rail or expanded sidebar */}
      <div
        className={`flex-1 flex flex-col min-w-0 w-full transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64'
        }`}
      >
        {/* Compact Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[var(--bg-secondary)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg surface-elevated text-[var(--text-secondary)]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Global Search */}
            <div className="relative max-w-xs w-full hidden sm:block">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search merchants, modules and alerts"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search merchants, modules, alerts..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg surface-elevated text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#38D9FF]"
              />
              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl surface-card shadow-2xl border border-[var(--border-subtle)] p-2 z-50 space-y-2">
                  {searchResults.routes.length > 0 && (
                    <div>
                      <div className="px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                        MODULES
                      </div>
                      {searchResults.routes.map((r) => (
                        <button
                          key={r.href + r.label}
                          onMouseDown={() => {
                            router.push(r.href);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--surface-2)] flex items-center justify-between"
                        >
                          <span>{r.label}</span>
                          <span className="text-[10px] text-[#38D9FF]">Open</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.txns.length > 0 && (
                    <div>
                      <div className="px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                        TRANSACTIONS
                      </div>
                      {searchResults.txns.map((t) => (
                        <button
                          key={t.id}
                          onMouseDown={() => {
                            const target =
                              t.accountType === 'business'
                                ? '/business'
                                : t.accountType === 'family_parent' || t.accountType === 'family_teen'
                                ? '/family/child'
                                : '/personal';
                            router.push(target);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--surface-2)] flex items-center justify-between"
                        >
                          <span className="truncate">{t.merchant}</span>
                          <span className="font-mono text-[11px]">{formatINR(t.amountPaise)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.routes.length === 0 && searchResults.txns.length === 0 && (
                    <div className="px-2 py-2 text-xs text-[var(--text-muted)]">No matching records</div>
                  )}
                </div>
              )}
            </div>

            {/* Workspace Indicator (single clean link to /workspace) */}
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg surface-elevated border border-[var(--border-subtle)] text-xs font-medium text-[#38D9FF] hover:border-[#38D9FF]/40 whitespace-nowrap capitalize"
              title="Change workspace mode"
            >
              <span>{activeContext === 'all' ? 'Unified' : activeContext}</span>
              <ChevronDown className="h-3 w-3 opacity-75" />
            </Link>

            {/* Account Switcher Popover */}
            <div className="relative">
              <button
                aria-haspopup="true"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg surface-elevated text-xs font-medium hover:border-[#38D9FF]/40 transition-colors"
              >
                <span className="h-2 w-2 rounded-full bg-[#24D6A1]" />
                <span className="max-w-[140px] truncate">
                  {activeAccount
                    ? activeAccount.name
                    : activeContext === 'all'
                    ? 'All Accounts'
                    : `${activeContext.charAt(0).toUpperCase() + activeContext.slice(1)} Accounts`}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>
              {accountMenuOpen && (
                <div className="absolute left-0 mt-1.5 w-72 rounded-xl surface-card shadow-2xl border border-[var(--border-subtle)] p-2 z-50 space-y-1">
                  <button
                    onClick={() => {
                      setActiveAccountId('all');
                      setAccountMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between ${
                      activeAccountId === 'all' ? 'bg-[#38D9FF]/15 text-[#38D9FF]' : 'hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <span className="font-semibold capitalize">
                      {activeContext === 'all' ? 'All Unified Accounts' : `All ${activeContext} Accounts`}
                    </span>
                    <span className="font-mono text-[11px]">Workspace</span>
                  </button>
                  <div className="border-t border-[var(--border-subtle)] my-1" />
                  {contextAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      onClick={() => {
                        setActiveAccountId(acc.id);
                        setAccountMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                        activeAccountId === acc.id
                          ? 'bg-[#38D9FF]/15 text-[#38D9FF]'
                          : 'hover:bg-[var(--surface-2)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{acc.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] capitalize">
                          {acc.type.replace('_', ' ')} • {acc.maskedNumber}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] shrink-0 ml-2">
                        {formatINR(acc.balancePaise, { compact: true })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline text-[11px] text-[var(--text-muted)] font-mono">
              04 Dec 2026
            </span>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                aria-expanded={notifMenuOpen}
                onClick={() => setNotifMenuOpen(!notifMenuOpen)}
                className="relative p-2 rounded-lg surface-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label={unreadNotifs > 0 ? `Notifications, ${unreadNotifs} unread` : 'Notifications'}
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[#FF5B70] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>
              {notifMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-xl surface-card shadow-2xl border border-[var(--border-subtle)] p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Alerts</span>
                    <button
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-[#38D9FF] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {notifications.slice(0, 5).map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          markNotificationRead(n.id);
                          setNotifMenuOpen(false);
                          router.push(n.route);
                        }}
                        className={`w-full text-left p-2 rounded-lg text-xs transition-colors ${
                          n.isRead ? 'opacity-70 hover:bg-[var(--surface-2)]' : 'bg-[var(--surface-2)]'
                        }`}
                      >
                        <div className="font-semibold text-[var(--text-primary)]">{n.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{n.message}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg surface-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Accessible Mode Toggle */}
            <button
              onClick={toggleHighContrast}
              className={`p-2 rounded-lg surface-elevated hover:text-[var(--text-primary)] ${
                highContrast ? 'text-[#38D9FF]' : 'text-[var(--text-secondary)]'
              }`}
              aria-pressed={highContrast}
              aria-label="Accessible mode (higher contrast)"
              title={highContrast ? 'Accessible mode on: higher contrast' : 'Turn on accessible mode: higher contrast'}
            >
              <Contrast className="h-4 w-4" />
            </button>

            {/* Profile Menu */}
            <div className="relative">
              <button
                aria-haspopup="true"
                aria-expanded={profileMenuOpen}
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg surface-elevated hover:border-[#38D9FF]/40"
              >
                <div className="h-6 w-6 rounded-md bg-gradient-to-br from-[#5378FF] to-[#9B7CFF] text-white text-[11px] font-bold flex items-center justify-center">
                  {user.avatarInitials}
                </div>
                <span className="hidden md:inline text-xs font-medium">{user.name.split(' ')[0]}</span>
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl surface-card shadow-2xl border border-[var(--border-subtle)] p-2 z-50 text-xs space-y-1">
                  <div className="px-2 py-1.5 border-b border-[var(--border-subtle)]">
                    <div className="font-semibold">{user.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{user.email}</div>
                  </div>
                  <Link href="/workspace" onClick={() => setProfileMenuOpen(false)} className="block px-2 py-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[#38D9FF]">
                    Switch Workspace
                  </Link>
                  <Link href="/onboarding" onClick={() => setProfileMenuOpen(false)} className="block px-2 py-1.5 rounded-lg hover:bg-[var(--surface-2)]">
                    Onboarding Wizard
                  </Link>
                  <Link href="/login" onClick={() => setProfileMenuOpen(false)} className="block px-2 py-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[#FF5B70]">
                    Sign Out / Switch Account
                  </Link>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 p-2.5 sm:p-4 pb-16 lg:pb-4 w-full">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Workspace-Filtered) */}
      <nav aria-label="Quick navigation" className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-[var(--bg-secondary)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] grid grid-cols-5 h-14">
        {(activeContext === 'personal'
          ? [
              { label: 'Command', href: '/', icon: Home },
              { label: 'Personal', href: '/personal', icon: Wallet },
              { label: 'Wealth', href: '/wealth', icon: TrendingUp },
              { label: 'AI Coach', href: '/ai-assistant', icon: HeartHandshake },
              { label: 'Switch', href: '/workspace', icon: Compass },
            ]
          : activeContext === 'family'
          ? [
              { label: 'Command', href: '/', icon: Home },
              { label: 'Parent', href: '/family/parent', icon: ShieldCheck },
              { label: 'Child', href: '/family/child', icon: Sparkles },
              { label: 'AI Coach', href: '/ai-assistant', icon: HeartHandshake },
              { label: 'Switch', href: '/workspace', icon: Compass },
            ]
          : activeContext === 'business'
          ? [
              { label: 'Command', href: '/', icon: Home },
              { label: 'Business', href: '/business', icon: Briefcase },
              { label: 'Forecast', href: '/forecasting', icon: Cpu },
              { label: 'Agents', href: '/agents', icon: Bot },
              { label: 'Switch', href: '/workspace', icon: Compass },
            ]
          : [
              { label: 'Command', href: '/', icon: Home },
              { label: 'Personal', href: '/personal', icon: Wallet },
              { label: 'Family', href: '/family', icon: Users },
              { label: 'Business', href: '/business', icon: Briefcase },
              { label: 'Switch', href: '/workspace', icon: Compass },
            ]
        ).map((tab) => {
          const Icon = tab.icon;
          const [tabBase, tabQuery] = tab.href.split('?');
          const tabParam = tabQuery ? new URLSearchParams(tabQuery).get('tab') : null;
          const active = tabParam
            ? pathname === tabBase && currentTab === tabParam
            : pathname === tabBase && !currentTab;
          return (
            <Link
              aria-current={active ? 'page' : undefined}
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#38D9FF]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <GlobalModals />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B12]" />}>
      {/* framer-motion animations follow the OS "reduce motion" setting */}
      <MotionConfig reducedMotion="user">
        <AppShellInner>{children}</AppShellInner>
      </MotionConfig>
    </Suspense>
  );
}


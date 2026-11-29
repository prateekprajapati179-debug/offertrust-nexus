import React, { useState } from 'react';
import {
  AlertOctagon,
  Bell,
  Check,
  FileSearch,
  Home,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type { UserRole } from '../types';
import { ResilientImage } from '../components/ResilientImage';
import { SyntheticDemoNotice } from '../components/StatusIndicator';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

interface DashboardLayoutProps {
  roleLabel: string;
  navItems: SidebarNavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  children: React.ReactNode;
}

const ROLE_LABELS: Record<UserRole, string> = {
  candidate: 'Candidate',
  hr: 'HR Verifier',
  company: 'Company Issuer',
  admin: 'Administrator',
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  roleLabel,
  navItems,
  activeTab,
  onSelectTab,
  primaryAction,
  children,
}) => {
  const {
    currentUser,
    logout,
    setCurrentView,
    loginAsDemoRole,
    notifications,
    markNotificationRead,
  } = useOfferTrust();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadNotifs = notifications.filter((n) => !n.read);

  const activeNavTitle = navItems.find((i) => i.id === activeTab)?.label ?? 'Overview';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#080F20] border-r border-slate-800/80">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
        <button
          type="button"
          onClick={() => setCurrentView('landing')}
          className="font-display text-base font-bold tracking-tight text-white hover:text-cyan-300 transition-colors text-left"
        >
          OFFERTRUST NEXUS
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-2 rounded-md text-slate-400 hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Role context */}
      <div className="px-5 py-4 border-b border-slate-800/60">
        <div className="text-xs text-slate-400">Workspace Role</div>
        <div className="mt-0.5 text-sm font-semibold text-cyan-300">{roleLabel}</div>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="ml-2 text-xs font-mono tabular-nums text-cyan-300">
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-slate-800/80 space-y-1">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setCurrentView('verifier');
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-cyan-300 transition-colors"
          >
            <FileSearch className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>PDF Offer Verifier</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setCurrentView('lab');
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-cyan-300 transition-colors"
          >
            <FileSearch className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Adversarial Demo Lab</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setCurrentView('fraud-center');
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-rose-300 transition-colors"
          >
            <AlertOctagon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Fraud Reporting Center</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setCurrentView('landing');
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Public Landing Page</span>
          </button>
        </div>

        {/* Demo Role Switcher */}
        <div className="pt-4 mt-4 border-t border-slate-800/80 px-2">
          <div className="text-xs text-slate-400 mb-2">Switch Demo Role</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(['candidate', 'hr', 'company', 'admin'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  loginAsDemoRole(r);
                  setSidebarOpen(false);
                }}
                className={`px-2 py-1.5 rounded text-xs font-medium transition-colors truncate ${
                  currentUser?.role === r
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* Account footer */}
      <div className="p-4 border-t border-slate-800/80 space-y-3">
        {currentUser && (
          <div className="flex items-center gap-3">
            <ResilientImage
              src={currentUser.avatarUrl}
              alt={currentUser.name}
              fallbackTitle={currentUser.name}
              className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-white truncate">{currentUser.name}</div>
              <div className="text-xs text-slate-400 truncate">{currentUser.email}</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#060B18]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-800 text-slate-200 hover:bg-slate-900"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">{roleLabel}</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-semibold text-white truncate">{activeNavTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors"
              aria-label="Platform Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs.length > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-cyan-400 text-slate-950 text-[10px] font-bold font-mono flex items-center justify-center">
                  {unreadNotifs.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-xl border border-slate-800 bg-[#0C1529] shadow-2xl p-4 space-y-3 z-50">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-bold text-white">Governance & Offer Alerts</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                          n.read
                            ? 'bg-slate-950/40 border-slate-800/70 text-slate-400'
                            : 'bg-slate-950 border-cyan-500/30 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{n.title}</span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => markNotificationRead(n.id)}
                              className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300"
                            >
                              <Check className="w-3 h-3" />
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed">{n.message}</p>
                        <div className="text-[10px] font-mono text-slate-500">{n.createdAt}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {primaryAction.label}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto space-y-6">
          <SyntheticDemoNotice />
          {children}
        </main>
      </div>
    </div>
  );
};

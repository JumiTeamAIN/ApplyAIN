import React, { useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Compass,
  Cpu,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  Mail,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { WorkspaceSection } from '../types/applyain';

interface WorkspaceShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  isDemoMode: boolean;
  onToggleDemoMode: (demo: boolean) => void;
  user: { uid: string; email: string | null; displayName: string | null } | null;
  isPlatformOwner?: boolean;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  pendingReviewCount: number;
  children: React.ReactNode;
}

const BASE_NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'advisor', label: 'AI Career Advisor', icon: Sparkles },
  { id: 'profile', label: 'Candidate Profile', icon: FileText },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'discovery', label: 'Job Discovery', icon: Compass },
  { id: 'tracker', label: 'Applications', icon: Briefcase },
  { id: 'emails', label: 'Email Intelligence', icon: Mail },
  { id: 'analytics', label: 'Career Analytics', icon: BarChart3 },
  { id: 'security', label: 'Security & Privacy', icon: ShieldCheck },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  activeSection,
  onSelectSection,
  isDemoMode,
  onToggleDemoMode,
  user,
  isPlatformOwner = false,
  authReady,
  onSignIn,
  onSignOut,
  pendingReviewCount,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navItems = React.useMemo(
    () =>
      !isDemoMode && isPlatformOwner
        ? [...BASE_NAV_ITEMS, { id: 'owner' as WorkspaceSection, label: 'Platform Owner', icon: Cpu }]
        : BASE_NAV_ITEMS,
    [isDemoMode, isPlatformOwner],
  );
  const currentTitle =
    navItems.find((item) => item.id === activeSection)?.label || 'Overview';

  const handleNavClick = (section: WorkspaceSection) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-slate-200">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ApplyAIN
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'emails' && pendingReviewCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700">
                    {pendingReviewCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">Team AIN</div>
          <div>AI-powered career intelligence</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-lg font-bold text-slate-900">ApplyAIN</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">ApplyAIN</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-slate-400">Checking session...</span>
            ) : user ? (
              <div className="flex items-center gap-3">
                <span className="hidden md:inline text-xs text-slate-600 max-w-[200px] truncate">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </header>

        {/* Workspace Data Mode Toolbar */}
        <div
          className={`px-4 sm:px-8 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs ${
            isDemoMode
              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
              : 'bg-slate-100/70 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold whitespace-nowrap">
              {isDemoMode ? 'Demonstration Mode:' : 'Live Workspace:'}
            </span>
            <span className="truncate">
              {isDemoMode
                ? 'Displaying fictional sample jobs, outcomes, and recruitment emails. Not live data.'
                : user
                  ? 'Connected to your isolated Firebase workspace.'
                  : 'Sign in with Google to save resumes, live discoveries, and application history.'}
            </span>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onToggleDemoMode(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !isDemoMode
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live Workspace
            </button>
            <button
              type="button"
              onClick={() => onToggleDemoMode(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isDemoMode
                  ? 'bg-amber-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Demonstration Mode
            </button>
          </div>
        </div>

        {/* Viewport Container */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

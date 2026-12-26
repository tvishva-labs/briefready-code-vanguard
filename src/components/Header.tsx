import { ArrowLeft, LogOut, RotateCcw, Sparkles, User } from "lucide-react";

export type AppTab = "analyse" | "projects" | "test-lab" | "how-it-works";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onClearSession: () => void;
  hasSession: boolean;
  isGuest?: boolean;
  userLabel?: string | null;
  onSignOut?: () => void;
  onBackToLogin?: () => void;
}

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: "analyse", label: "Analyse" },
  { id: "projects", label: "My Projects" },
  { id: "test-lab", label: "Test Lab" },
  { id: "how-it-works", label: "How it stays honest" },
];

export function Header({
  activeTab,
  onTabChange,
  onClearSession,
  hasSession,
  isGuest = false,
  userLabel = null,
  onSignOut,
  onBackToLogin,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#00F5D4]/15 bg-[#030817]/82 backdrop-blur-xl">
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          {/* Glowing Brand zone */}
          <button
            type="button"
            onClick={() => onTabChange("analyse")}
            className="flex items-center gap-3.5 min-w-0 text-left cursor-pointer"
          >
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#00F5D4]/60 bg-gradient-to-br from-[#072B33] to-[#0A1436] shadow-[0_0_24px_rgba(0,245,212,0.32)]"
              aria-hidden="true"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="5" width="16" height="3.2" rx="1.6" fill="#7CFFE9" />
                <rect x="4" y="10.4" width="12" height="3.2" rx="1.6" fill="#00F5D4" />
                <rect x="4" y="15.8" width="7.5" height="3.2" rx="1.6" fill="#2563FF" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap drop-shadow-[0_0_12px_rgba(0,245,212,0.2)]">
                  BriefReady
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00F5D4]/45 bg-[#00F5D4]/12 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.09em] text-[#00F5D4] uppercase whitespace-nowrap shrink-0 shadow-[0_0_16px_rgba(0,245,212,0.18)]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Agentic AI
                </span>
                {isGuest && (
                  <span className="inline-flex items-center rounded-full border border-[#FBBF24]/55 bg-[#FBBF24]/15 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.09em] text-[#FDE68A] uppercase whitespace-nowrap shrink-0">
                    GUEST MODE
                  </span>
                )}
              </div>
              <p className="text-[10px] font-medium tracking-[0.2em] text-[#94A8CE] uppercase truncate">
                Clarify &middot; Verify &middot; Act
              </p>
            </div>
          </button>

          {/* Right cluster: nav tabs + divider + session & auth controls */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 md:gap-4">
            <nav
              aria-label="Primary sections"
              className="flex flex-wrap items-center gap-1 sm:gap-4"
            >
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative px-2 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive ? "text-white" : "text-[#9FB0D1] hover:text-white"
                    }`}
                  >
                    {tab.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#873BFF] via-[#2563FF] to-[#00F5D4] shadow-[0_0_14px_rgba(0,245,212,0.9)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <span className="hidden lg:inline-block h-6 w-px bg-white/15" aria-hidden="true" />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClearSession}
                disabled={!hasSession}
                aria-label="Clear session and reset analysis state"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#873BFF]/45 bg-[#0C1536]/85 px-3.5 py-1.5 text-xs font-medium text-[#F4F7FF] transition-all hover:border-[#00F5D4]/75 hover:shadow-[0_0_18px_rgba(0,245,212,0.22)] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear session
              </button>

              {isGuest && onBackToLogin && (
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#00F5D4]/55 bg-[#040B1D]/80 px-3.5 py-1.5 text-xs font-medium text-[#5EFCE0] transition-all hover:bg-[#00F5D4]/12 hover:border-[#00F5D4] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back to login
                </button>
              )}

              {!isGuest && userLabel && onSignOut && (
                <>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-[#E6EEFF] max-w-[180px]"
                    title={userLabel}
                  >
                    <User className="h-3.5 w-3.5 text-[#00F5D4] shrink-0" aria-hidden="true" />
                    <span className="truncate">{userLabel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#0C1536]/85 px-3.5 py-1.5 text-xs font-medium text-[#F4F7FF] transition-all hover:border-[#F43F5E]/60 hover:text-[#FDA4AF] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign out
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

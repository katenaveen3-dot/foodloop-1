import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { AppPage } from '../types';

const NAV_ITEMS: Array<{ id: AppPage; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'explore', label: 'Explore Food' },
  { id: 'donate', label: 'Donate Food' },
  { id: 'dashboard', label: 'My Dashboard' },
];

export function Navbar() {
  const { page, setPage, user, profile, unreadCount, setAuthModalOpen } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: AppPage) => {
    setPage(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAFBF9]/90 dark:bg-[#0D130F]/90 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-xl font-bold tracking-tight text-[#166534] dark:text-emerald-400 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#166534] rounded"
        >
          FoodLoop
        </button>

        {/* Zone 2: Exactly 4 clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#166534] dark:text-emerald-400'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {item.label}
                {item.id === 'dashboard' && unreadCount > 0 && (
                  <span className="ml-1.5 text-[11px] font-mono font-semibold text-[#ea580c] dark:text-orange-400 tabular-nums">
                    ({unreadCount})
                  </span>
                )}
                {active && (
                  <span
                    className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#166534] dark:bg-emerald-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer max-w-[180px] truncate"
            >
              {profile?.displayName?.split(' ')[0] || 'Account'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                page === item.id
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-[#166534] dark:text-emerald-300'
                  : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {item.label}
              {item.id === 'dashboard' && unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          ))}
          {!user && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setAuthModalOpen(true);
              }}
              className="w-full mt-2 px-4 py-2.5 rounded-lg bg-[#166534] text-white text-sm font-medium cursor-pointer"
            >
              Sign In with Google
            </button>
          )}
        </div>
      )}
    </header>
  );
}

import { useState } from 'react';
import { Menu, ShoppingBag, User, X } from 'lucide-react';
import type { AppView, UserProfile } from '../types';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  cartCount: number;
  onOpenCart: () => void;
  user: UserProfile | null;
}

export function Navbar({
  currentView,
  onNavigate,
  cartCount,
  onOpenCart,
  user,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { label: string; view: AppView }[] = [
    { label: 'Catalogue', view: 'home' },
    { label: 'Track Order', view: 'track' },
    { label: 'Shipping', view: 'shipping' },
    { label: 'Contact', view: 'contact' },
    { label: 'Admin', view: 'admin' },
  ];

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display shrink-0 whitespace-nowrap text-xl font-semibold tracking-tight text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] focus-visible:ring-offset-2"
        >
          Cloth dekho
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 md:flex"
        >
          {navItems.map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`shrink-0 whitespace-nowrap text-sm font-medium transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] focus-visible:ring-offset-2 ${
                  active
                    ? 'text-slate-900 underline decoration-[#1E3A5F] decoration-2 underline-offset-8'
                    : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account link (only when logged in) & primary Bag button */}
        <div className="flex shrink-0 items-center gap-3 sm:gap-5">
          {user && (
            <button
              type="button"
              onClick={() => handleNav('account')}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-slate-700 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] focus-visible:ring-offset-2 sm:inline-flex"
            >
              <User className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>{user.name.split(' ')[0]}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping bag with ${cartCount} items`}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap bg-[#1E3A5F] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162C49] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            <span className="tabular-nums">Bag ({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down menu */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
            {navItems.map((item) => (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`min-h-[44px] w-full px-2 text-left text-base font-medium transition-colors ${
                  currentView === item.view
                    ? 'bg-slate-100 text-[#1E3A5F]'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
            {user && (
              <button
                type="button"
                onClick={() => handleNav('account')}
                className="mt-2 min-h-[44px] w-full border-t border-slate-200 px-2 pt-3 text-left text-base font-medium text-slate-800 hover:text-[#1E3A5F]"
              >
                {`Account (${user.name.split(' ')[0]})`}
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

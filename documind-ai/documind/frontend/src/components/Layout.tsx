import { FileText, GitCompare, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { cn } from './ui';

export function Logo({ dark }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="7" fill={dark ? '#FFFFFF' : '#0E3B43'} />
        <rect x="7" y="9" width="18" height="4" rx="1" fill="#FFD54A" />
        <rect x="7" y="16" width="12" height="2.5" rx="1" fill={dark ? '#0E3B43' : '#fff'} />
        <rect x="7" y="21" width="15" height="2.5" rx="1" fill={dark ? '#0E3B43' : '#fff'} />
      </svg>
      <span className={cn('text-[17px] font-semibold tracking-tight', dark ? 'text-white' : 'text-ink')}>DocuMind AI</span>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const nav = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/documents', label: 'Documents', icon: FileText },
    { to: '/search', label: 'Search', icon: Search },
    { to: '/compare', label: 'Compare', icon: GitCompare },
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Administration', icon: ShieldCheck }] : []),
  ];
  const sidebar = (
    <div className="flex h-full flex-col bg-deep-900 px-3 py-5 text-white">
      <div className="px-3 pb-7"><Logo dark /></div>
      <nav className="flex-1 space-y-1" aria-label="Main">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to} to={to} end={end} onClick={() => setOpen(false)}
            className={({ isActive }) => cn(
              'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
              isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white',
            )}
          >
            <Icon className="h-[18px] w-[18px]" aria-hidden /> {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-4 border-t border-white/15 px-3 pt-4">
        <p className="truncate text-sm font-medium">{user?.full_name}</p>
        <p className="truncate text-xs text-white/60">{user?.email}</p>
        <button onClick={logout} className="mt-3 flex items-center gap-2 text-sm text-white/70 hover:text-white">
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-rule bg-paper/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded p-2 hover:bg-white"><Menu className="h-5 w-5" /></button>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="relative h-full w-72 max-w-[85vw]">
            {sidebar}
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 rounded p-1 text-white/80 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10"><Outlet /></main>
    </div>
  );
}

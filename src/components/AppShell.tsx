import { useState } from 'react';
import {
  Bell,
  Bookmark,
  Compass,
  Crown,
  Globe,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  PlusSquare,
  Settings,
  ShieldCheck,
  Smile,
  User,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, SelfUser } from '../types';
import { Avatar } from './Avatar';

interface NavEntry {
  key: string;
  label: string;
  icon: typeof Home;
  route: AppRoute;
  badge?: number;
  adminOnly?: boolean;
}

export function AppShell({
  currentUser,
  route,
  unreadCount,
  onNavigate,
  onSignOut,
  children,
}: {
  currentUser: SelfUser;
  route: AppRoute;
  unreadCount: number;
  onNavigate: (r: AppRoute) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: NavEntry[] = [
    { key: 'feed', label: 'Home', icon: Home, route: { view: 'feed' } },
    { key: 'explore', label: 'Explore', icon: Compass, route: { view: 'explore' } },
    { key: 'communities', label: 'Communities', icon: Users, route: { view: 'communities' } },
    { key: 'messages', label: 'Messages', icon: MessageCircle, route: { view: 'messages' } },
    { key: 'create', label: 'Create Post', icon: PlusSquare, route: { view: 'create' } },
    { key: 'stickers', label: 'Stickers', icon: Smile, route: { view: 'stickers' } },
    {
      key: 'notifications',
      label: 'Notifications',
      icon: Bell,
      route: { view: 'notifications' },
      badge: unreadCount,
    },
    { key: 'saved', label: 'Saved', icon: Bookmark, route: { view: 'saved' } },
    { key: 'premium', label: 'Premium', icon: Crown, route: { view: 'premium' } },
    {
      key: 'profile',
      label: 'Profile',
      icon: User,
      route: { view: 'profile', username: currentUser.username },
    },
    { key: 'settings', label: 'Settings', icon: Settings, route: { view: 'settings' } },
    ...(currentUser.isAdmin
      ? [{ key: 'admin', label: 'Admin', icon: ShieldCheck, route: { view: 'admin' } as AppRoute, adminOnly: true }]
      : []),
  ];

  const isActive = (key: string) => {
    if (key === 'communities' && route.view === 'community') return true;
    if (key === 'profile' && route.view === 'profile' && route.username === currentUser.username)
      return true;
    return route.view === key;
  };

  const navigateAndClose = (r: AppRoute) => {
    onNavigate(r);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col lg:flex-row">
      {/* Desktop / Tablet Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-[76px] lg:w-[248px] shrink-0 bg-surface border-r border-hairline sticky top-0 h-screen py-5 px-3 lg:px-4 z-30">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'feed' })}
          className="flex items-center gap-2.5 px-2 mb-7 min-w-0"
        >
          <span className="w-9 h-9 rounded-xl bg-brand text-white inline-flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </span>
          <div className="hidden lg:block text-left min-w-0">
            <div className="font-bold text-sm tracking-tight text-ink truncate">
              International Fan Chat
            </div>
            <div className="text-[11px] text-ink-subtle truncate">Global fandom hub</div>
          </div>
        </button>

        <nav className="flex-1 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateAndClose(item.route)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-brand-soft text-brand font-semibold'
                    : 'text-ink-muted hover:bg-tint hover:text-ink'
                }`}
                title={item.label}
              >
                <span className="relative shrink-0">
                  <Icon className="w-5 h-5" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-brand text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="hidden lg:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-hairline mt-3 flex items-center gap-2.5 px-2">
          <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size={34} />
          <div className="hidden lg:block flex-1 min-w-0">
            <div className="text-xs font-semibold text-ink truncate">{currentUser.displayName}</div>
            <div className="text-[11px] text-ink-subtle truncate">
              {currentUser.isOwner ? 'Owner (Free)' : currentUser.isPremium ? 'Premium' : 'Free'} · @{currentUser.username}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-ink-subtle hover:text-danger hover:bg-tint"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-surface/95 backdrop-blur border-b border-hairline px-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'feed' })}
          className="flex items-center gap-2 min-w-0"
        >
          <span className="w-8 h-8 rounded-lg bg-brand text-white inline-flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </span>
          <span className="font-bold text-sm text-ink truncate">Fan Chat</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'notifications' })}
            className="relative p-2.5 rounded-xl text-ink-muted hover:bg-tint"
            aria-label="Notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-brand" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="p-2.5 rounded-xl text-ink-muted hover:bg-tint"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Out Menu Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-ink/40" onClick={() => setDrawerOpen(false)} />
          <div className="relative ml-auto w-72 max-w-[82vw] bg-surface h-full flex flex-col p-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size={36} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{currentUser.displayName}</div>
                  <div className="text-xs text-ink-subtle truncate">@{currentUser.username}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-lg text-ink-subtle hover:bg-tint"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateAndClose(item.route)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium ${
                      isActive(item.key) ? 'bg-brand-soft text-brand font-semibold' : 'text-ink-muted hover:bg-tint'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium text-danger hover:bg-tint border-t border-hairline"
            >
              <LogOut className="w-5 h-5" /> Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-20 md:pb-8">{children}</main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-surface/95 backdrop-blur border-t border-hairline flex items-center justify-around px-1">
        {[
          { key: 'feed', icon: Home, route: { view: 'feed' } as AppRoute, label: 'Home' },
          { key: 'explore', icon: Compass, route: { view: 'explore' } as AppRoute, label: 'Explore' },
          { key: 'create', icon: PlusSquare, route: { view: 'create' } as AppRoute, label: 'Post' },
          { key: 'communities', icon: Users, route: { view: 'communities' } as AppRoute, label: 'Groups' },
          { key: 'messages', icon: MessageCircle, route: { view: 'messages' } as AppRoute, label: 'Chat' },
        ].map((item) => {
          const Icon = item.icon;
          const active = isActive(item.key);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[48px] rounded-xl text-[11px] font-medium ${
                active ? 'text-brand' : 'text-ink-subtle'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

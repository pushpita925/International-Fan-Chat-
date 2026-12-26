/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth, authFetch, signInWithGoogle } from './lib/firebase';
import { realtimeClient } from './lib/ws';
import { AppShell } from './components/AppShell';
import { AdminView } from './views/AdminView';
import { CommunitiesView } from './views/CommunitiesView';
import { CommunityDetailView } from './views/CommunityDetailView';
import { CreatePostView } from './views/CreatePostView';
import { ExploreView } from './views/ExploreView';
import { HomeFeedView } from './views/HomeFeedView';
import { MessagesView } from './views/MessagesView';
import { NotificationsView } from './views/NotificationsView';
import { PostDetailView } from './views/PostDetailView';
import { PremiumView } from './views/PremiumView';
import { ProfileView } from './views/ProfileView';
import { SettingsView } from './views/SettingsView';
import { StickersView } from './views/StickersView';
import { OnboardingModal, WelcomeView } from './views/WelcomeView';
import type { AppRoute, SelfUser } from './types';

function readInitialRoute(): AppRoute {
  const params = new URLSearchParams(window.location.search);
  const postParam = Number(params.get('post'));
  if (Number.isInteger(postParam) && postParam > 0) {
    return { view: 'post', postId: postParam };
  }
  return { view: 'feed' };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<SelfUser | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const fetchMe = async () => {
    const res = await authFetch('/api/me');
    if (res.ok) {
      const d = await res.json();
      setUser(d.user);
      setUnreadCount(d.unreadNotifications ?? 0);
      realtimeClient.start();
    } else {
      setUser(null);
      realtimeClient.stop();
    }
  };

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          await fetchMe();
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
        setUnreadCount(0);
        realtimeClient.stop();
      }
      setAuthReady(true);
    });

    const unsubWs = realtimeClient.subscribe((evt) => {
      if (evt.type === 'notification:new') {
        setUnreadCount((c) => c + 1);
      }
    });

    return () => {
      unsubAuth();
      unsubWs();
      realtimeClient.stop();
    };
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      await fetchMe();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    realtimeClient.stop();
    await signOut(auth);
    setUser(null);
    setRoute({ view: 'feed' });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-brand" />
      </div>
    );
  }

  if (!user) {
    return (
      <WelcomeView
        onSignIn={() => void handleSignIn()}
        signingIn={signingIn}
        error={authError}
      />
    );
  }

  return (
    <>
      <AppShell
        currentUser={user}
        route={route}
        unreadCount={unreadCount}
        onNavigate={(next) => {
          setRoute(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSignOut={() => void handleSignOut()}
      >
        {route.view === 'feed' && (
          <HomeFeedView currentUser={user} onNavigate={setRoute} onToast={showToast} />
        )}
        {route.view === 'saved' && (
          <HomeFeedView currentUser={user} onNavigate={setRoute} onToast={showToast} savedOnly />
        )}
        {route.view === 'explore' && (
          <ExploreView currentUser={user} onNavigate={setRoute} onToast={showToast} />
        )}
        {route.view === 'communities' && (
          <CommunitiesView currentUser={user} onNavigate={setRoute} onToast={showToast} />
        )}
        {route.view === 'community' && (
          <CommunityDetailView
            slug={route.slug}
            currentUser={user}
            onNavigate={setRoute}
            onToast={showToast}
          />
        )}
        {route.view === 'messages' && (
          <MessagesView
            currentUser={user}
            initialConvId={route.convId}
            onToast={showToast}
          />
        )}
        {route.view === 'create' && (
          <CreatePostView
            currentUser={user}
            initialCommunityId={route.communityId}
            onNavigate={setRoute}
            onToast={showToast}
          />
        )}
        {route.view === 'profile' && (
          <ProfileView
            username={route.username}
            currentUser={user}
            onNavigate={setRoute}
            onUserUpdated={setUser}
            onToast={showToast}
          />
        )}
        {route.view === 'stickers' && (
          <StickersView currentUser={user} onNavigate={setRoute} onToast={showToast} />
        )}
        {route.view === 'notifications' && (
          <NotificationsView
            onNavigate={setRoute}
            onClearUnread={() => setUnreadCount(0)}
            onToast={showToast}
          />
        )}
        {route.view === 'premium' && (
          <PremiumView currentUser={user} onUserUpdated={setUser} onToast={showToast} />
        )}
        {route.view === 'settings' && (
          <SettingsView
            currentUser={user}
            onUserUpdated={setUser}
            onSignOut={() => void handleSignOut()}
            onToast={showToast}
          />
        )}
        {route.view === 'admin' && user.isAdmin && <AdminView onToast={showToast} />}
        {route.view === 'post' && (
          <PostDetailView
            postId={route.postId}
            currentUser={user}
            onNavigate={setRoute}
            onToast={showToast}
          />
        )}
      </AppShell>

      {!user.onboardingComplete && (
        <OnboardingModal
          user={user}
          onComplete={(updated) => {
            setUser(updated);
            showToast('Welcome to International Fan Chat!');
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-ink text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </>
  );
}

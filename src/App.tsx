import { Suspense, lazy, useEffect, useState } from 'react';
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useNavigate, useLocation, Navigate, useSearchParams } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AuthGuard } from "@/components/AuthGuard";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { BottomNav } from "@/components/BottomNav";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { OfflineProvider } from "@/contexts/OfflineContext";
import { Capacitor } from '@capacitor/core';
import { setStatusBarDefault } from '@/lib/statusBar';
import { useDeepLinks } from '@/hooks/useDeepLinks';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useWatchPairing } from '@/hooks/useWatchPairing';
import { useSentryContext } from '@/hooks/useSentryContext';
import { useProfile } from '@/hooks/useProfile';
import NotFound from "./pages/NotFound";
import { SplashScreen } from "@/components/ui/splash-screen";
import { markOnboardedOnDevice, needsOnboarding, syncSeenFromProfile } from "@/lib/tutorialsSeen";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { Toaster } from '@/components/ui/sonner';

// Lazy load all pages for better initial load
const Home = lazy(() => import("./pages/Home"));
const NewRound = lazy(() => import("./pages/NewRound"));
const QuickRound = lazy(() => import("./pages/QuickRound"));
const JoinRound = lazy(() => import("./pages/JoinRound"));
const Scorecard = lazy(() => import("./pages/Scorecard"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const RoundComplete = lazy(() => import("./pages/RoundComplete"));
const RoundDashboard = lazy(() => import("./pages/RoundDashboard"));
const Auth = lazy(() => import("./pages/Auth"));
const Profile = lazy(() => import("./pages/Profile"));
// Friends page is deprecated — /friends redirects to /social?tab=friends via FriendsRedirect below
const Social = lazy(() => import("./pages/Social"));
const Groups = lazy(() => import("./pages/Groups"));
const Stats = lazy(() => import("./pages/Stats"));
const RoundsList = lazy(() => import("./pages/RoundsList"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const HouseGameBuilder = lazy(() => import("./pages/HouseGameBuilder"));
const HouseGameConfirm = lazy(() => import("./pages/HouseGameConfirm"));
const HouseGameEdit = lazy(() => import("./pages/HouseGameEdit"));
const MyFormatsList = lazy(() => import("./pages/MyFormatsList"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const Support = lazy(() => import("./pages/Support"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const WatchParty = lazy(() => import("./pages/WatchParty"));
const Tournament = lazy(() => import("./pages/Tournament"));
const NewTournament = lazy(() => import("./pages/NewTournament"));
const TournamentTV = lazy(() => import("./pages/TournamentTV"));

const queryClient = new QueryClient();

// Redirects new users to /onboarding if they haven't completed it yet
function OnboardingRedirect() {
  const { profile, loading } = useProfile();
  const navigate = useNavigate();
  const location = useLocation();

  // Copy the profile's "seen" record onto this phone once it loads.
  useEffect(() => {
    if (profile) syncSeenFromProfile(profile);
  }, [profile]);

  useEffect(() => {
    if (loading || !profile) return;
    if ((location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding) {
      markOnboardedOnDevice(profile.id);
      return;
    }
    // Once ever: never again after this phone has seen them finish it.
    if (needsOnboarding(profile) && location.pathname !== '/onboarding') {
      navigate('/onboarding', { replace: true });
    }
  }, [profile, loading, location.pathname, location.state, navigate]);

  return null;
}

// Redirect /friends → /social?tab=friends, passing through ?add= param
function FriendsRedirect() {
  const [searchParams] = useSearchParams();
  const addCode = searchParams.get('add');
  const target = addCode
    ? `/social?tab=friends&add=${encodeURIComponent(addCode)}`
    : '/social?tab=friends';
  return <Navigate to={target} replace />;
}

// Inner component that uses router hooks
function AppContent() {
  const [showSplash, setShowSplash] = useState(true);

  // Handle deep links from native app
  useDeepLinks();
  // Popups stay above the keyboard
  useKeyboardInset();
  // Register for push notifications and handle taps
  usePushNotifications();
  // Keep the Apple Watch app signed in as this user (iPhone only)
  useWatchPairing();
  // Sync route + subscription tier to Sentry tags
  useSentryContext();

  // Initialize native status bar styling on app start
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      setStatusBarDefault();
    }
  }, []);

  return (
    <>
      <OnboardingRedirect />
      <OfflineBanner />
      {/* Every toast in the app renders here. It was removed in April and none showed. */}
      <Toaster />
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      <RouteErrorBoundary>
      <Routes>
        {/* Auth page - public */}
        <Route
          path="/auth"
          element={
            <Suspense fallback={<PageSkeleton variant="default" />}>
              <Auth />
            </Suspense>
          }
        />

        {/* Protected routes - require authentication */}
        <Route
          path="/"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <Home />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/new-round"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <NewRound />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/play"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <QuickRound />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/join"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <JoinRound />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/round/:id"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="scorecard" />}>
                <Scorecard />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/tournament/new"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <NewTournament />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/tournament/:id/tv"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="list" />}>
                <TournamentTV />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/tournament/:id"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="list" />}>
                <Tournament />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/round/:id/leaderboard"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="list" />}>
                <Leaderboard />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/round/:id/dashboard"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <RoundDashboard />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/round/:id/complete"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <RoundComplete />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/watch/:roundId"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <WatchParty />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/profile"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <Profile />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/profile/:profileId"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <PublicProfile />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/friends"
          element={
            <AuthGuard>
              <FriendsRedirect />
            </AuthGuard>
          }
        />
        <Route
          path="/social"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="list" />}>
                <Social />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/groups"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="list" />}>
                <Groups />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/stats"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <Stats />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/rounds"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <RoundsList />
              </Suspense>
            </AuthGuard>
          }
        />
        {/* Public legal pages - no auth required */}
        <Route
          path="/privacy-policy"
          element={
            <Suspense fallback={<PageSkeleton variant="default" />}>
              <PrivacyPolicy />
            </Suspense>
          }
        />
        <Route
          path="/terms-of-service"
          element={
            <Suspense fallback={<PageSkeleton variant="default" />}>
              <TermsOfService />
            </Suspense>
          }
        />
        <Route
          path="/support"
          element={
            <Suspense fallback={<PageSkeleton variant="default" />}>
              <Support />
            </Suspense>
          }
        />
        {/* House Game Builder routes */}
        <Route
          path="/groups/:groupId/house-game/new"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameBuilder />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/groups/:groupId/house-game/confirm"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameConfirm />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/groups/:groupId/house-game/edit"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameEdit />
              </Suspense>
            </AuthGuard>
          }
        />
        {/* Onboarding */}
        <Route
          path="/onboarding"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <Onboarding />
              </Suspense>
            </AuthGuard>
          }
        />
        {/* Personal Game Format routes */}
        <Route
          path="/my-formats"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <MyFormatsList />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/my-formats/new"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameBuilder />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/my-formats/confirm"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameConfirm />
              </Suspense>
            </AuthGuard>
          }
        />
        <Route
          path="/my-formats/:formatId/edit"
          element={
            <AuthGuard>
              <Suspense fallback={<PageSkeleton variant="default" />}>
                <HouseGameEdit />
              </Suspense>
            </AuthGuard>
          }
        />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </RouteErrorBoundary>
      <BottomNav />
    </>
  );
}

const App = () => {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <OfflineProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </OfflineProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;

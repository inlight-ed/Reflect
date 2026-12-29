import { lazy, Suspense, useCallback } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import type { ReactNode } from 'react';
import { ErrorBoundary, type ErrorFallbackProps } from '@/components/error-boundary';
import { ErrorState, LoadingState } from '@/components/common';
import { Shell } from '@/components/shell';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { ToastProvider, useToast } from '@/components/ui';
import { PeriodProvider } from '@/lib/period';
import { SessionProvider, useSession } from '@/lib/session';
import { nextPath } from '@/lib/next-path';
import NotFound from '@/pages/not-found';
import OverviewPage from '@/pages/overview';

// The overview is the landing page; everything else loads when first opened.
const AdvertisingPage = lazy(() => import('@/pages/advertising'));
const ProductsPage = lazy(() => import('@/pages/products'));
const AttentionPage = lazy(() => import('@/pages/attention'));
const MediaPlansPage = lazy(() => import('@/pages/media-plans'));
const ExternalMediaPage = lazy(() => import('@/pages/external-media'));
const CompetitorsPage = lazy(() => import('@/pages/competitors'));
const ContentPage = lazy(() => import('@/pages/content'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const AssistantPage = lazy(() => import('@/pages/assistant'));
const DataPage = lazy(() => import('@/pages/data'));
const ReportPage = lazy(() => import('@/pages/report'));
const LandingPage = lazy(() => import('@/pages/landing'));
const InvitePage = lazy(() => import('@/pages/invite'));
const AuthPage = lazy(() => import('@/pages/auth'));
const ForgotPasswordPage = lazy(() => import('@/pages/password-reset').then((module) => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('@/pages/password-reset').then((module) => ({ default: module.ResetPasswordPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 60_000, refetchOnWindowFocus: false },
  },
});

function LocalizedErrorFallback({ error, resetError }: ErrorFallbackProps) {
  // A crash in the page's code: the same error state as a failed request, classified as unexpected.
  return <ErrorState error={error} kind="unexpected" onRetry={resetError} />;
}

function Splash() {
  return <div className="splash" aria-busy="true"><span className="brand-mark pulse" /></div>;
}

/** App pages need a session or an explicit demo; everyone else starts on the landing page. */
function Gate({ children }: { children: ReactNode }) {
  const { loading, signedIn, demo, sessionError, retrySession } = useSession();
  if (sessionError && !demo) return <ErrorState error={sessionError} onRetry={retrySession} />;
  if (loading) return <Splash />;
  if (!signedIn && !demo) return <Redirect to="/" />;
  return <>{children}</>;
}

function AppRoutes() {
  const { workspace } = useSession();
  const [location] = useLocation();
  // A person limited to some clients only has media plans and settings; other pages are workspace-wide data.
  if (workspace?.restricted && !location.startsWith('/media-plans') && location !== '/settings') return <Redirect to="/media-plans" />;
  // Another workspace opens the page anew: a half-filled form for one client must not be saved for another.
  return <Shell><ErrorBoundary key={workspace?.id} FallbackComponent={LocalizedErrorFallback}><Suspense fallback={<LoadingState />}><Switch>
    <Route path="/overview" component={OverviewPage} />
    <Route path="/advertising" component={AdvertisingPage} />
    <Route path="/products" component={ProductsPage} />
    <Route path="/attention" component={AttentionPage} />
    <Route path="/media-plans" component={MediaPlansPage} />
    <Route path="/media-plans/:planId" component={MediaPlansPage} />
    <Route path="/external-media" component={ExternalMediaPage} />
    <Route path="/competitors" component={CompetitorsPage} />
    <Route path="/content" component={ContentPage} />
    <Route path="/assistant" component={AssistantPage} />
    <Route path="/report" component={ReportPage} />
    <Route path="/data" component={DataPage} />
    <Route path="/settings" component={SettingsPage} />
    <Route component={NotFound} />
  </Switch></Suspense></ErrorBoundary></Shell>;
}

function Router() {
  const { loading, signedIn, demo, sessionError, retrySession } = useSession();
  return <Suspense fallback={<Splash />}><Switch>
    <Route path="/">{sessionError && !demo ? <ErrorState error={sessionError} onRetry={retrySession} /> : loading ? <Splash /> : signedIn || demo ? <Redirect to="/overview" /> : <LandingPage />}</Route>
    <Route path="/invite/:token"><InvitePage /></Route>
    <Route path="/login">{signedIn ? <Redirect to={nextPath()} /> : <AuthPage mode="login" />}</Route>
    <Route path="/forgot-password">{signedIn ? <Redirect to="/overview" /> : <ForgotPasswordPage />}</Route>
    <Route path="/reset-password"><ResetPasswordPage /></Route>
    <Route path="/register">{signedIn ? <Redirect to={nextPath()} /> : <AuthPage mode="register" />}</Route>
    <Route><Gate><AppRoutes /></Gate></Route>
  </Switch></Suspense>;
}

/** The one toast region of the app, with its close button named in the current language. */
function Toasts({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return <ToastProvider closeLabel={t('toast.close')}>{children}</ToastProvider>;
}

/** The session, with a word to the person when their workspace is gone and another one opens instead. */
function Session({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const toast = useToast();
  const onWorkspaceLost = useCallback(() => { toast.info(t('workspace.changed'), { key: 'workspace-changed', testId: 'toast-workspace-changed' }); }, [toast, t]);
  return <SessionProvider onWorkspaceLost={onWorkspaceLost}>{children}</SessionProvider>;
}

function App() {
  return <QueryClientProvider client={queryClient}><I18nProvider><Toasts><Session><PeriodProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter></PeriodProvider></Session></Toasts></I18nProvider></QueryClientProvider>;
}

export default App;

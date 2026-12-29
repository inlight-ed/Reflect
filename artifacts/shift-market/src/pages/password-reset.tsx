import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import { ApiError, useRequestPasswordReset, useResetPassword } from '@workspace/api-client-react';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { Button, Card, InlineStatus, TextField } from '@/components/ui';
import { AuthShell } from '@/components/auth-shell';

function errorMessage(error: unknown, t: (key: string) => string) {
  if (error instanceof ApiError) {
    if (error.status === 429) return t('auth.error.RATE_LIMITED');
    const code = (error.data as { error?: string } | undefined)?.error;
    if (code) return t(`auth.error.${code}`);
  }
  return t('auth.error.generic');
}

/** "Forgot password": asks for the email and always answers the same way. */
export function ForgotPasswordPage() {
  const { t } = useI18n();
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    try {
      await request.mutateAsync({ data: { email: email.trim() } });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  if (sent) {
    return <AuthShell><Card padding="none" className="auth-card" data-testid="reset-sent">
      <MailCheck size={22} className="auth-icon" aria-hidden />
      <h1>{t('auth.reset.sent.title')}</h1>
      <p className="auth-lead">{t('auth.reset.sent.body')}</p>
      <Link href="/login" className="auth-switch">{t('auth.reset.back')}</Link>
    </Card></AuthShell>;
  }
  return <AuthShell>
    <Card as="form" padding="none" className="auth-card" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
      <h1>{t('auth.reset.title')}</h1>
      <p className="auth-lead">{t('auth.reset.lead')}</p>
      <TextField id="reset-email" label={t('auth.email')} type="email" required value={email} autoComplete="email" inputMode="email" onChange={(event) => setEmail(event.target.value)} data-testid="input-reset-email" />
      <InlineStatus tone="error">{error}</InlineStatus>
      <Button type="submit" className="auth-submit" pending={request.isPending} disabled={!email} data-testid="button-reset-request">{request.isPending ? t('auth.pending') : t('auth.reset.submit')}</Button>
      <Link href="/login" className="auth-switch">{t('auth.reset.back')}</Link>
    </Card>
  </AuthShell>;
}

/** Opened from the link in the email (or from the administrator): sets a new password and signs in. */
export function ResetPasswordPage() {
  const { t } = useI18n();
  const search = useSearch();
  const token = new URLSearchParams(search).get('token') ?? '';
  const { enteredWorkspace, leaveDemo } = useSession();
  const [, navigate] = useLocation();
  const reset = useResetPassword();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (password.length < 8) { setError(t('auth.error.WEAK_PASSWORD')); return; }
    try {
      await reset.mutateAsync({ data: { token, password } });
      leaveDemo();
      // Perhaps another person than before in this tab: their own workspace opens, with nothing cached.
      await enteredWorkspace(null);
      navigate('/overview');
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  if (!token) {
    return <AuthShell><Card padding="none" className="auth-card">
      <h1>{t('auth.newPassword.title')}</h1>
      <InlineStatus tone="error">{t('auth.error.INVALID_RESET_LINK')}</InlineStatus>
      <Link href="/forgot-password" className="auth-switch">{t('auth.reset.again')}</Link>
    </Card></AuthShell>;
  }
  return <AuthShell>
    <Card as="form" padding="none" className="auth-card" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
      <h1>{t('auth.newPassword.title')}</h1>
      <TextField id="new-password" label={t('auth.newPassword.label')} description={t('auth.password.hint')} type="password" required minLength={8} value={password} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} data-testid="input-new-password" />
      <InlineStatus tone="error" testId="reset-error">{error}</InlineStatus>
      <Button type="submit" className="auth-submit" pending={reset.isPending} disabled={!password} data-testid="button-reset-submit">{reset.isPending ? t('auth.pending') : t('auth.newPassword.submit')}</Button>
      {error && <Link href="/forgot-password" className="auth-switch">{t('auth.reset.again')}</Link>}
    </Card>
  </AuthShell>;
}

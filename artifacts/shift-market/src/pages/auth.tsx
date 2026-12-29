import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ApiError, useLoginAccount, useRegisterAccount } from '@workspace/api-client-react';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { nextPath } from '@/lib/next-path';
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

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useI18n();
  const { enteredWorkspace, leaveDemo } = useSession();
  const [, navigate] = useLocation();
  const login = useLoginAccount();
  const register = useRegisterAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const pending = login.isPending || register.isPending;
  const isRegister = mode === 'register';

  const submit = async () => {
    setError('');
    if (isRegister && password.length < 8) { setError(t('auth.error.WEAK_PASSWORD')); return; }
    try {
      if (isRegister) await register.mutateAsync({ data: { email: email.trim(), password, ...(name.trim() ? { name: name.trim() } : {}) } });
      else await login.mutateAsync({ data: { email: email.trim(), password } });
      leaveDemo();
      // Perhaps another person than before in this tab: their own workspace opens, with nothing cached.
      await enteredWorkspace(null);
      navigate(nextPath());
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  return (
    <AuthShell>
      <Card as="form" padding="none" className="auth-card" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
        <h1>{t(isRegister ? 'auth.register.title' : 'auth.login.title')}</h1>
        {isRegister && <TextField id="auth-name" label={t('auth.name')} value={name} maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />}
        <TextField id="auth-email" label={t('auth.email')} type="email" required value={email} autoComplete="email" inputMode="email" onChange={(event) => setEmail(event.target.value)} data-testid="input-email" />
        <TextField id="auth-password" label={t('auth.password')} description={isRegister ? t('auth.password.hint') : undefined} type="password" required minLength={isRegister ? 8 : 1} value={password} autoComplete={isRegister ? 'new-password' : 'current-password'} onChange={(event) => setPassword(event.target.value)} data-testid="input-password" />
        {!isRegister && <Link href="/forgot-password" className="auth-forgot" data-testid="link-forgot-password">{t('auth.forgot')}</Link>}
        <InlineStatus tone="error" testId="auth-error">{error}</InlineStatus>
        <Button type="submit" className="auth-submit" pending={pending} disabled={!email || !password} data-testid="button-auth-submit">{pending ? t('auth.pending') : t(isRegister ? 'auth.submit.register' : 'auth.submit.login')}</Button>
        <Link href={`${isRegister ? '/login' : '/register'}${window.location.search}`} className="auth-switch">{t(isRegister ? 'auth.switch.toLogin' : 'auth.switch.toRegister')}</Link>
      </Card>
    </AuthShell>
  );
}

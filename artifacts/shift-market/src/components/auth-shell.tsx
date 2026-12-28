import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'wouter';

/** The frame of the sign-in, sign-up, password and invite screens: the brand above one centred card. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <Link href="/" className="brand auth-brand"><span className="brand-mark"><ArrowUpRight size={15} /></span><span className="brand-name">Reflect</span></Link>
      {children}
    </div>
  );
}

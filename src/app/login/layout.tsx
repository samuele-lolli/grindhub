import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to GrindHub with Google to track your MTT poker sessions, bankroll ledger, and performance analytics.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}

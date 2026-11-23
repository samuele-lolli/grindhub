import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'GrindHub Terms of Service, 18+ age requirement, non-gambling accounting software disclaimer, and community conduct.',
};

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}

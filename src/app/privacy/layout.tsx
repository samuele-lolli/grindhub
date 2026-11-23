import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'GrindHub GDPR & ePrivacy Privacy Policy, technical cookie table, RLS security isolation, and data rights.',
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

/**
 * Validates that a post-login redirect target stays strictly on the same origin.
 * Blocks protocol-relative (`//evil.com`), backslash (`/\evil.com`), and external URLs.
 */
function sanitizeRedirectPath(rawNext: string | null, origin: string): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.includes('\\')) {
    return '/';
  }
  try {
    const target = new URL(rawNext, origin);
    if (target.origin !== origin) {
      return '/';
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/';
  }
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), requestUrl.origin);

  if (code) {
    const cookieStore = await cookies();
    const pendingHeaders: Record<string, string> = {};

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
            Object.assign(pendingHeaders, headers);
          },
        },
      }
    );

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const redirectResponse = NextResponse.redirect(new URL(next, requestUrl.origin));
      redirectResponse.headers.set('Cache-Control', 'no-store');
      Object.entries(pendingHeaders).forEach(([key, value]) => {
        redirectResponse.headers.set(key, value);
      });
      return redirectResponse;
    }
  }

  const errorRedirect = NextResponse.redirect(new URL('/login?error=auth_failed', requestUrl.origin));
  errorRedirect.headers.set('Cache-Control', 'no-store');
  return errorRedirect;
}

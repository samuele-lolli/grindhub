import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { checkRateLimit, getClientRateLimitKey } from '@/lib/rate-limit';
import { sanitizeRedirectPath } from '@/lib/request-security';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const rate = checkRateLimit(getClientRateLimitKey(request, 'auth-callback'), 30, 60_000);
  if (!rate.allowed) {
    const rateResponse = NextResponse.redirect(
      new URL('/login?error=auth_failed', requestUrl.origin),
    );
    rateResponse.headers.set('Cache-Control', 'no-store');
    rateResponse.headers.set('Retry-After', String(rate.retryAfterSec));
    return rateResponse;
  }

  const code = requestUrl.searchParams.get('code');
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), requestUrl.origin);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (code && supabaseUrl && supabaseAnonKey) {
    const cookieStore = await cookies();
    const pendingHeaders: Record<string, string> = {};

    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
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

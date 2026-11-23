import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

function jsonNoStore(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isAllowedOrigin(request: Request): boolean {
  const originHeader = request.headers.get('origin');
  const secFetchSite = request.headers.get('sec-fetch-site');

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  if (!originHeader) {
    return false;
  }

  const allowedOrigins = new Set<string>([new URL(request.url).origin]);
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (configuredSiteUrl) {
    try {
      allowedOrigins.add(new URL(configuredSiteUrl).origin);
    } catch {
      // Ignore malformed env var
    }
  }

  return allowedOrigins.has(originHeader);
}

export async function DELETE(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error('Missing Supabase env variables. Cannot delete user.');
      return jsonNoStore({ error: 'Server configuration error' }, 500);
    }

    const adminAuthClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const cookieStore = await cookies();
    const authHeader = request.headers.get('Authorization');

    let verifiedUserId: string | null = null;
    let activeAccessToken: string | null = null;

    if (authHeader !== null) {
      // Fail closed whenever an explicit Authorization header is supplied
      if (!authHeader.startsWith('Bearer ')) {
        return jsonNoStore({ error: 'Invalid Authorization header' }, 401);
      }
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        return jsonNoStore({ error: 'Missing bearer token' }, 401);
      }
      const {
        data: { user },
        error: userError,
      } = await adminAuthClient.auth.getUser(token);
      if (userError || !user) {
        return jsonNoStore({ error: 'Invalid or expired authentication token' }, 401);
      }
      verifiedUserId = user.id;
      activeAccessToken = token;
    } else {
      // Cookie-authenticated DELETE requires strict same-origin verification (CSRF defense-in-depth)
      if (!isAllowedOrigin(request)) {
        return jsonNoStore({ error: 'Forbidden cross-origin request' }, 403);
      }

      const ssrClient = createServerClient(supabaseUrl, anonKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
        },
      });
      const {
        data: { user },
        error: cookieUserError,
      } = await ssrClient.auth.getUser();
      if (cookieUserError || !user) {
        return jsonNoStore({ error: 'Invalid or expired authentication session' }, 401);
      }
      verifiedUserId = user.id;
      const {
        data: { session },
      } = await ssrClient.auth.getSession();
      activeAccessToken = session?.access_token ?? null;
    }

    // Revoke active refresh sessions globally before permanent user deletion
    if (activeAccessToken) {
      await adminAuthClient.auth.admin.signOut(activeAccessToken, 'global').catch(() => undefined);
    }

    const { error: deleteError } = await adminAuthClient.auth.admin.deleteUser(verifiedUserId);

    if (deleteError) {
      console.error('Failed to delete user via admin API:', deleteError);
      return jsonNoStore({ error: 'Failed to delete user account' }, 500);
    }

    const response = jsonNoStore({ success: true, message: 'User account deleted successfully' }, 200);

    // Purge all Supabase SSR auth cookies with explicit attributes
    const isProd = process.env.NODE_ENV === 'production';
    for (const cookie of cookieStore.getAll()) {
      if (cookie.name.startsWith('sb-')) {
        response.cookies.set(cookie.name, '', {
          path: '/',
          maxAge: 0,
          expires: new Date(0),
          sameSite: 'lax',
          secure: isProd,
        });
      }
    }

    return response;
  } catch (error) {
    console.error('Unexpected error during user deletion:', error);
    return jsonNoStore({ error: 'Internal server error' }, 500);
  }
}

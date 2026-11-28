// ============================================================
// GrindHub — Pure HTTP Origin & Redirect Security Helpers
// Shared by route handlers (`/api/user/delete`, `/auth/callback`) and unit tests.
// ============================================================

function expandLoopbackVariants(origin: string, targetSet: Set<string>): void {
  targetSet.add(origin);
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost') {
      const alt = new URL(origin);
      alt.hostname = '127.0.0.1';
      targetSet.add(alt.origin);
    } else if (parsed.hostname === '127.0.0.1') {
      const alt = new URL(origin);
      alt.hostname = 'localhost';
      targetSet.add(alt.origin);
    }
  } catch {
    // Ignore malformed origin strings
  }
}

/**
 * Verifies same-origin for cookie-authenticated mutating API requests (CSRF defense-in-depth).
 * Allows configured site origin, request URL origin, reverse-proxy `x-forwarded-host`,
 * and local `localhost` <-> `127.0.0.1` loopback equivalents on matching scheme+port.
 */
export function isAllowedOrigin(
  request: Request,
  configuredSiteUrl: string | undefined = process.env.NEXT_PUBLIC_SITE_URL,
): boolean {
  const originHeader = request.headers.get('origin');
  const secFetchSite = request.headers.get('sec-fetch-site');

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  if (!originHeader) {
    return false;
  }

  const allowedOrigins = new Set<string>();
  try {
    expandLoopbackVariants(new URL(request.url).origin, allowedOrigins);
  } catch {
    return false;
  }

  const forwardedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();
  const forwardedProto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    new URL(request.url).protocol.replace(':', '');

  if (forwardedHost && /^[a-z0-9.\-:\[\]]+$/i.test(forwardedHost)) {
    try {
      expandLoopbackVariants(`${forwardedProto}://${forwardedHost}`, allowedOrigins);
    } catch {
      // Ignore invalid host header
    }
  }

  if (configuredSiteUrl) {
    try {
      expandLoopbackVariants(new URL(configuredSiteUrl).origin, allowedOrigins);
    } catch {
      // Ignore malformed env var
    }
  }

  return allowedOrigins.has(originHeader);
}

/**
 * Sanitizes post-login `next` redirect paths to strictly remain on the same origin.
 * Blocks protocol-relative (`//evil.com`), backslash (`/\evil.com`), control chars, and external URLs.
 */
export function sanitizeRedirectPath(rawNext: string | null, origin: string): string {
  if (
    !rawNext ||
    !rawNext.startsWith('/') ||
    rawNext.startsWith('//') ||
    rawNext.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(rawNext)
  ) {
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

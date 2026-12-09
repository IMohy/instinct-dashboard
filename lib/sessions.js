import crypto from 'node:crypto';

// 12 hours, renewed on use. Thirty days with nothing the server could revoke meant
// a leaked cookie was a bearer token for a month, and changing the signing secret
// was the only way to end it.
export const SESSION_TTL_SECONDS = 12 * 3600;

export const CSRF_COOKIE = 'dash_csrf';
export const CSRF_HEADER = 'x-csrf-token';

// __Host- stops a sibling host on the same registrable domain from setting or
// shadowing the cookie, but browsers refuse the prefix over plain http, so the
// name follows the scheme the request arrived on.
export function sessionCookieName(secure) {
  return secure ? '__Host-dash_session' : 'dash_session';
}

export const SESSION_COOKIES = ['__Host-dash_session', 'dash_session'];

export function newSessionId() {
  return crypto.randomBytes(18).toString('base64url');
}

export function signSession(secret, id) {
  return crypto.createHmac('sha256', secret).update(id).digest('base64url');
}

export function csrfFor(secret, id) {
  return crypto.createHmac('sha256', secret).update(`csrf:${id}`).digest('base64url');
}

export function sessionLive(session, now = Date.now(), ttlSeconds = SESSION_TTL_SECONDS) {
  if (!session) return false;
  const last = Number(session.last_seen || session.created_at || 0);
  return last > 0 && now - last < ttlSeconds * 1000;
}

export function csrfOk(secret, id, headers) {
  const given = String((headers && headers[CSRF_HEADER]) || '');
  if (!given || !id) return false;
  const want = csrfFor(secret, id);
  if (given.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want));
}

// SameSite is evaluated on the registrable domain, so a page on another
// subdomain of the same site still sends the cookie; this is the check that
// notices. A request with no Origin at all is a non-browser client, which does
// not hold the session cookie, and the CSRF token is required either way.
export function sameOrigin(req) {
  const site = String((req.headers && req.headers['sec-fetch-site']) || '');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = String((req.headers && req.headers.origin) || '');
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host || '');
  } catch {
    return false;
  }
}

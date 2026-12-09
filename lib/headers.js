import crypto from 'node:crypto';

// The page builds most of the board with innerHTML, and the confirm button for a
// destructive command is a click, so the two things worth pinning down are where
// script may come from and who may frame the page. Google Fonts is the only third
// party the pages load.
export function cspFor(scriptHashes = []) {
  const script = ["'self'", ...scriptHashes.map((hash) => `'sha256-${hash}'`)].join(' ');
  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

// The pages carry a few inline scripts (theme before first paint, the login form).
// Hashing the exact bytes being served keeps script-src at 'self' instead of
// falling back to 'unsafe-inline', which would give the CSP back.
export function inlineScriptHashes(html) {
  const hashes = [];
  const re = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of String(html || '').matchAll(re)) {
    if (!match[1].trim()) continue;
    hashes.push(crypto.createHash('sha256').update(match[1]).digest('base64'));
  }
  return hashes;
}

export function applySecurityHeaders(res, { secure, scriptHashes = [] } = {}) {
  res.setHeader('content-security-policy', cspFor(scriptHashes));
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  if (secure) res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
}

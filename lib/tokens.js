import crypto from 'node:crypto';

// A token entry is `value`, or `value:<ISO date or epoch seconds>` so a token can
// expire, and the env var holds a comma separated list so one can be rotated
// without downtime: add the new token, deploy, drop the old one on the next deploy.
function parseWhen(text) {
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  // Date.parse is far too forgiving: it reads "00Z" as the year 2000, which would
  // silently retire a token whose entry ends in a time. Insist on a real date.
  if (!/^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(text)) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

// An ISO timestamp carries its own colons, so the split that counts is the one
// whose right hand side actually parses as a date or an epoch, not simply the last
// colon in the entry.
function splitExpiry(entry) {
  for (const idx of [entry.lastIndexOf(':'), entry.indexOf(':')]) {
    if (idx > 0) {
      const ms = parseWhen(entry.slice(idx + 1).trim());
      if (ms !== null) return { value: entry.slice(0, idx), expiresAt: ms };
    }
  }
  return { value: entry, expiresAt: null };
}

export function parseTokens(raw, now = Date.now()) {
  return String(raw || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map(splitExpiry)
    .filter((token) => token.value)
    .filter((token) => token.expiresAt === null || token.expiresAt > now);
}

// Comparing the sha256 of both sides keeps the comparison constant time whatever
// the length of what was sent, and matches how the session MAC is already checked.
export function tokenMatches(provided, tokens) {
  const value = String(provided || '');
  if (!value || !Array.isArray(tokens) || !tokens.length) return false;
  const digest = crypto.createHash('sha256').update(value).digest();
  return tokens.some((token) => {
    const known = crypto.createHash('sha256').update(String(token.value)).digest();
    return crypto.timingSafeEqual(digest, known);
  });
}

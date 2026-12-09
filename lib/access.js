// Demo mode serves the board with no password at all. An env var is exactly the
// thing that gets copied from a trial into a real deployment, so it must not be
// able to expose a real board on its own: it answers this machine only, unless
// the operator asks for it publicly with DEMO_PUBLIC=1.
export function isLoopback(address) {
  const addr = String(address || '').toLowerCase();
  if (!addr) return false;
  if (addr === '::1') return true;
  const v4 = addr.startsWith('::ffff:') ? addr.slice(7) : addr;
  // a socket address is always numeric; requiring the four octets keeps a name
  // that merely starts with "127." from counting as this machine
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return false;
  return v4.split('.')[0] === '127';
}

export function demoAllowed({ demo, demoPublic, localAddress }) {
  if (!demo) return false;
  if (demoPublic) return true;
  return isLoopback(localAddress);
}

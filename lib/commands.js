// Only the three built-in verbs skip the confirmation step. Everything else is a
// sentence an agent may act on, and a keyword list cannot decide that from free
// text: "purge the old caches" matched nothing and went straight through, while
// "please don't delete anything" matched and stopped.
export const BUILTIN_RE = /^(pause|resume)\s+\S+$|^refresh$/i;

export function needsConfirmation(text, destructiveRe) {
  const value = String(text || '').trim();
  if (!value) return true;
  if (!BUILTIN_RE.test(value)) return true;
  // a built-in verb still stops if the text carries a destructive word, so the
  // deny list stays as an extra trigger rather than the only one
  return Boolean(destructiveRe && destructiveRe.test(value));
}

// The click confirms the text that will run, not a row that may have changed
// under it, so the confirm request has to carry that text back.
export function confirmEchoOk(command, body) {
  if (!command) return false;
  return String(body?.text ?? '') === String(command.text ?? '');
}

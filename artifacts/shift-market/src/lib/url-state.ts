/**
 * A pick that changes what the whole screen shows lives in the address (interaction patterns §3, §11).
 * These helpers read and write one query parameter and keep every other one as it was.
 */

/** The value of `key` in a query string (with or without the leading "?"); empty or missing gives undefined. */
export function readParam(search: string, key: string): string | undefined {
  const value = new URLSearchParams(search).get(key)?.trim();
  return value ? value : undefined;
}

/** The query string with `key` set to `value`, or removed when `value` is empty. Other parameters keep their order. Returns "" or "?…". */
export function withParam(search: string, key: string, value: string | undefined): string {
  const params = new URLSearchParams(search);
  if (value) params.set(key, value); else params.delete(key);
  const next = params.toString();
  return next ? `?${next}` : '';
}

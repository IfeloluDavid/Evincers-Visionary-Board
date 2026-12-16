/**
 * When a signed-out person opens a link such as /vote or /grants, remember it so they land on that page after signing
 * in or creating their account, instead of on the home page. Only same-site paths are accepted.
 */
const KEY = 'vb-return-to';

export function rememberReturnTo(path: string): void {
  try {
    if (path !== '/' && !path.startsWith('/login')) sessionStorage.setItem(KEY, path);
  } catch {
    /* private mode: they simply land on the home page */
  }
}

export function readReturnTo(): string {
  try {
    const v = sessionStorage.getItem(KEY);
    if (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/login')) return v;
  } catch {
    /* ignore */
  }
  return '/';
}

export function clearReturnTo(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Pages that wear the Dinner & Awards look (black and gold). */
export const DINNER_PATHS = /^\/(events|vote|grants|ticket)(\/|$)/;

/** Everything that belongs to the event, including the administrators' screens: it gets the event's name and menu. */
export const EVENT_AREA = /^\/(events|vote|grants|ticket|admin)(\/|$)/;

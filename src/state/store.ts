/** Browser storage that may be forbidden, full or empty. The page works the same without it. */
export const PREFIX = 'slow-fade:';

export function read(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}
/** Is there a store at all? */
export function stored(): boolean {
  try {
    return typeof localStorage.length === 'number';
  } catch {
    return false;
  }
}
export function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, value);
  } catch {
    // a closed store only means the marks last until the tab does
  }
}
export function readJson(key: string): unknown {
  try {
    return JSON.parse(read(key) ?? 'null') as unknown;
  } catch {
    return null;
  }
}
/** What is being typed is kept until the tab is closed, and nowhere else. */
export function draft(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return sessionStorage.getItem(PREFIX + key);
    if (value === null) sessionStorage.removeItem(PREFIX + key);
    else sessionStorage.setItem(PREFIX + key, value);
  } catch {
    // then it lives as long as the page
  }
  return null;
}
/** True once per tab: the loom does not weave the same cloth twice. */
export function firstTime(key: string): boolean {
  try {
    if (sessionStorage.getItem(PREFIX + key)) return false;
    sessionStorage.setItem(PREFIX + key, '1');
  } catch {
    // without storage every page load is the first one
  }
  return true;
}

import { type Content, en } from './en';
import { ru } from './ru';

/** The language can change without leaving the page, so it is always asked for, never kept. */
export const words = (): Content => (document.documentElement.lang === 'ru' ? ru : en);

const listeners = new Set<() => void>();
export const onLanguage = (fn: () => void): void => {
  listeners.add(fn);
};
const own = new Set<() => void>();
/** Told after every single label: texts that are not in the page as it was written are put back before it has turned. */
export const onLabel = (fn: () => void): void => {
  own.add(fn);
};
export const tellLabel = (): void => {
  for (const fn of own) fn();
};
export const tellLanguage = (): void => {
  for (const fn of listeners) fn();
};

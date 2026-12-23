import { type Content, en } from './en';
import { ru } from './ru';

/** The language can change without leaving the page, so it is always asked for, never kept. */
export const words = (): Content => (document.documentElement.lang === 'ru' ? ru : en);

const listeners = new Set<() => void>();
export const onLanguage = (fn: () => void): void => {
  listeners.add(fn);
};
export const tellLanguage = (): void => {
  for (const fn of listeners) fn();
};

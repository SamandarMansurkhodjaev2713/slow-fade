export const isMail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** Puts an error next to its field, or takes it away. */
export function say(input: HTMLInputElement, error: string): void {
  const box = document.getElementById(input.getAttribute('aria-describedby') ?? '');
  if (box) box.textContent = error;
  if (error) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

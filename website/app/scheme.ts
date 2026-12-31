import { Model } from '@expressive/mvc';

/** Whether the page is dark, however that was settled. */
export class Scheme extends Model {
  dark = false;

  protected new() {
    this.get(() => {
      const root = document.documentElement;
      const system = matchMedia('(prefers-color-scheme: dark)');
      const observer = new MutationObserver(() => this.read());

      observer.observe(root, { attributeFilter: ['style'] });
      system.addEventListener('change', this.read);
      this.read();

      return () => {
        observer.disconnect();
        system.removeEventListener('change', this.read);
      };
    });
  }

  read() {
    const scheme = getComputedStyle(document.documentElement).colorScheme;

    this.dark =
      scheme == 'dark' ||
      (scheme.includes('dark') &&
        matchMedia('(prefers-color-scheme: dark)').matches);
  }

  /** As the page's `ThemeToggle` does. */
  toggle() {
    const picked = this.dark ? 'light' : 'dark';

    document.documentElement.style.colorScheme = picked;
    this.dark = !this.dark;

    try {
      localStorage.setItem('theme', picked);
    } catch {}
  }
}

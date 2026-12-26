import { style } from './theme';

/** Set before the page paints: the scheme picked, else the system's where the site sets none. */
export const RESTORE = `(() => {
  const root = document.documentElement;
  let picked;
  try { picked = localStorage.getItem("theme"); } catch {}
  if (picked == "light" || picked == "dark") root.style.colorScheme = picked;
  else if (getComputedStyle(root).colorScheme == "normal") root.style.colorScheme = "light dark";
})()`;

function toggle() {
  const root = document.documentElement;
  const scheme = getComputedStyle(root).colorScheme;
  const dark =
    scheme == 'dark' ||
    (scheme.includes('dark') &&
      matchMedia('(prefers-color-scheme: dark)').matches);
  const picked = dark ? 'light' : 'dark';

  root.style.colorScheme = picked;

  try {
    localStorage.setItem('theme', picked);
  } catch {}
}

/**
 * Switches the page between light and dark - its `color-scheme`, remembered in `localStorage` as `theme`.
 *
 * Until it is used, the page follows its own `color-scheme`, or the system's if it sets none.
 */
export function ThemeToggle() {
  return (
    <>
      <script innerHTML={RESTORE} />
      <button
        type="button"
        aria-label="Switch between light and dark"
        onClick={toggle}>
        <svg
          viewBox="0 0 24 24"
          width={18}
          height={18}
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true">
          <g _light>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 3v1M12 20v1M3 12h1M20 12h1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7" />
          </g>
          <path
            d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"
            _night
          />
        </svg>
      </button>
    </>
  );
}

style(ThemeToggle, ($) => ({
  _button: {
    bare: true,
    display: 'grid',
    placeItems: 'center',
    flex: 'none',
    width: 32,
    height: 32,
    borderRadius: 8,
    color: $.soft,
    ':hover': { color: $.ink, background: $.fill }
  },
  _light: { stroke: 'light-dark(currentColor, transparent)' },
  _night: { stroke: 'light-dark(transparent, currentColor)' }
}));

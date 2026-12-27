import { Model } from '@expressive/mvc';

import { Icon } from './Icon';
import { style } from './style';

type Mode = 'system' | 'light' | 'dark';

const KEY = 'expressive-examples-theme';
const next: Record<Mode, Mode> = {
  system: 'light',
  light: 'dark',
  dark: 'system'
};

export default class Theme extends Model {
  mode: Mode;

  constructor(...args: Model.Args) {
    super(args, () => {
      this.apply(document.documentElement);
    });

    let saved: string | null = null;

    try {
      saved = localStorage.getItem(KEY);
    } catch {}

    this.mode = (saved as Mode) || 'system';
  }

  toggle() {
    const now = (this.mode = next[this.mode]);
    this.apply(document.documentElement);

    try {
      localStorage.setItem(KEY, now);
    } catch {}
  }

  apply(root?: HTMLElement | null) {
    if (!root) return;

    const { mode } = this;

    if (mode === 'system') delete root.dataset.theme;
    else root.dataset.theme = mode;

    root.style.colorScheme = mode === 'system' ? 'light dark' : mode;
  }
}

export function Toggle() {
  const { mode, toggle } = Theme.get();

  return (
    <button
      type="button"
      aria-label={`Switch to ${next[mode]} theme`}
      title={`Theme: ${mode}`}
      onClick={toggle}>
      <Icon of={mode} />
    </button>
  );
}

style(Toggle, ($) => ({
  flex: 'none',
  display: 'flex',
  padding: '7px var(--s3)',
  color: $.soft,
  edge: true,
  ':hover': { color: $.fg, background: $.hover }
}));

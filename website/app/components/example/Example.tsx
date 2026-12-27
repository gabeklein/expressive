import { Component, Model, set } from '@expressive/mvc';
import { Layout } from '@expressive/ui';
import { Columns2, ExternalLink, PanelLeftOpen, RotateCw, Rows2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { EXAMPLE_LABELS, examples } from '@/routes/examples/loader';

import CodeLabel from '../CodeLabel';
import { openInCodeSandbox } from './codesandbox';
import Frame from './Frame';
import Source from './Source';

export default class Example extends Component {
  name = '';
  navigationOpen = false;
  onOpenNavigation?: () => void = undefined;

  mode: 'preview' | 'code' = 'preview';
  file = '';
  runs = 0;
  stacked = false;
  media = new MediaQuery({ query: '(max-width: 639px)' });

  get files() {
    return Object.keys(examples[this.name]).sort(
      (a, b) => Number(a.endsWith('.css')) - Number(b.endsWith('.css'))
    );
  }

  get narrow() {
    return this.media.matches;
  }

  // Below the breakpoint the panels can't fit side by side; show one at a time.
  get showSource() {
    return !this.narrow || this.mode === 'code';
  }

  get showPreview() {
    return !this.narrow || this.mode === 'preview';
  }

  onSelect(mode: typeof this.mode) {
    this.mode = mode;
  }

  toggleSplit() {
    this.stacked = !this.stacked;
  }

  render() {
    const { name, narrow, runs, showPreview, stacked } = this;

    return (
      <div className="h-full min-h-0 max-sm:*:flex! max-sm:*:flex-col max-sm:*:gap-2 max-sm:[&_[role=separator]]:hidden [--ui-accent:var(--accent)] [--ui-highlight:var(--accent-light)]">
        <Layout min={120} direction={stacked ? 'column' : 'row'}>
          <SourcePanel />
          <div className={`${PANEL} flex-1`} style={{ display: showPreview ? undefined : 'none' }}>
            <Frame key={runs} name={name} />
            <Actions />
            {!narrow && <SplitSwitcher />}
          </div>
        </Layout>
      </div>
    );
  }
}

const PANEL =
  'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-fd-border bg-fd-background';

function SourcePanel() {
  const { file, files, is, name, narrow, showSource } = Example.get();
  const active = file || files[0];

  return (
    <div className={PANEL} style={{ flex: showSource ? '1' : 'none' }}>
      <div className="flex h-10 shrink-0 items-center border-b border-fd-border pr-1">
        <NavigationButton />
        <div className="flex h-full min-w-0 flex-1 overflow-x-auto px-2 [scrollbar-width:none]">
          {showSource &&
            files.map((path) => (
              <button
                key={path}
                type="button"
                aria-pressed={path === active}
                className="shrink-0 cursor-pointer px-3 text-sm text-fd-muted-foreground hover:text-fd-foreground focus-visible:outline-1 focus-visible:outline-offset-[-2px] focus-visible:outline-fd-ring aria-pressed:font-semibold aria-pressed:text-(--accent)"
                onClick={() => (is.file = path)}>
                {path}
              </button>
            ))}
        </div>
        {narrow && <Switcher />}
      </div>
      {showSource && <Source key={active} name={name} file={active} />}
    </div>
  );
}

function NavigationButton() {
  const { name, navigationOpen, onOpenNavigation } = Example.get();
  const label = EXAMPLE_LABELS[name];

  if (onOpenNavigation && !navigationOpen)
    return (
      <button
        type="button"
        aria-label={`Open examples navigation for ${label.replace(/`/g, '')}`}
        className="flex max-w-56 shrink-0 cursor-pointer items-center gap-1.5 pr-2 pl-3 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground"
        onClick={onOpenNavigation}>
        <PanelLeftOpen className="size-4 shrink-0" />
        <span className="truncate">
          <CodeLabel label={label} />
        </span>
      </button>
    );
}

function Actions() {
  const { is, name } = Example.get();

  return (
    <div className="absolute right-2 bottom-2 flex gap-1">
      <Action label="Restart example" onClick={() => is.runs++}>
        <RotateCw className="size-4" />
      </Action>
      <Action label="Open in CodeSandbox" onClick={() => openInCodeSandbox(name)}>
        <ExternalLink className="size-4" />
      </Action>
    </div>
  );
}

function Action({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex size-8 cursor-pointer items-center justify-center rounded-md border border-fd-border bg-fd-background text-fd-muted-foreground shadow-sm hover:text-fd-foreground"
      onClick={onClick}>
      {children}
    </button>
  );
}

function SplitSwitcher() {
  const { stacked, toggleSplit } = Example.get();
  const label = stacked ? 'Split panels vertically' : 'Split panels horizontally';

  return (
    <div className="absolute top-2 right-2 flex rounded-md border border-fd-border bg-fd-background p-0.5 shadow-sm">
      <button
        type="button"
        aria-label={label}
        title={label}
        className="flex size-9 cursor-pointer items-center justify-center rounded border-none bg-transparent text-fd-muted-foreground hover:bg-fd-muted hover:text-fd-foreground"
        onClick={toggleSplit}>
        {stacked ? <Columns2 className="size-4" /> : <Rows2 className="size-4" />}
      </button>
    </div>
  );
}

function Switcher() {
  const { mode, onSelect } = Example.get();
  const button =
    'px-2.5 py-1 text-xs rounded border-none bg-transparent text-fd-muted-foreground cursor-pointer aria-pressed:bg-fd-muted aria-pressed:text-fd-foreground';

  return (
    <div role="group" aria-label="Panel" className="flex shrink-0 gap-0.5">
      <button
        type="button"
        className={button}
        aria-pressed={mode === 'code'}
        onClick={() => onSelect('code')}>
        Code
      </button>
      <button
        type="button"
        className={button}
        aria-pressed={mode === 'preview'}
        onClick={() => onSelect('preview')}>
        Preview
      </button>
    </div>
  );
}

class MediaQuery extends Model {
  matches = false;

  query = set('', (value) => {
    const media = window.matchMedia(value);
    const update = () => (this.matches = media.matches);

    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  });
}

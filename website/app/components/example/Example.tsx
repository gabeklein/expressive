import { Component, Model, ref, set } from '@expressive/mvc';
import { Columns2, ExternalLink, PanelLeftOpen, RotateCw, Rows2 } from 'lucide-react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';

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
  ratio = 50;
  dragging = false;
  media = new MediaQuery({ query: '(max-width: 639px)' });

  layout = ref<HTMLDivElement>((el) => {
    // Hold Ctrl and two-finger swipe to nudge split
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.ratio = Math.min(80, Math.max(20, this.ratio - delta * 0.05));
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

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

  onSelect(is: typeof this.mode) {
    this.mode = is;
  }

  toggleSplit() {
    this.stacked = !this.stacked;
  }

  grab(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;

    event.preventDefault();
    const rect = event.currentTarget.parentElement!.getBoundingClientRect();
    const pointerId = event.pointerId;

    this.dragging = true;

    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      const pct = this.stacked
        ? ((e.clientY - rect.top) / rect.height) * 100
        : ((e.clientX - rect.left) / rect.width) * 100;
      this.ratio = Math.min(80, Math.max(20, pct));
    };
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      this.dragging = false;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };

    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }

  adjust(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 2;

    const decrease = this.stacked ? 'ArrowUp' : 'ArrowLeft';
    const increase = this.stacked ? 'ArrowDown' : 'ArrowRight';

    if (event.key === decrease) this.ratio = Math.max(20, this.ratio - step);
    else if (event.key === increase)
      this.ratio = Math.min(80, this.ratio + step);
    else if (event.key === 'Home') this.ratio = 20;
    else if (event.key === 'End') this.ratio = 80;
    else return;

    event.preventDefault();
  }

  render() {
    const { layout, name, narrow, runs, showPreview, stacked } = this;

    return (
      <div
        ref={layout}
        style={{ flexDirection: narrow || stacked ? 'column' : 'row' }}
        className="relative flex h-full min-h-0 overflow-hidden rounded-lg border border-fd-border bg-fd-background">
        <Editor />
        {!narrow && <Divider />}
        <div
          className="relative min-h-0 min-w-0 flex-1"
          style={{ display: showPreview ? undefined : 'none' }}>
          <Frame key={runs} name={name} />
          <Actions />
        </div>
        {!narrow && <SplitSwitcher />}
      </div>
    );
  }
}

function Editor() {
  const { file, files, is, mode, name, narrow, onSelect, ratio, showSource } = Example.get();
  const active = file || files[0];

  return (
    <div
      className="flex min-h-0 min-w-0 flex-col"
      style={{ flex: !narrow ? `0 0 ${ratio}%` : showSource ? '1' : 'none' }}>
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
        {narrow && <Switcher panel={mode} onSelect={onSelect} />}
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

function Divider() {
  const { adjust, dragging, grab, ratio, stacked } = Example.get();

  return (
    <div
      role="separator"
      aria-label="Resize source and preview panels"
      aria-orientation={stacked ? 'horizontal' : 'vertical'}
      aria-valuemin={20}
      aria-valuemax={80}
      aria-valuenow={Math.round(ratio)}
      tabIndex={0}
      className={`group relative z-10 shrink-0 touch-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-fd-ring ${
        stacked
          ? '-my-4 h-11 w-full cursor-row-resize'
          : '-mx-4 h-full w-11 cursor-col-resize'
      }`}
      onPointerDown={grab}
      onKeyDown={adjust}>
      <span
        className={`pointer-events-none absolute bg-fd-border transition-colors group-hover:bg-fd-primary group-focus-visible:bg-fd-primary ${
          stacked
            ? 'inset-x-0 top-1/2 h-px -translate-y-1/2'
            : 'inset-y-0 left-1/2 w-px -translate-x-1/2'
        }`}
      />
      <span
        className={`pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 rounded-full border border-fd-border bg-fd-background shadow-sm transition-colors group-hover:border-fd-primary group-focus-visible:border-fd-primary ${
          stacked ? 'h-1.5 w-12' : 'h-12 w-1.5'
        }`}
      />
      {dragging && (
        <div
          className={`fixed inset-0 z-50 ${
            stacked ? 'cursor-row-resize' : 'cursor-col-resize'
          }`}
        />
      )}
    </div>
  );
}

function SplitSwitcher() {
  const { ratio, stacked, toggleSplit } = Example.get();
  const label = stacked ? 'Split panels vertically' : 'Split panels horizontally';

  return (
    <div
      className="absolute right-2 z-20 flex rounded-md border border-fd-border bg-fd-background p-0.5 shadow-sm"
      style={{ top: stacked ? `calc(${ratio}% + 1.25rem)` : '0.5rem' }}>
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

function Switcher({
  panel,
  onSelect,
}: {
  panel: 'preview' | 'code';
  onSelect: (v: 'preview' | 'code') => void;
}) {
  const button =
    'px-2.5 py-1 text-xs rounded border-none bg-transparent text-fd-muted-foreground cursor-pointer aria-pressed:bg-fd-muted aria-pressed:text-fd-foreground';

  return (
    <div className="flex shrink-0 gap-0.5">
      <button
        className={button}
        aria-pressed={panel === 'code'}
        onClick={() => onSelect('code')}>
        Code
      </button>
      <button
        className={button}
        aria-pressed={panel === 'preview'}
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

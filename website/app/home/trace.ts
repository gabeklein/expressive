import { Model, ref } from '@expressive/mvc';

/** After so many milliseconds: a mark to flash, or something to do. */
export type Step = [delay: number, step?: string | (() => void)];

const FLASH = {
  color: 'white',
  backgroundColor: '#4285f4',
  boxShadow: '0 0 0 2px color-mix(in oklab, #4285f4 65%, transparent)'
};

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows what a snippet does as it is used, through the marks in its source. */
export class Trace extends Model {
  root = ref<HTMLElement>();
  private run = 0;

  protected new() {
    return () => {
      this.run++;
    };
  }

  /** One step after another, until another run begins. */
  async play(steps: Step[]) {
    const run = ++this.run;

    for (const [delay, step] of steps) {
      if (delay && !still())
        await new Promise((done) => setTimeout(done, delay));
      if (run != this.run) return;
      if (typeof step == 'function') step();
      else if (step) this.flash(step);
    }
  }

  /** Replaces the text of a mark. */
  write(mark: string, text: string) {
    for (const element of this.marked(mark)) {
      const tokens = element.querySelectorAll('span');

      (tokens[tokens.length - 1] ?? element).textContent = text;
      element.dataset.written = '';
    }
  }

  private flash(mark: string) {
    if (still()) return;

    for (const element of this.marked(mark))
      element.animate([FLASH, { ...FLASH, offset: 0.35 }, {}], {
        duration: 240,
        easing: 'ease-out'
      });
  }

  private marked(name: string) {
    return this.root.current!.querySelectorAll<HTMLElement>(
      `[data-mark="${name}"]`
    );
  }
}

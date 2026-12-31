import { Component, ref } from '@expressive/mvc';

import { Scheme } from '../scheme';
import { rest } from './rest';
import { style } from './style';

const COLOR = '#7864f7';
/** Of a dot 3px in radius under a 4px blur, which is drawn in place of a filter. */
const SPREAD = 4.27;
const PEAK = 0.245;
/** The same of a line, as strokes laid over each other: width and strength. */
const STROKES = [
  [14, 0.012],
  [9, 0.017],
  [4, 0.016]
];
/** Pixels of the page to one of the canvas, which has no detail to lose. */
const COARSE = 2;
/** Pixels per second. */
const SPEED = 6;
/** Seconds one lasts, at most. */
const LIFE = 20;
/** Milliseconds between frames, at least: too slow a drift to need more. */
const PACE = 30;
/** Two this far apart are joined by a line. */
const [NEAR, FAR] = [140, 150];
/** Seconds until it winds down, so an idle tab stops drawing. */
const TIRED = 5 * 60;

/** Particles drifting behind the page, held still while it scrolls. */
export class Background extends Component {
  scheme = new Scheme();
  canvas = ref<HTMLCanvasElement>((canvas) => {
    const field = new Field(canvas, this.scheme);

    return () => field.stop();
  });

  render() {
    return <canvas ref={this.canvas} aria-hidden="true" />;
  }
}

style(Background, {
  position: 'fixed',
  inset: 0,
  zIndex: -1,
  width: '100vw',
  height: '100vh'
});

class Field {
  width = 0;
  height = 0;
  frame = 0;
  /** Seconds since it was last woken. */
  drawn = 0;
  damper = 1;
  /** When it last drew. */
  last = 0;
  dot = dot();
  particles: Particle[] = [];
  context: CanvasRenderingContext2D;
  /** Takes back everything it listens to. */
  private quit = new AbortController();

  constructor(
    private canvas: HTMLCanvasElement,
    private scheme: Scheme
  ) {
    const { signal } = this.quit;
    const options = { signal, passive: true };
    const wake = () => {
      this.drawn = 0;
      this.damper = 1;
      this.run();
    };

    this.context = canvas.getContext('2d')!;

    addEventListener('resize', () => this.fit(), options);
    addEventListener('blur', () => this.run(), options);
    addEventListener('focus', () => this.run(), options);
    addEventListener(
      'scroll',
      () => cancelAnimationFrame(this.frame),
      options
    );
    signal.addEventListener('abort', rest(wake));
    addEventListener('pointerdown', wake, options);
    addEventListener('keydown', wake, options);
    document.addEventListener('visibilitychange', () => this.run(), options);

    this.fit();
    this.run();
  }

  /** How strongly particles and lines show. */
  get strength() {
    const narrow = this.width <= 640;

    if (this.scheme.dark) return narrow ? [0.4, 0.25] : [1, 1];

    return narrow ? [0.25, 0.15] : [0.55, 0.45];
  }

  stop() {
    this.quit.abort();
    cancelAnimationFrame(this.frame);
  }

  private fit() {
    const { canvas, particles } = this;

    this.width = innerWidth;
    this.height = innerHeight;
    canvas.width = Math.ceil(this.width / COARSE);
    canvas.height = Math.ceil(this.height / COARSE);

    const count = Math.round((100 * this.width * this.height) / (1440 * 900));

    particles.length = Math.min(particles.length, 100, Math.max(16, count));
    while (particles.length < Math.min(100, Math.max(16, count)))
      particles.push(new Particle(this));

    this.draw();
  }

  private run() {
    cancelAnimationFrame(this.frame);

    if (document.hidden || !document.hasFocus() || this.damper < 0.02) return;

    this.frame = requestAnimationFrame((now) => {
      const since = now - this.last;

      if (since >= PACE) {
        const seconds = Math.min(since, 100) / 1000;

        this.last = now;
        this.drawn += seconds;
        if (this.drawn > TIRED) this.damper *= 0.74 ** seconds;

        this.particles = this.particles.map((particle) =>
          particle.life > 0 ? particle.move(seconds) : new Particle(this)
        );
        this.draw();
      }

      this.run();
    });
  }

  private draw() {
    const { canvas, context, dot, particles, strength } = this;
    const [dots, lines] = strength;
    const size = dot.width;

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.scale(1 / COARSE, 1 / COARSE);
    context.strokeStyle = COLOR;
    context.globalAlpha = dots;

    for (const { x, y } of particles)
      context.drawImage(dot, x - size / 2, y - size / 2);

    particles.forEach((from, i) => {
      for (let j = i + 1; j < particles.length; j++) {
        const to = particles[j];
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const close = Math.min(FAR - length, length - NEAR) / 10;

        if (close <= 0) continue;

        const fresh = (Math.min(from.life, to.life) * 60) / 500;
        const shown = Math.min(1, close, fresh) * lines;

        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);

        for (const [width, strength] of STROKES) {
          context.lineWidth = width;
          context.globalAlpha = shown * strength;
          context.stroke();
        }
      }
    });
  }
}

/** One particle, already blurred. */
function dot() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const reach = Math.ceil(SPREAD * 3);
  const glow = context.createRadialGradient(reach, reach, 0, reach, reach, reach);

  for (let at = 0; at <= 1; at += 0.125) {
    const strength = at < 1 ? PEAK * Math.exp(-((at * 3) ** 2) / 2) : 0;

    glow.addColorStop(at, `rgb(120 100 247 / ${strength})`);
  }

  canvas.width = canvas.height = reach * 2;
  context.fillStyle = glow;
  context.fillRect(0, 0, reach * 2, reach * 2);

  return canvas;
}

class Particle {
  x: number;
  y: number;
  life = Math.random() * LIFE;
  direction = Math.random() * Math.PI * 2;

  constructor(private field: Field) {
    this.x = Math.random() * field.width;
    this.y = Math.random() * field.height;
  }

  move(seconds: number) {
    const { damper, height, width } = this.field;
    const by = seconds * damper;

    this.x += Math.cos(this.direction) * SPEED * by;
    this.y += Math.sin(this.direction) * SPEED * by;
    this.life -= by;

    if (this.x < 0 || this.x > width) this.direction = Math.PI - this.direction;
    if (this.y < 0 || this.y > height) this.direction = -this.direction;

    return this;
  }
}

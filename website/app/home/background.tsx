import { Component, ref } from '@expressive/mvc';

import { Scheme } from '../scheme';
import { style } from './style';

const COLOR = '#7864f7';
const RADIUS = 3;
const SPEED = 0.1;
/** Seconds one lasts, at most. */
const LIFE = 20;
/** Two this far apart are joined by a line. */
const [NEAR, FAR] = [140, 150];
/** Frames until it winds down, so an idle tab stops drawing: about 5 minutes. */
const TIRED = 5 * 60 * 60;

/** Particles drifting behind the page. */
export class Background extends Component {
  color = COLOR;
  scheme = new Scheme();
  canvas = ref<HTMLCanvasElement>((canvas) => {
    const field = new Field(canvas, this.scheme, this.color);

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
  height: '100vh',
  filter: 'blur(4px)'
});

class Field {
  width = 0;
  height = 0;
  frame = 0;
  drawn = 0;
  damper = 1;
  particles: Particle[] = [];
  context: CanvasRenderingContext2D;
  /** Takes back everything it listens to. */
  private quit = new AbortController();

  constructor(
    private canvas: HTMLCanvasElement,
    private scheme: Scheme,
    private color: string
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
    addEventListener('scroll', wake, options);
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

    canvas.width = this.width = innerWidth;
    canvas.height = this.height = innerHeight;

    const count = Math.round((100 * this.width * this.height) / (1440 * 900));

    particles.length = Math.min(particles.length, 100, Math.max(16, count));
    while (particles.length < Math.min(100, Math.max(16, count)))
      particles.push(new Particle(this));

    this.draw();
  }

  private run() {
    cancelAnimationFrame(this.frame);

    if (document.hidden || !document.hasFocus() || this.damper < 0.02) return;

    this.frame = requestAnimationFrame(() => {
      if (++this.drawn > TIRED) this.damper *= 0.995;

      this.particles = this.particles.map((particle) =>
        particle.life > 0 ? particle.move() : new Particle(this)
      );
      this.draw();
      this.run();
    });
  }

  private draw() {
    const { context, height, particles, strength, width } = this;
    const [dots, lines] = strength;

    context.clearRect(0, 0, width, height);
    context.fillStyle = context.strokeStyle = this.color;
    context.lineWidth = 0.5;
    context.globalAlpha = dots;

    for (const { x, y } of particles) {
      context.beginPath();
      context.arc(x, y, RADIUS, 0, Math.PI * 2);
      context.fill();
    }

    particles.forEach((from, i) => {
      for (const to of particles.slice(i + 1)) {
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const close = Math.min(FAR - length, length - NEAR) / 10;

        if (close <= 0) continue;

        const fresh = Math.min(from.life, to.life) / 500;

        context.globalAlpha = Math.min(1, close, fresh) * lines;
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.stroke();
      }
    });
  }
}

class Particle {
  x: number;
  y: number;
  life = Math.random() * LIFE * 60;
  direction = Math.random() * Math.PI * 2;

  constructor(private field: Field) {
    this.x = Math.random() * field.width;
    this.y = Math.random() * field.height;
  }

  move() {
    const { damper, height, width } = this.field;

    this.x += Math.cos(this.direction) * SPEED * damper;
    this.y += Math.sin(this.direction) * SPEED * damper;
    this.life -= damper;

    if (this.x < 0 || this.x > width) this.direction = Math.PI - this.direction;
    if (this.y < 0 || this.y > height) this.direction = -this.direction;

    return this;
  }
}

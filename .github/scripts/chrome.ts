import { createServer } from 'node:net';

export const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const running = new Set<ReturnType<typeof Bun.spawn>>();

export class Browser {
  static kill() {
    for (const proc of running) proc.kill(9);
  }

  private ws!: WebSocket;
  private id = 0;
  private pending = new Map<number, (value: any) => void>();
  private proc!: ReturnType<typeof Bun.spawn>;
  private stuck?: Error;
  errors: string[] = [];
  warnings: string[] = [];

  async open(url: string, profile: string) {
    const targets = await this.launch(profile).catch(() => this.launch(profile));

    this.ws = new WebSocket(targets.webSocketDebuggerUrl);
    await within('DevTools socket open', new Promise((ready, fail) => {
      this.ws.onopen = ready;
      this.ws.onclose = () => fail(new Error('DevTools socket closed before it opened'));
    }));
    this.ws.onmessage = (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id) this.pending.get(message.id)?.(message);
      else if (message.method == 'Runtime.consoleAPICalled' && message.params.type == 'warning')
        this.warnings.push(message.params.args.map((arg: any) => arg.value ?? arg.description).join(' '));
      else if (message.method == 'Runtime.consoleAPICalled' && message.params.type == 'error')
        this.errors.push(message.params.args.map((arg: any) => arg.value ?? arg.description).join(' '));
      else if (message.method == 'Runtime.exceptionThrown')
        this.errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    };

    await this.send('Runtime.enable');
    await this.send('Page.navigate', { url });
  }

  private async launch(profile: string) {
    const port = await new Promise<number>((done) => {
      const server = createServer().listen(0, () => {
        const { port } = server.address() as { port: number };
        server.close(() => done(port));
      });
    });

    this.proc = Bun.spawn([
      CHROME, '--headless=new', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`, 'about:blank'
    ], { stdout: 'ignore', stderr: 'ignore' });

    const proc = this.proc;
    running.add(proc);
    proc.exited.then(() => running.delete(proc));

    try {
      return await until(async () => {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        return list.find((target: any) => target.type == 'page');
      }, 15000);
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  send(method: string, params = {}) {
    return new Promise<any>((done, fail) => {
      if (this.stuck) return fail(this.stuck);
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        fail(this.stuck = new Error(`${method} got no reply in 15s - the page may be stuck`));
      }, 15000);
      this.pending.set(id, (reply) => {
        clearTimeout(timer);
        this.pending.delete(id);
        done(reply);
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression: string) {
    const reply = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return reply.result?.result?.value;
  }

  text(selector: string) {
    return this.eval(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  }

  color(selector: string) {
    return this.eval(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); return node && getComputedStyle(node).color; })()`);
  }

  async close() {
    this.ws?.close();
    if (this.proc) await this.stop();
  }

  private async stop() {
    this.proc.kill();
    await within('Chrome exit', this.proc.exited, 5000).catch(() => {
      this.proc.kill(9);
      return within('Chrome exit after SIGKILL', this.proc.exited, 5000);
    });
  }
}

export async function until<T>(check: () => Promise<T | undefined | false | null>, timeout = 6000): Promise<T> {
  const end = Date.now() + timeout;
  let last: unknown;
  let settled = false;

  while (Date.now() < end) {
    const outcome = Promise.resolve().then(check).then((value) => ({ value }), (error) => ({ error }));
    const result: { value?: T | undefined | false | null; error?: unknown; stuck?: true } =
      await within('until check', outcome, Math.max(end - Date.now(), 5000)).catch((error) => ({ error, stuck: true as const }));

    if (result.value) return result.value as T;
    if ('error' in result && (!result.stuck || !settled)) last = result.error;
    if (!result.stuck) settled = true;
    await Bun.sleep(100);
  }

  throw new Error(`timed out${last ? `: ${last}` : ''}`);
}

export function within<T>(step: string, work: Promise<T>, timeout = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`${step} did not finish in ${timeout / 1000}s`)), timeout);
  });

  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}

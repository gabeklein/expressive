import type { Ask, Compared, Moved, Reply, Status } from './protocol';

/** The page's side of Vite's socket. */
export interface Hot {
  on(event: string, listener: (data: any) => unknown): void;
  off(event: string, listener: (data: any) => unknown): void;
  send(event: string, data: unknown): void;
}

/** Asks the dev server for changes, and follows what they do to the names of runs and blocks. */
export class Connection {
  private moves = new Map<string, Moved>();

  constructor(private hot: Hot) {}

  listen(on: {
    moved(data: Moved): void;
    status(data: Status): void;
    compared(data: Compared | null): void;
    lost(): void;
    /** Before a hot update, which waits for what it returns. */
    update(): Promise<void> | undefined;
  }) {
    const moved = (data: Moved) => {
      this.moves.delete(data.to);
      this.moves.set(data.from, data);
      on.moved(data);
    };

    this.hot.on('expressive-edit:moved', moved);
    this.hot.on('expressive-edit:status', on.status);
    this.hot.on('expressive-edit:compared', on.compared);
    this.hot.on('vite:ws:disconnect', on.lost);
    this.hot.on('vite:beforeUpdate', on.update);

    return () => {
      this.hot.off('expressive-edit:moved', moved);
      this.hot.off('expressive-edit:status', on.status);
      this.hot.off('expressive-edit:compared', on.compared);
      this.hot.off('vite:ws:disconnect', on.lost);
      this.hot.off('vite:beforeUpdate', on.update);
    };
  }

  ask(ask: Ask) {
    const rid = Math.random();

    return new Promise<Reply>((done) => {
      const answer = (reply: Reply) => {
        if (reply.rid != rid) return;
        this.hot.off('expressive-edit:reply', answer);
        done(reply);
      };

      this.hot.on('expressive-edit:reply', answer);
      this.hot.send('expressive-edit:ask', { rid, ...ask });
    });
  }

  /** What a run or block is called now, its file having changed since the page rendered; empty if it is gone. */
  latest(id: string, of: 'runs' | 'blocks') {
    for (let next; (next = this.moves.get(id.split(':')[0]!));) {
      const from = Number(id.split(':')[1]);
      const pair = next[of].find(([x]) => x == from);

      if (!pair) return '';
      id = `${next.to}:${pair[1]}`;
    }

    return id;
  }

  latestPage(id: string) {
    for (let next; (next = this.moves.get(id));) id = next.to;

    return id;
  }
}

import { AsyncLocalStorage } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createLogger, createServer } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveOnWait } from "../../test.setup";
import { hotRunner, serverHot, type HotRunner, resaved } from "./hot";

const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));
const MVC = `import { Model } from "@expressive/mvc";\n`;

const done: (() => unknown)[] = [];

let seen: Record<string, any>;

beforeEach(() => {
  (globalThis as any).seen = seen = {};
});

afterEach(async () => {
  while (done.length) await done.pop()!();
});

/** Serves `files`, on mvc's source - or `installed`, as an app has it, so that servers share one copy. */
async function app(files: Record<string, string>, installed = false, root = realpathSync(mkdtempSync(join(tmpdir(), "hot-")))) {
  const logs: string[] = [];
  const log = (line: string) => void logs.push(stripVTControlCharacters(line).split("\n")[0]);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };

  for (const file in files) write(file, files[file]);

  let hot: HotRunner;

  const server = await createServer({
    root,
    configFile: false,
    customLogger: { ...createLogger("silent"), info: log, error: log },
    plugins: [
      serverHot(),
      {
        name: "reload",
        async transform(_, id) {
          await seen.reading?.(id);
        },
        hotUpdate(update) {
          if (this.environment.name !== "ssr") return;

          hot.reload(update);
          return [];
        },
      },
    ],
    environments: { ssr: { resolve: { external: installed ? ["@expressive/mvc", "@expressive/mvc/hot"] : [] } } },
    resolve: {
      alias: installed ? [] : [
        { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
        { find: /^@expressive\/([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
      ],
    },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { watch: null, middlewareMode: true, ws: false },
  });

  hot = hotRunner(server.environments.ssr);
  done.push(() => server.close(), () => hot.close(), () => rmSync(root, { recursive: true, force: true }));

  const emit = (file: string, event = "change") => void server.watcher.emit(event, join(root, file));

  return {
    hot,
    graph: server.environments.ssr.moduleGraph,
    root,
    logs,
    load: (file: string) => hot.import(join(root, file)),
    emit,
    write,
    /** Replaces `from` in a file, and resolves the line logged once its reload is over. */
    async edit(file: string, from: string, to: string) {
      const before = logs.length;
      const text = readFileSync(join(root, file), "utf8");

      expect(text).toContain(from);
      write(file, text.replace(from, to));
      emit(file);
      await vi.waitFor(() => expect(logs.length).toBeGreaterThan(before), { timeout: 5000, interval: 5 });

      return logs.at(-1)!.replace(/\d+ms/, "0ms");
    },
  };
}

describe("reload", () => {
  it("will run the edited file and those importing it, and no others", async () => {
    const { load, edit } = await app({
      "word.ts": `export const word = "one";`,
      "a.ts": `import { word } from "./word"; let hits = 0; export const hit = () => word + ++hits;`,
      "b.ts": `let hits = 0; export const hit = () => ++hits;`,
    });

    const a = await load("a.ts");
    const b = await load("b.ts");

    expect([a.hit(), a.hit(), b.hit()]).toEqual(["one1", "one2", 1]);
    expect(await edit("word.ts", "one", "two")).toBe("ran again word.ts with 1 importing it in 0ms");
    expect([(await load("a.ts")).hit(), (await load("b.ts")).hit()]).toEqual(["two1", 2]);
  });

  it("will wait for a file emptied by a save, and keep what it held", async () => {
    const notes = `${MVC}export class Notes extends Model { list = ["a"]; } export const notes = Notes.new();`;
    const { root, load, emit, write, logs } = await app({ "notes.ts": notes, "route.ts": `import { notes } from "./notes"; export const GET = () => notes.list;` });

    await load("route.ts");
    (await load("notes.ts")).notes.list = ["a", "b"];

    write("notes.ts", "");
    emit("notes.ts");
    const saved = saveOnWait(10, join(root, "notes.ts"), () => write("notes.ts", `${notes} // saved`));

    expect((await load("route.ts")).GET()).toEqual(["a", "b"]);
    expect(saved).toHaveBeenCalled();
    await vi.waitFor(() => expect(logs).toEqual([expect.stringMatching(/^ran again notes.ts with 1 importing it in \d+ms$/)]));
  });

  it("will fail for a file left empty, and keep what it held until it has code", async () => {
    const counts = `${MVC}class Count extends Model { n = 0; } export const count = Count.new();`;
    const { load, edit, emit, write, logs } = await app({ "a.ts": counts, "b.ts": "" });

    const { count } = await load("a.ts");

    count.n = 2;
    expect({ ...(await load("b.ts")) }).toEqual({});
    expect(await edit("a.ts", counts, "")).toContain("a.ts changed, and the server's code no longer runs. What it held stays. Error: ");
    await expect(load("a.ts")).rejects.toThrow("a.ts is empty, and may not be saved yet.");
    expect(count.get(null)).toBe(false);

    write("a.ts", counts);
    emit("a.ts");
    await vi.waitFor(() => expect(logs.at(-1)).toContain("ran again a.ts"));
    expect((await load("a.ts")).count.n).toBe(2);
    expect(await edit("a.ts", counts, "export {}")).toBe("ran again a.ts in 0ms");
  });

  it("will run a file of data left empty", async () => {
    const { load, edit } = await app({ "a.ts": `import text from "./a.txt?raw"; export const read = () => text;`, "a.txt": "one" });

    expect((await load("a.ts")).read()).toBe("one");
    expect(await edit("a.txt", "one", "")).toBe("ran again a.txt with 1 importing it in 0ms");
    expect((await load("a.ts")).read()).toBe("");
  });

  it("will run an app which has no mvc of its own", async () => {
    const { load, edit, logs } = await app({ "a.ts": `export class A { n = 1; }`, "b.ts": `import { A } from "./a"; export const { n } = new A();` }, true);

    expect((await load("b.ts")).n).toBe(1);
    expect(await edit("a.ts", "1", "2")).toBe("ran again a.ts with 1 importing it in 0ms");
    expect((await load("b.ts")).n).toBe(2);
    expect(logs).toHaveLength(1);
  });

  it("will ignore a file no module came from", async () => {
    const { load, edit, emit, logs, write } = await app({ "a.ts": `export const a = 1;`, "b.ts": `export const b = 1;` });

    await load("a.ts");
    write("b.ts", "export const b = 2;");
    emit("b.ts");

    expect(await edit("a.ts", "1", "2")).toBe("ran again a.ts in 0ms");
    expect(logs).toHaveLength(1);
  });

  it("will keep what was held while code fails, and go on once it runs", async () => {
    const { load, edit } = await app({
      "word.ts": `export const word = "one";`,
      "count.ts": `${MVC}import { word } from "./word";
        class Count extends Model { n = 0; next() { return word + ++this.n; } }
        export const count = Count.new();
        count.get(() => { seen.effects = (seen.effects || 0) + 1; return () => void seen.effects--; });
        if (word == "bad") throw new Error("broke");`,
    });

    expect((await load("count.ts")).count.next()).toBe("one1");

    expect(await edit("word.ts", `"one"`, `"one`)).toMatch(/^word\.ts changed, and the server's code no longer runs\. What it held stays\./);
    await expect(load("count.ts")).rejects.toThrow();
    expect(await edit("word.ts", `"one`, `"bad"`)).toMatch(/Error: broke$/);
    expect(seen.effects).toBe(1);
    expect(await edit("word.ts", "bad", "two")).toBe("ran again word.ts with 1 importing it in 0ms");
    expect((await load("count.ts")).count.next()).toBe("two2");
    expect(seen.effects).toBe(1);
  });

  it("will run a module that failed on its first load once an edit fixes what it imports", async () => {
    const { load, edit } = await app({ "word.ts": `export const word = "one`, "a.ts": `export { word } from "./word";` });

    await expect(load("a.ts")).rejects.toThrow();
    await edit("word.ts", `"one`, `"one"`);
    expect((await load("a.ts")).word).toBe("one");
  });

  it("will dispose of what a module says to before it runs again", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { load, edit } = await app({
      "a.ts": `seen.open = (seen.open || 0) + 1; import.meta.hot!.dispose(() => { seen.open--; if (seen.bad) throw seen.bad; }); export const a = 1;`,
    });

    await load("a.ts");
    await edit("a.ts", "a = 1", "a = 2");
    expect(seen.open).toBe(1);

    seen.bad = new Error("no");
    await edit("a.ts", "a = 2", "a = 3");
    expect((await load("a.ts")).a).toBe(3);
    expect(error.mock.calls).toEqual([[seen.bad]]);
    error.mockRestore();
  });

  it("will fail what imports a deleted file, and run what is put in its place", async () => {
    const { load, emit, root, logs, write } = await app({ "word.ts": `export const word = "one";`, "a.ts": `export { word } from "./word";` });

    expect((await load("a.ts")).word).toBe("one");
    rmSync(join(root, "word.ts"));
    emit("word.ts", "unlink");
    await vi.waitFor(() => expect(logs.at(-1)).toMatch(/^word\.ts changed, and the server's code no longer runs/));
    await expect(load("a.ts")).rejects.toThrow();

    write("word.ts", `export const word = "two";`);
    emit("word.ts", "add");
    await vi.waitFor(async () => expect((await load("a.ts")).word).toBe("two"));
  });

  it("will let go of what nothing imports any more, and of what only that did", async () => {
    const cron = (name: string, more = "") => `${MVC}${more}class Cron extends Model { protected new() { seen.${name} = (seen.${name} || 0) + 1; return () => void seen.${name}--; } } Cron.new();
      seen.timer_${name} = true; import.meta.hot!.dispose(() => void (seen.timer_${name} = false)); export {};`;
    const { load, edit } = await app({
      "deep.ts": cron("deep"),
      "cron.ts": cron("cron", `import "./deep"; import "./shared"; `),
      "shared.ts": cron("shared"),
      "a.ts": `import "./cron"; import "./shared"; export const lazy = () => import("./lazy"); export const a = 1;`,
      "lazy.ts": cron("lazy"),
    });

    await (await load("a.ts")).lazy();
    expect(seen).toEqual({ deep: 1, cron: 1, shared: 1, lazy: 1, timer_deep: true, timer_cron: true, timer_shared: true, timer_lazy: true });

    await edit("a.ts", `import "./cron";`, "");
    expect(seen).toEqual({ deep: 0, cron: 0, shared: 1, lazy: 1, timer_deep: false, timer_cron: false, timer_shared: true, timer_lazy: true });

    await edit("a.ts", `import "./shared";`, `import "./cron";`);
    expect(seen).toMatchObject({ deep: 1, cron: 1, shared: 1 });
  });

  it("will run on after the host asked for a file not there", async () => {
    const { load, edit } = await app({ "a.ts": `export const n = 1;` });

    await load("a.ts");
    await expect(load("missing.ts")).rejects.toThrow();
    expect(await edit("a.ts", "n = 1", "n = 2")).toBe("ran again a.ts in 0ms");
  });

  it("will free what a file held once nothing imports it", async () => {
    const { load, edit } = await app({ "a.ts": `import "./b"; export {};`, "b.ts": `const big = { list: [1] }; seen.big = new WeakRef(big); export const use = () => big;` });

    setFlagsFromString("--expose-gc");
    await load("a.ts");
    await edit("a.ts", `import "./b";`, "");
    await vi.waitFor(() => {
      runInNewContext("gc")();
      expect(!seen.big.deref()).toBe(true);
    });
  });

  it("will let go of files importing each other, once nothing else does", async () => {
    const file = (name: string, other: string) => `${MVC}import "./${other}"; class Held extends Model { protected new() { seen.${name} = true; return () => void (seen.${name} = false); } } Held.new();`;
    const { load, edit } = await app({ "a.ts": `import "./b"; export {};`, "b.ts": file("b", "c"), "c.ts": file("c", "b") });

    await load("a.ts");
    expect(seen).toEqual({ b: true, c: true });
    await edit("a.ts", `import "./b";`, "");
    expect(seen).toEqual({ b: false, c: false });
  });

  it("will keep what a file saved with it imports instead, and what a computed import still reaches", async () => {
    const { load, emit, write, logs } = await app({
      "held.ts": `${MVC}class Held extends Model { protected new() { seen.made = (seen.made || 0) + 1; } } Held.new(); export {};`,
      "a.ts": `import "./held"; export {};`,
      "b.ts": `export {};`,
      "c.ts": `const name = "held"; export const GET = () => import(\`./\${name}.ts\`);`,
    });

    await load("a.ts");
    await load("b.ts");
    write("a.ts", "export {};");
    write("b.ts", `import "./held"; export {};`);
    emit("a.ts");
    emit("b.ts");
    await vi.waitFor(() => expect(logs).toHaveLength(2));

    await (await load("c.ts")).GET();
    write("b.ts", "export {};");
    emit("b.ts");
    await vi.waitFor(() => expect(logs).toHaveLength(3));
    await (await load("c.ts")).GET();
    expect(seen.made).toBe(1);
  });

  it("will let go of a deleted file", async () => {
    const { load, emit, root, logs } = await app({
      "a.ts": `${MVC}class A extends Model { protected new() { return () => void (seen.gone = true); } } A.new(); export {};`,
      "b.ts": `export const b = 1;`,
    });

    await load("a.ts");
    await load("b.ts");

    for (const file of ["b.ts", "a.ts"]) {
      rmSync(join(root, file));
      emit(file, "unlink");
      await vi.waitFor(() => expect(logs.at(-1)).toContain(file));
    }

    expect(seen.gone).toBe(true);
    expect(logs.every(line => line.startsWith("ran again"))).toBe(true);
  });

  it("will drop a run an edit overtakes while it loads, and what it made", { timeout: 10_000 }, async () => {
    const { load, edit, emit, write } = await app({
      "a.ts": `${MVC}class A extends Model { at = seen.runs = (seen.runs || 0) + 1; protected new() { return () => void (seen.gone ||= []).push(this.at); } }
        export const kept = A.new();
        export const word = "one";`,
    });

    await load("a.ts");

    const slow = `${MVC}class A extends Model { at = seen.runs = (seen.runs || 0) + 1; protected new() { return () => void (seen.gone ||= []).push(this.at); } }
        export const kept = A.new();
        export const extra = A.new();
        kept.get(() => () => void (seen.stopped = true));
        await new Promise(resolve => (seen.go = resolve));
        if (seen.fail) throw new Error("late");`;

    write("a.ts", slow);
    emit("a.ts");
    await vi.waitFor(() => expect(seen.go).toBeDefined());

    const first = seen.go;

    write("a.ts", slow + "\n");
    emit("a.ts");
    await vi.waitFor(() => expect(seen.go).not.toBe(first), { timeout: 3000 });

    const second = seen.go;

    await edit("a.ts", slow, `${MVC}class A extends Model { at = seen.runs = (seen.runs || 0) + 1; protected new() { return () => void (seen.gone ||= []).push(this.at); } } export const kept = A.new(); export const word = "two";`);

    first();
    await vi.waitFor(() => expect(seen.gone).toEqual([2]));
    seen.fail = true;
    second();
    await vi.waitFor(() => expect(seen.gone).toEqual([2, 3]));

    const { kept, word } = await load("a.ts");

    expect([kept.at, word, kept.get(null)]).toEqual([1, "two", false]);
  });

  it("will find the folder's index once a file of its name is gone", async () => {
    const { load, emit, root } = await app({
      "words.ts": `export const word = "file";`,
      "words/index.ts": `export const word = "index";`,
      "a.ts": `import { word } from "./words"; export const say = () => word;`,
    });

    expect((await load("a.ts")).say()).toBe("file");

    rmSync(join(root, "words.ts"));
    emit("words.ts", "unlink");
    await vi.waitFor(async () => expect((await load("a.ts")).say()).toBe("index"));
  });

  it("will run a module again once a file it imports is there", async () => {
    const { load, write, emit, root } = await app({
      "a.ts": `import { word } from "./words"; export const say = () => word;`,
    });

    await expect(load("a.ts")).rejects.toThrow("./words");

    write("words/index.ts", `export const word = "one";`);
    emit("words/index.ts", "add");
    await vi.waitFor(async () => expect((await load("a.ts")).say()).toBe("one"));

    rmSync(join(root, "words/index.ts"));
    emit("words/index.ts", "unlink");
    await vi.waitFor(() => expect(load("a.ts")).rejects.toThrow("words"));

    write("words/index.ts", `export const word = "two";`);
    emit("words/index.ts", "add");
    await vi.waitFor(async () => expect((await load("a.ts")).say()).toBe("two"));
  });
});

it("will tell of a file saved again right after, which the watcher leaves out", async () => {
  const root = mkdtempSync(join(tmpdir(), "hot-"));
  const [again, once, gone] = ["again.ts", "once.ts", "gone.ts"].map(file => join(root, file));
  const watcher = new EventEmitter();
  const told = vi.fn();

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  done.push(() => vi.useRealTimers());
  resaved({ watcher } as any);
  watcher.on("change", told);

  for (const file of [again, once, gone]) {
    writeFileSync(file, "1");
    watcher.emit("change", file);
  }

  vi.advanceTimersByTime(20);
  writeFileSync(again, "22");
  rmSync(gone);
  vi.advanceTimersByTime(400);
  expect(told.mock.calls.flat()).toEqual([again, once, gone, again]);

  told.mockClear();

  for (let i = 0; i < 8; i++) {
    writeFileSync(once, "1".repeat(i + 2));
    watcher.emit("change", once);
    vi.advanceTimersByTime(20);
  }

  vi.advanceTimersByTime(400);
  expect(told).toHaveBeenCalledTimes(8);
  rmSync(root, { recursive: true });
});

describe("Models", () => {
  const COUNT = `${MVC}
    import { start, step } from "./data";
    const from = () => start;
    export class Count extends Model {
      n = from();
      protected new() { seen.live = (seen.live || 0) + 1; return () => void seen.live--; }
      next() { return "old" + (this.n += step) + (this instanceof Count); }
    }
    export const count = Count.new();
    count.set(() => { seen.sets = (seen.sets || 0) + 1; });
    Count.on({ catch() {} });`;
  const DATA = `export const start = 0; export const step = 1; export const other = 1;`;

  it("will keep one made at a module's top level through a method edit, its listeners registered once", async () => {
    const { load, edit } = await app({ "count.ts": COUNT, "data.ts": DATA });
    const { count } = await load("count.ts");

    count.next();
    await edit("count.ts", '"old"', '"new"');

    const after = await load("count.ts");

    expect(after.count).toBe(count);
    expect(after.count).toBeInstanceOf(after.Count);

    await new Promise(resolve => setTimeout(resolve));
    seen.sets = 0;
    expect(count.next()).toBe("new2true");
    await vi.waitFor(() => expect(seen.sets).toBe(1));
    expect(seen.live).toBe(1);
  });

  it("will keep one when what a field reads runs again unchanged, and start it over when that changes", async () => {
    const { load, edit } = await app({ "count.ts": COUNT, "data.ts": DATA });
    const { count } = await load("count.ts");

    count.next();
    expect(await edit("data.ts", "other = 1", "other = 2")).toBe("ran again data.ts with 1 importing it in 0ms");
    expect((await load("count.ts")).count.next()).toBe("old2true");

    expect(await edit("data.ts", "start = 0", "start = 5")).toBe("ran again data.ts with 1 importing it in 0ms - started over: Count");
    expect(count.get(null)).toBe(true);
    expect((await load("count.ts")).count.next()).toBe("old6true");

    expect(seen.live).toBe(1);
  });

  it("will start over what reads an object made again, though alike, as others may change that", async () => {
    const { load, edit } = await app({
      "data.ts": `export const rows = [] as number[]; export const other = 1; export const limits = { max: 1, by: { min: 2 } };`,
      "a.ts": `${MVC}import { rows, limits } from "./data"; const local = new Map(); const deep = { list: [1] }; const size = 1; const pick = () => local;
        class Reads extends Model { rows = rows; } class Local extends Model { local = pick(); } class Late extends Model { read = later.concat(); } class Size extends Model { size = size; max = limits.max; min = limits.by.min.toFixed(2); }
        class By extends Model { by = limits.by; } class Asks extends Model { ask = () => limits.max; }
        class Args extends Model { value: any; } class Plain extends Model { hi() { return "old"; } }
        const later = [1];
        export const reads = Reads.new(), locals = Local.new(), sized = Size.new(), by = By.new(), asks = Asks.new();
        export const args = [Args.new({ value: rows }), Args.new({ value: deep.list }), Args.new({ value: [size] })];
        export const make = () => Late.new(); export const other = 1; export { rows };`,
      "b.ts": `import { make } from "./a"; export const late = make();`,
    });
    const first = { ...await load("a.ts") };

    await load("b.ts");
    expect(await edit("data.ts", "other = 1", "other = 2")).toMatch(/started over: Reads, Local, By, Asks, Args, Late$/);

    const next = await load("a.ts");

    expect(next.reads.rows).toBe(next.rows);
    expect(next.args[0].value).toBe(next.rows);
    expect(first.args.map((arg: any) => arg.get(null))).toEqual([true, true, false]);
    expect([first.sized.get(null), first.reads.get(null), first.locals.get(null)]).toEqual([false, true, true]);
  });

  it("will run no getter to tell, and take data however deep", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}const lazy = { get conn() { seen.opened = (seen.opened || 0) + 1; return {}; }, get bad() { throw new Error("bad"); }, n: 1 };
        let list: any = null; for (let i = 0; i < 20000; i++) list = { next: list };
        const kinds = ["a"], word = "w";
        const strict: any = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } });
        class Never extends Model { conn = lazy.conn; url = strict.url; } class Kept extends Model { n = lazy.n; kind = kinds[0]; long = word.length + kinds.length; hi() { return "old"; } }
        export const kept = Kept.new(); export const use = () => [Never, lazy, list];`,
    });
    const { kept } = await load("a.ts");

    expect(await edit("a.ts", '"old"', '"new"')).toBe("ran again a.ts in 0ms - started over: Never");
    expect([(await load("a.ts")).kept === kept, seen.opened]).toEqual([true, undefined]);
  });

  it("will start over what another file's function made of an object made again", async () => {
    const { load, edit } = await app({
      "make.ts": `const options = { a: 1 }; export const make = (type: any) => type.new({ options }); export const other = 1;`,
      "a.ts": `${MVC}import { make } from "./make"; class A extends Model { options: any; } export const a = make(A);`,
    });
    const { a } = await load("a.ts");

    expect(await edit("make.ts", "other = 1", "other = 2")).toMatch(/started over: A$/);
    expect(a.get(null)).toBe(true);
  });

  it("will start over with other arguments, a function among them, and keep it with the same", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}class A extends Model { n = 0; run = () => {}; }
        export const plain = A.new({ n: 1 }); export const calls = A.new({ run: () => {} }); export const word = 1;`,
    });

    const { plain, calls } = await load("a.ts");

    expect(await edit("a.ts", "word = 1", "word = 2")).toMatch(/started over: A$/);

    const next = await load("a.ts");

    expect(next.plain).toBe(plain);
    expect(next.calls).not.toBe(calls);
    expect(calls.get(null)).toBe(true);

    await edit("a.ts", "{ n: 1 }", "{ n: 2 }");
    expect((await load("a.ts")).plain.n).toBe(2);
  });

  it("will keep Steps while they wait, and run on with the edit", async () => {
    const { load, edit } = await app({
      "job.ts": `import { Steps } from "@expressive/steps";
        class Job extends Steps { said = ""; async run() { this.first(); await this; return this.said; } async first() { await new Promise<void>(resolve => (seen.go = resolve)); this.say(); } say() { this.said = "old"; } }
        export const job = Job.new();`,
    });
    const { job } = await load("job.ts");
    const said = job.run();

    await vi.waitFor(() => expect(seen.go).toBeDefined());
    await edit("job.ts", '"old"', '"new"');
    expect((await load("job.ts")).job).toBe(job);
    seen.go();
    expect(await said).toBe("new");
  });

  describe("with a file asked for by two URLs at once", () => {
    const DATA = `${MVC}class Db extends Model { at = seen.runs = (seen.runs || 0) + 1; } export const db = Db.new(); export const word = "old"; await new Promise(resolve => setTimeout(resolve, 20));`;

    /** Holds the code of `data.ts` back from all who ask for it until told. */
    function holding() {
      let give!: () => void;
      const held = new Promise<void>(resolve => (give = resolve));
      const asked = new Promise<void>(resolve => {
        seen.reading = async (id: string) => {
          if (!id.endsWith("data.ts")) return;

          resolve();
          await held;
        };
      });

      return { asked, give };
    }

    it.each([
      ["inside", "", `export * from "./data";`],
      ["outside", "../", `export * from "./../data";`],
      ["inside", "", `export const { db } = await import(import.meta.dirname + "/data.ts");`],
      ["inside", "", `export const { db } = await import([".", "data"].join("/"));`],
    ])("will run one %s the app once, as another imports it: %s%s", async (_, up, gate) => {
      const dir = realpathSync(mkdtempSync(join(tmpdir(), "hot-")));

      done.push(() => rmSync(dir, { recursive: true, force: true }));

      const { load } = await app({ [`${up}data.ts`]: DATA, "gate.ts": gate }, false, join(dir, "app"));
      const { asked, give } = holding();
      const first = load("gate.ts");

      await asked;

      const second = load(`${up}data.ts`);

      await new Promise(resolve => setTimeout(resolve, 20));
      give();

      expect((await first).db).toBe((await second).db);
      expect(seen.runs).toBe(1);
    });

    const GET = `export const get = () => import([".", "data"].join("/"));`;

    it.each([
      ["it is", "data.ts", `export const word = "new"; seen.runs++;`, true],
      ["what it imports is", "word.ts", `export const word = "new";`, true],
      ["it is, by a Vite which doesn't say when,", "data.ts", `export const word = "new"; seen.runs++;`, false],
    ])("will run it again where %s edited while it loads", async (_, file, text, dated) => {
      const { graph, load, emit, logs, write } = await app({
        "data.ts": `export { word } from "./word"; seen.runs = (seen.runs || 0) + 1; if (seen.runs == 1) await new Promise(resolve => (seen.go = resolve));`,
        "word.ts": `export const word = "old";`,
        "get.ts": GET,
      });
      const nodeOf = graph.getModuleById.bind(graph);

      if (!dated)
        graph.getModuleById = id => {
          const node = nodeOf(id);

          return node && Object.create(node, { lastInvalidationTimestamp: { value: undefined } });
        };

      const { get } = await load("get.ts");
      const first = load("data.ts");

      await vi.waitFor(() => expect(seen.go).toBeDefined());
      write(file, text);
      emit(file);
      await new Promise(resolve => setTimeout(resolve, 50));

      expect((await get()).word).toBe("new");
      expect(seen.runs).toBe(2);

      seen.go();
      await first;
      await vi.waitFor(() => expect(logs.at(-1)).toContain("ran again"), { timeout: 5000 });
      expect((await load("data.ts")).word).toBe("new");
    });

    it("will run one which failed again once an edit fixes it", async () => {
      const { load, edit } = await app({ "data.ts": `export const word = "old"; throw new Error("no");`, "get.ts": GET });
      const { get } = await load("get.ts");
      const { asked, give } = holding();
      const both = Promise.allSettled([get(), load("data.ts")]);

      await asked;
      await new Promise(resolve => setTimeout(resolve, 20));
      give();

      expect((await both).map(({ status }) => status)).toEqual(["rejected", "rejected"]);

      await edit("data.ts", `"old"; throw new Error("no");`, `"new";`);
      expect([(await get()).word, (await load("data.ts")).word]).toEqual(["new", "new"]);
    });
  });

  it("will keep one in a file first imported during a request", async () => {
    const { load, edit } = await app({
      "lazy.ts": `${MVC}class Count extends Model { n = 0; next() { return "old" + ++this.n; } } export const count = Count.new();`,
      "a.ts": `import { Context, Model } from "@expressive/mvc"; class Request extends Model {}
        export const GET = async () => { const request = Request.new(); try { return (await import("./lazy")).count.next(); } finally { request.set(null); } };`,
    });
    const request = new AsyncLocalStorage<string>();
    const get = async () => request.run("request", (await load("a.ts")).GET);

    expect([await get(), await get()]).toEqual(["old1", "old2"]);
    await edit("lazy.ts", '"old"', '"new"');
    expect(await get()).toBe("new3");
  });

  const FIRST = { "a.ts": `#!/usr/bin/env node
${MVC}import { Base, Other, other, data } from "./base";
    const list: number[] = [];
    const limits = { max: 1 };
    let total = 0;
    limits.max = 5;
    list.push(1);
    data.n = 7;
    const start = () => Local.start();
    const count = (by: number) => { total += by; };
    count(1);
    class Local extends Model { static start() { return "local"; } static label = ""; }
    Local.label = "l1";
    class Held extends Base {
      own = this.initial(); up = this.inherited(); away = Other.start(); live = other.start(); far = start();
      max = limits.max; list = [...list]; total = total; label = Local.label; data = data.n;
      save = () => this.write(); kind = this["is named"](); at = limits[String("max") as "max"];
      built: string; constructor(...args: any[]) { super(...args); this.built = this.build(); }
      "is named"() { return "kind"; } "is not"() { return "unread"; }
      build() { return "build"; }
      protected new() { this.write(); }
      initial() { return this.deep(); }
      deep() { return "deep"; }
      write() { return "write"; }
    }
    export const held = Held.new();
    held.get(() => { void "listens"; });
    Held.on({ catch() { void "hooked"; } });`,
    "base.ts": `${MVC}export const data = { n: 0 };
    export class Base extends Model { inherited() { return "base"; } }
    export class Other extends Model { static start() { return "static"; } start() { return "instance"; } }
    export const other = Other.new();`,
  };

  it.each([
    ["a.ts", `"deep"`, "own"],
    ["a.ts", `"kind"`, "kind"],
    ["a.ts", `"build"`, "built"],
    ["a.ts", `"local"`, "far"],
    ["a.ts", "max = 5", "max"],
    ["a.ts", "push(1)", "list"],
    ["a.ts", "count(1)", "total"],
    ["a.ts", "+= by", "total"],
    ["a.ts", `"l1"`, "label"],
    ["a.ts", "data.n = 7", "data"],
    ["base.ts", `"base"`, "up"],
    ["base.ts", `"static"`, "away"],
    ["base.ts", `"instance"`, "live"],
  ])("will start one over as an edit in %s to %s changes what its field reads", async (file, from, field) => {
    const { load, edit } = await app(FIRST);
    const { held } = await load("a.ts");
    const to = from.replace(/\d|"$/, all => (all === '"' ? `2"` : "9")).replace("+= by", "+= by * 3");

    expect(await edit(file, from, to)).toMatch(/started over: .*Held/);
    expect((await load("a.ts")).held[field]).not.toEqual(held[field]);
  });

  it.each([`"write"`, `"unread"`, `"listens"`, `"hooked"`])("will keep one as an edit to %s changes nothing its fields read", async from => {
    const { load, edit } = await app({ ...FIRST, "a.ts": FIRST["a.ts"].replace(" up = this.inherited(); away = Other.start(); live = other.start();", "").replace(" list = [...list];", "").replace(` at = limits[String("max") as "max"];`, "") });
    const { held } = await load("a.ts");

    await edit("a.ts", from, `"changed"`);
    expect((await load("a.ts")).held).toBe(held);
  });

  it("will keep one of a class held by a let, as a decorated one compiles to", async () => {
    const { load, edit } = await app({ "a.ts": `${MVC}let A = class A extends Model { says() { return "old"; } }; export const a = A.new();` });
    const { a } = await load("a.ts");

    await edit("a.ts", "old", "new");
    expect((await load("a.ts")).a).toBe(a);
    expect(a.says()).toBe("new");
  });

  it("will compare arguments which hold themselves", async () => {
    const { load, edit } = await app({
      "data.ts": `export const n = 1; export const other = 1; export const data = (n: number) => { const data: any = { n }; data.self = data; return data; };`,
      "a.ts": `${MVC}import { data, n } from "./data"; class A extends Model { n = 0; self: any; } export const a = A.new(data(n));`,
    });
    const { a } = await load("a.ts");

    await edit("data.ts", "other = 1", "other = 2");
    expect((await load("a.ts")).a).toBe(a);
    await edit("data.ts", "n = 1", "n = 2");
    expect((await load("a.ts")).a.n).toBe(2);
  });

  it("will destroy one no longer made, and make another where one was destroyed", async () => {
    const { load, edit } = await app({ "a.ts": `${MVC}class A extends Model {} export const a = A.new(); export const b = A.new();` });
    const { a, b } = await load("a.ts");

    a.set(null);
    await edit("a.ts", "export const b = A.new();", "");

    expect((await load("a.ts")).a).not.toBe(a);
    expect(b.get(null)).toBe(true);
  });

  it("will log one that fails to end, and go on", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { load, edit } = await app({ "a.ts": `${MVC}class A extends Model { n = 1; [Symbol.for("@expressive/mvc.retire")]() { throw seen.reason; } } export const a = A.new();` });

    seen.reason = new Error("stuck");
    await load("a.ts");
    await edit("a.ts", "n = 1", "n = 2");

    expect((await load("a.ts")).a.n).toBe(2);
    expect(error).toHaveBeenCalledWith(seen.reason);
    error.mockRestore();
  });

  it("will start over what holds one whose fields changed, wherever it was made", async () => {
    const holders = `${MVC}
      export class Holder extends Model { held: any = undefined; _own: any = undefined; get double() { return seen.read = true; } }
      export const holders = Array.from({ length: 9 }, (_, i) => Holder.new({}));
      export class Late extends Model { held: any = undefined }
      export const late = Late.new();`;
    const { load, edit } = await app({
      "part.ts": `${MVC}export class Part extends Model { n = 1; }`,
      "child.ts": `import { Part } from "./part"; export class Child extends Part {}`,
      "holders.ts": holders,
      "main.ts": `import "./child"; export const lazy = () => import("./lazy");`,
      "lazy.ts": `${MVC}import { Part } from "./part"; class Box extends Model { part: any; } export const box = Box.new(); box.part ||= Part.new();`,
    });

    const { Child } = await load("child.ts");
    const { holders: all, late } = await load("holders.ts");
    const { box } = await (await load("main.ts")).lazy();
    const loop: any = { list: [] };

    loop.self = loop;
    [all[0].held, all[1].held, all[2].held, all[3].held, all[4]._own, all[5].held, all[6].held, all[7].held] =
      [Child.new(), new Map([["a", Child.new()]]), new Set([Child.new()]), { in: [Child.new()] }, Child.new(), Child, loop, new Date()];

    expect(await edit("part.ts", "n = 1", "n = 2")).toMatch(/started over: Part, Child, Holder$/);

    const next = (await load("holders.ts")).holders;

    expect(all.map((holder: any, i: number) => holder === next[i])).toEqual([false, false, false, false, false, false, true, true, true]);
    expect((await load("holders.ts")).late).toBe(late);
    expect(all[0].held.get(null)).toBe(true);
    expect(seen.read).toBeUndefined();

    expect(box.get(null)).toBe(true);
    expect((await (await load("main.ts")).lazy()).box.part.n).toBe(2);
  });

  it("will start over one that takes hold of an instance replaced each time it is made", async () => {
    const { load, edit } = await app({
      "part.ts": `${MVC}export class Part extends Model { n = 1; } export const make = () => Part.new();`,
      "box.ts": `${MVC}class Box extends Model { part = seen.part; } export const box = Box.new();`,
    });

    seen.part = (await load("part.ts")).make();
    await load("box.ts");
    expect(await edit("part.ts", "n = 1", "n = 2")).toBe("ran again part.ts in 0ms - started over: Part, Box");
  });

  it("will leave holders until all code runs, and report one that fails as it runs again", async () => {
    const { load, edit } = await app({
      "part.ts": `${MVC}export class Part extends Model { n = 1; }`,
      "box.ts": `${MVC}class Box extends Model { part: any = undefined; } export const box = Box.new(); if (seen.bad) throw new Error("no box");`,
      "other.ts": `import "node:path"; export const other = 1; if (seen.bad) throw new Error("no other");`,
    });

    const { box } = await load("box.ts");

    box.part = (await load("part.ts")).Part.new();
    await load("other.ts");
    seen.bad = true;
    expect(await edit("other.ts", "other = 1", "other = 2")).toMatch(/no other$/);
    expect(await edit("part.ts", "n = 1", "n = 2")).toMatch(/no other$/);
    expect((await load("part.ts")).Part.new().n).toBe(2);
    expect(box.part.n).toBe(1);

    seen.bad = false;
    await edit("other.ts", "other = 2", "other = 3");
    expect((await load("box.ts")).box).not.toBe(box);

    (await load("box.ts")).box.part = (await load("part.ts")).Part.new();
    seen.bad = true;
    expect(await edit("part.ts", "n = 2", "n = 3")).toMatch(/no box$/);
    seen.bad = false;
    expect(await edit("box.ts", "no box", "none")).toMatch(/^ran again box.ts/);
  });

  it("will start over what a module loaded later finds changed", async () => {
    const { load, edit } = await app({
      "limit.ts": `export const limit = 1;`,
      "main.ts": `import "./limit"; export const lazy = () => import("./part");`,
      "part.ts": `${MVC}import { limit } from "./limit"; export class Part extends Model { n = limit; } export const { n } = Part.new();`,
      "holder.ts": `${MVC}class Holder extends Model { part: any = undefined; } export const holder = Holder.new();`,
    });

    const { holder } = await load("holder.ts");

    holder.part = (await (await load("main.ts")).lazy()).Part.new();
    await edit("limit.ts", "1", "2");
    expect((await load("holder.ts")).holder).toBe(holder);

    expect((await load("part.ts")).n).toBe(2);
    expect((await load("holder.ts")).holder).not.toBe(holder);
  });

  it("will keep classes in an import cycle, and start over those there reading what changed", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}import { B, size } from "./b"; export class A extends Model { of = () => B; hi() { return "old"; } } export const limit = 1; export const a = A.new();`,
      "b.ts": `${MVC}import { A, limit } from "./a"; export class B extends Model { of = () => A; } export class C extends Model { n = limit; } export const size = 1; export const make = () => C.new();`,
      "c.ts": `import "./a"; import { B, C } from "./b"; export const b = B.new(); export const c = C.new();`,
    });
    const [{ a, A }, { b, c }] = [await load("a.ts"), await load("c.ts")];

    expect(await edit("a.ts", "old", "new")).toBe("ran again a.ts with 2 importing it in 0ms");
    expect([(await load("a.ts")).A === A, (await load("c.ts")).b === b, a.hi()]).toEqual([true, true, "new"]);

    expect(await edit("a.ts", "limit = 1", "limit = 2")).toBe("ran again a.ts with 2 importing it in 0ms - started over: C");

    const next = await load("c.ts");

    expect([next.c.n, c.get(null), next.b === b, (await load("a.ts")).a === a]).toEqual([2, true, true, true]);

    expect(await edit("a.ts", "of = () => B;", "of = () => B; more = 1;")).toMatch(/started over: (A, B|B, A)$/);

    const [last, both] = [await load("a.ts"), await load("c.ts")];

    expect([last.a.more, a.get(null), b.get(null), both.b.of() === last.A, last.a.of() === both.b.constructor, both.c === next.c]).toEqual([1, true, true, true, true, true]);
  });

  it("will replace a class in an import cycle whose last run's imports would fail the next", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}import { fb } from "./b"; class A extends Model { v = fb(); hi() { return "old"; } } export const n = 1; export const ai = A.new();`,
      "b.ts": `${MVC}import { ai, n } from "./a"; export const fb = () => 1; class B extends Model { peer = ai; n = n; } export const mk = () => B.new();`,
      "inst.ts": `import "./a"; import { mk } from "./b"; export const bi = mk();`,
    });
    const { bi } = await load("inst.ts");

    expect(await edit("a.ts", "old", "new")).toMatch(/^ran again a.ts with 2 importing it/);

    const { bi: next } = await load("inst.ts");

    expect([bi.get(null), next.get(null), next.peer.hi(), next.peer === (await load("a.ts")).ai]).toEqual([true, false, "new", true]);

    expect(await edit("a.ts", "n = 1;", "n = (() => { throw new Error('bad') })();")).toContain("no longer runs");
    expect(await edit("a.ts", "n = (() => { throw new Error('bad') })();", "n = 2;")).toMatch(/^ran again a.ts/);
    expect((await load("inst.ts")).bi.n).toBe(2);
  });

  it("will leave it to the later of two saves to report, where one fails as the other begins", async () => {
    const { load, write, emit, logs } = await app({ "a.ts": `export const n = 1;`, "b.ts": `import { n } from "./a"; import { hold } from "./hold"; await hold(n); export {};`, "hold.ts": `export const hold = (n: number) => globalThis.hold?.(n);` });

    await load("b.ts");
    done.push(() => delete (globalThis as any).hold);
    (globalThis as any).hold = async (n: number) => {
      if (n !== 2) return;

      write("a.ts", `export const n = 3;`);
      emit("a.ts");
      await new Promise(resolve => setTimeout(resolve, 100));
      throw new Error("bad");
    };

    write("a.ts", `export const n = 2;`);
    emit("a.ts");
    await vi.waitFor(() => expect(logs.length).toBeGreaterThan(0));
    expect(logs).toEqual([expect.stringMatching(/^ran again a.ts with 1 importing it/)]);
  });

  it("will report a failure though another save after it runs", async () => {
    const { load, write, emit, logs } = await app({ "a.ts": `export const n = 1;`, "u.ts": `export const u = 1;` });

    await load("a.ts");
    await load("u.ts");
    write("a.ts", `await new Promise(resolve => setTimeout(resolve, 50)); throw new Error("boom");`);
    emit("a.ts");
    await new Promise(resolve => setTimeout(resolve, 30));
    write("u.ts", `export const u = 2;`);
    emit("u.ts");
    await vi.waitFor(() => expect(logs.join()).toContain("boom"));
  });

  it("will keep a file a computed import reaches, through an edit to that and what else imported it", async () => {
    const { load, edit } = await app({
      "a.ts": `import "./count"; export const name = "./count.ts"; export const get = () => import(/* @vite-ignore */ name); export const n = 1;`,
      "b.ts": `import "./count"; export {};`, "count.ts": COUNT, "data.ts": DATA,
    });

    await load("b.ts");
    const { count } = await (await load("a.ts")).get();

    await edit("a.ts", `import "./count"; `, "");
    await (await load("a.ts")).get();
    await edit("b.ts", `import "./count"; `, "");
    await edit("a.ts", "n = 1", "n = 2");
    expect((await (await load("a.ts")).get()).count).toBe(count);
  });

  it("will tell Models of one class apart by the variable each is made for", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}class A extends Model { n = 0; }
        const make = () => A.new();
        export const first = A.new(), second = make()
        export const list = [A.new(), A.new()]
        A.new({ n: -1 })
        export default A.new();`,
    });
    const { first, second, list, default: last } = await load("a.ts");

    await edit("a.ts", "export const first", "export const zero = A.new();\n        const [one, { two }] = [A.new(), { two: A.new() }];\n        export const first");

    const next = await load("a.ts");

    expect([next.first === first, next.second === second, next.list[0] === list[0], next.list[1] === list[1], next.default === last]).toEqual([true, true, true, true, true]);
    expect(next.zero).not.toBe(first);

    await edit("a.ts", "const zero", "const renamed");
    expect((await load("a.ts")).renamed).not.toBe(next.zero);
    expect(next.zero.get(null)).toBe(true);
  });

  it("will start over what holds one in a class of its own, or one of a class with no Model above it", async () => {
    const { load, edit } = await app({
      "part.ts": `${MVC}export class Part extends Model { n = 1; } export class Plain { hi() { return "old"; } } export class Plainer extends Plain { yo() { return "yo"; } } export class Rows extends Array { sum() { return 1; } }`,
      "a.ts": `${MVC}class Bag { part: any; }
        class Local { hi() { return "old"; } } class Sub extends Local { yo() { return "yo"; } } class Rows extends Array { sum() { return 1; } }
        class Holder extends Model { bag = new Bag(); } class Other extends Model { of = [new Sub(), new Rows()]; }
        export const holder = Holder.new(); export const other = Other.new();`,
      "fill.ts": `import { holder } from "./a"; import { Part } from "./part"; holder.bag.part ??= Part.new(); export {};`,
    });

    await load("fill.ts");

    const { holder, other } = await load("a.ts");

    expect(await edit("part.ts", "n = 1", "n = 2")).toMatch(/started over: Part, Holder$/);
    expect((await load("a.ts")).holder.bag.part.n).toBe(2);
    expect(holder.get(null)).toBe(true);
    expect((await load("a.ts")).other).toBe(other);

    for (const from of ['"old"', '"yo"', "return 1"]) {
      const { other } = await load("a.ts");

      expect(await edit("a.ts", from, from.replace("1", "2").replace(/"(\w+)"/, '"$1$1"'))).toContain("Other");
      expect(other.get(null)).toBe(true);
    }
  });

  it("will keep a file the host imports as well, once no other does", async () => {
    const { load, edit } = await app({ "a.ts": `import "./count"; export {};`, "count.ts": COUNT, "data.ts": DATA });

    await load("a.ts");

    const { count } = await load("count.ts");

    expect(await edit("a.ts", `import "./count";`, "")).toBe("ran again a.ts in 0ms");
    expect([count.get(null), (await load("count.ts")).count === count]).toEqual([false, true]);
  });

  it("will destroy all it holds as the server closes, and match none with the next server's", async () => {
    const { hot, load } = await app({ "count.ts": COUNT, "data.ts": DATA });
    const { count } = await load("count.ts");

    hot.close();
    expect([count.get(null), seen.live]).toEqual([true, 0]);
  });

  it("will keep to its own where another server runs the same files, as one does while restarting", async () => {
    const files = { "count.ts": COUNT, "data.ts": DATA };
    const first = await app(files, true);

    mkdirSync(join(first.root, "node_modules/@expressive"), { recursive: true });
    symlinkSync(join(PACKAGES, "mvc"), join(first.root, "node_modules/@expressive/mvc"));

    const { count } = await first.load("count.ts");
    const next = await app(files, true, first.root);
    const other = await next.load("count.ts");

    expect(other.count).not.toBe(count);
    expect(other.Count).not.toBe(count.constructor);
    expect(await next.edit("count.ts", "n = from();", "n = from(); m = 1;")).toMatch(/started over: Count$/);
    expect([count.get(null), (await next.load("count.ts")).count.m, seen.live]).toEqual([false, 1, 2]);
  });

  it("will keep them in a module renewed", async () => {
    const { hot, load, root } = await app({ "count.ts": COUNT, "data.ts": DATA });
    const before = await load("count.ts");

    await hot.renew([join(root, "count.ts")]);

    const after = await load("count.ts");

    expect(after).not.toBe(before);
    expect(after.count).toBe(before.count);
  });
});

describe("classes", () => {
  it("will have a kept class's methods name it, however they write it", async () => {
    const { load, edit } = await app({
      "a.ts": `${MVC}
        export class Tree extends Model {
          word() { return "old"; }
          pack() { return { Tree }.Tree; }
          unpack(from: any) { const { Tree = 1 } = from; return Tree; }
          given(Tree: any) { return Tree; }
          dotted(from: any) { return from.Tree + from["Tree"]; }
        }
        export const Other = class extends Model {}; 
        export const { length } = "four", list = [1];
        export default class extends Model {}
        function used() {}
        export default interface X {}
        export { used };`.replace("export default interface X {}", ""),
    });
    const { Tree, Other } = await load("a.ts");
    const tree = Tree.new();

    await edit("a.ts", '"old"', '"new"');

    const next = await load("a.ts");

    expect(next.Tree).toBe(Tree);
    expect(next.Other).not.toBe(Other);
    expect([tree.word(), tree.pack() === Tree, tree.unpack({}), tree.unpack({ Tree: 2 }), tree.given(3), tree.dotted({ Tree: 4 })]).toEqual(["new", true, 1, 2, 3, 8]);
  });

  it("will leave a module with none as it is", async () => {
    const { load } = await app({ "a.ts": `const name = "class"; export { name };`, "b.json": `{ "class": 1 }` });

    expect((await load("a.ts")).name).toBe("class");
    expect((await load("b.json")).default).toEqual({ class: 1 });
  });
});

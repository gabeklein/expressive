import { Model } from '@expressive/mvc';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Type as Thin } from './rpc-runtime';
import { date, internal, json, key, num, str } from './fields';
import { many } from './many';
import { Memory } from './memory';
import { one } from './one';
import { Type } from './Type';
import { asc, desc, equal, greaterThan, isIn } from './where';

const AT = { address: "/api/x" };

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

type Any = any;

function stand(served: typeof Type, name = served.name){
  const answer = served["server"]({ ...AT, address: `/api/${name}` });
  const send = vi.fn(async (body: unknown) => structuredClone(await answer(structuredClone(body))));
  const type: Any = Thin["client"]({ address: `/api/${name}`, name }, send);

  return { type, send };
}

function notes(){
  class Author extends Ruled {
    name = str();
  }

  class Note extends Ruled {
    title = str();
    body = str(null);
    rank = num({ fallback: 0 });
    tags = json<string[]>({ nullable: true });
    author = one(Author, null);
    written = date({ fallback: new Date(5) });

    get secret(){
      return "server only";
    }
  }

  Memory.new({ Author, Note });
  Author.read = () => true;
  Author.write = () => true;
  Note.read = () => true;
  Note.write = () => true;

  return { Author, ...stand(Note), authors: stand(Author).type };
}

/** Hold back the next answer until the function returned is called. */
function late(send: ReturnType<typeof stand>["send"]){
  const serve = send.getMockImplementation()!;
  let release!: () => void;
  const held = new Promise<void>(done => release = done);

  send.mockImplementationOnce(async body => {
    const reply = await serve(body);

    await held;
    return reply;
  });

  return release;
}

describe("remote", () => {
  it("will make a class of the name given", () => {
    const { type } = notes();

    expect(type.name).toBe("Note");
    expect(type.prototype).toBeInstanceOf(Thin);
  });

  it("will throw if a class has no server behind it", async () => {
    class Local extends Thin {}

    await expect(Local.load()).rejects.toThrow("Local has no class on a server behind it");
  });
});

describe("schema", () => {
  it("will ask the server once, before the first request", async () => {
    const { type, send } = notes();

    await Promise.all([type.query(), type.insert({ title: "a" })]);
    await type.load();

    expect(send.mock.calls.filter(([body]: Any) => body.op == "schema")).toHaveLength(1);
    expect(send.mock.calls[0][0]).toEqual({ v: 1, op: "schema" });
    await expect(send.mock.results[0].value).resolves.toEqual({
      data: {
        name: "Note",
        related: { Author: { name: "Author", key: ["id"], fields: expect.anything(), at: expect.stringMatching(/\/Author$/) } },
        at: expect.stringMatching(/\/Note$/),
        key: ["id"],
        order: [["id", "desc"]],
        fields: {
          id: { type: "num", optional: true },
          title: { type: "str" },
          body: { type: "str", nullable: true },
          rank: { type: "num", optional: true },
          tags: { type: "json", nullable: true },
          author: { type: "one", to: "Author", at: expect.stringMatching(/\/Author$/), nullable: true },
          written: { type: "date", optional: true }
        }
      }
    });
  });

  it("will report a refusal as the class is imported by a page, and no failure to reach the server or class it does not serve", async () => {
    const reported = vi.fn();
    const make = async (cause: Error) => {
      Thin["client"]({ address: "/api/note", name: "Note" }, () => Promise.reject(cause));
      await new Promise(done => setTimeout(done));
    };
    const cause = new Error("Sign in first.");

    class HttpError extends Error {
      status = 500;
    }

    class NotFound extends HttpError {
      status = 404;
    }

    vi.stubGlobal("reportError", reported);
    await make(cause);
    expect(reported).not.toHaveBeenCalled();

    vi.stubGlobal("document", {});
    await make(new TypeError("Failed to fetch"));
    await make(new DOMException("Aborted.", "AbortError"));
    await make(Object.assign(new HttpError("Not found."), { status: 404 }));
    expect(reported).not.toHaveBeenCalled();

    await make(new NotFound("Hidden."));
    expect(reported.mock.calls).toEqual([[expect.objectContaining({ message: "Note was refused by its server as it was imported: Hidden." })]]);
    reported.mockClear();

    await make(cause);
    expect(reported.mock.calls).toEqual([[expect.objectContaining({ message: "Note was refused by its server as it was imported: Sign in first.", cause })]]);

    vi.stubGlobal("reportError", undefined);
    await make(cause);
    vi.unstubAllGlobals();
  });

  it("will ask again after a refusal", async () => {
    class Kept extends Ruled {
      text = str();
    }

    Memory.new({ Kept });

    const { type, send } = stand(Kept);

    await expect(type.query()).rejects.toMatchObject({ name: "RemoteError", code: "unknown" });
    expect(send).toHaveBeenCalledTimes(1);

    Kept.read = () => false;

    await expect(type.query()).rejects.toMatchObject({ code: "denied", message: "Kept can't be read." });

    Kept.read = undefined;
    Kept.write = op => op == "delete";

    await expect(type.delete(1)).resolves.toBeUndefined();
    await expect(type.query()).rejects.toMatchObject({ code: "denied" });
    expect(send.mock.calls.filter(([body]: Any) => body.op == "schema")).toHaveLength(3);
  });
});

describe("insert", () => {
  it("will resolve the stored row, frozen, as a server does", async () => {
    const { type, authors } = notes();
    const { id: author } = await authors.insert({ name: "Ann" });
    const note = await type.insert({ title: "Hello", author, tags: ["a"], body: undefined });

    expect(note).toEqual({ id: 1, title: "Hello", body: undefined, rank: 0, tags: ["a"], author: 1, written: new Date(5) });
    expect(note).not.toBeInstanceOf(Model);
    expect(Object.isFrozen(note)).toBe(true);
  });

  it("will resolve an entity from a list", async () => {
    const { type } = notes();
    const note = await type.where(true).insert({ title: "Hello" });

    expect(note).toBeInstanceOf(type);
    expect(note.columns).toEqual({ id: 1, title: "Hello", body: undefined, rank: 0, tags: undefined, author: undefined, written: new Date(5) });
    expect("secret" in note).toBe(false);
    await expect(type.one({ id: 1 })).resolves.toBe(note);
  });

  it("will send an entity as its id", async () => {
    const { type, authors } = notes();
    const ann = await authors.where(true).insert({ name: "Ann" });
    const note = await type.where(true).insert({ title: "Hello", author: ann });

    expect(note.author).toBe(ann);
    expect(note.columns.author).toBe(1);
    await expect(type.query({ author: ann })).resolves.toHaveLength(1);
    await expect(type.query({ author: isIn([ann, 7]) })).resolves.toHaveLength(1);
  });

  it("will take a row it resolved as a relation", async () => {
    const { type, authors } = notes();
    const ann = await authors.insert({ name: "Ann" });
    const bob = await authors.insert({ name: "Bob" });

    await expect(type.insert({ title: "a", author: ann })).resolves.toMatchObject({ author: 1 });

    const note = await type.where({ author: ann }).insert({ title: "b" });

    expect(note.columns.author).toBe(1);

    for (const author of [ann, equal(ann), isIn([ann, bob])])
      await expect(type.count({ author })).resolves.toBe(2);

    await note.set({ author: bob });
    expect(note.columns.author).toBe(2);
    await note.set({ author: null });
    expect(note.columns.author).toBeUndefined();
  });

  it("will send a json value holding an id whole", async () => {
    const { type } = notes();

    await expect(type.insert({ title: "a", tags: { id: 7 } })).resolves.toMatchObject({ tags: { id: 7 } });
  });

  it("will resolve nothing where the server answers no row", async () => {
    const type: Any = Thin["client"]({ address: "/api/Drop", name: "Drop" }, async (body: Any) => body.op == "schema" ? { data: { name: "Drop", key: ["id"], fields: {}, related: {} } } : {});

    await expect(type.insert({ text: "x" })).resolves.toBeUndefined();
    await expect(type.where(true).insert({ text: "x" })).resolves.toBeUndefined();
  });
});

describe("query", () => {
  it("will resolve frozen rows", async () => {
    const { type } = notes();

    await type.insert({ title: "a" });

    const [row] = await type.query();

    expect(row).toEqual({ id: 1, title: "a", body: undefined, rank: 0, tags: undefined, author: undefined, written: new Date(5) });
    expect(Object.isFrozen(row)).toBe(true);
    expect(row).not.toBeInstanceOf(type);
  });

  it("will filter and order as the server does", async () => {
    const { type, send } = notes();

    for (const [title, rank] of [["a", 1], ["b", 2], ["c", 3]] as const)
      await type.insert({ title, rank, body: rank == 2 ? "text" : undefined });

    const titles = async (...args: unknown[]) => (await type.query(...args)).map((row: Any) => row.title);

    await expect(titles()).resolves.toEqual(["c", "b", "a"]);
    await expect(titles({ rank: asc() })).resolves.toEqual(["a", "b", "c"]);
    await expect(titles({ rank: [greaterThan(1), desc()] })).resolves.toEqual(["c", "b"]);
    await expect(titles({ rank: asc() }, 2)).resolves.toEqual(["a", "b"]);
    await expect(titles({ rank: asc() }, Infinity)).resolves.toEqual(["a", "b", "c"]);
    await expect(titles({ body: null })).resolves.toEqual(["c", "a"]);
    await expect(titles({ title: "b", rank: undefined, body: equal(undefined) })).resolves.toEqual(["b"]);
    await expect(titles({ written: new Date(5), title: isIn(["a", "c"]) })).resolves.toEqual(["c", "a"]);

    send.mockClear();

    await expect(titles({}, 0)).resolves.toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("filter", () => {
  it("will throw for a property the server doesn't share", async () => {
    const { type, send } = notes();

    await type.query();
    send.mockClear();

    for (const name of ["nope", "secret", "toString", "constructor", "__proto__"])
      for (const value of [1, undefined, asc()]) {
        const where = Object.defineProperty({}, name, { enumerable: true, value });
        const refused = { code: "unknown", message: `Note.${name} isn't available to clients - it is internal, or not a stored property.` };

        await expect(type.query(where)).rejects.toMatchObject(refused);
        await expect(type.load(where)).rejects.toMatchObject(refused);
        await expect(type.one(where)).rejects.toMatchObject(refused);
      }

    expect(send).not.toHaveBeenCalled();
  });
});

describe("load", () => {
  it("will keep one entity per row", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a" });

    class Shown extends type {
      title = "untitled";
      draft = true;

      get label(){
        return `Shown: ${this.title}`;
      }
    }

    const [first] = await type.load();
    const [shown] = await Shown.load();

    expect(first).toBe(made);
    expect(shown).not.toBe(made);
    expect(shown).toBeInstanceOf(Shown);
    expect(shown.label).toBe("Shown: a");
    expect(shown.draft).toBe(true);

    await shown.set({ title: "b" });

    expect(shown.label).toBe("Shown: b");
    expect(made.title).toBe("a");

    await expect(type.load()).resolves.toEqual([made]);
    expect(made.title).toBe("b");
  });

  it("will page by limit and offset", async () => {
    const { type } = notes();

    for (const title of ["a", "b", "c"])
      await type.insert({ title });

    const page = await type.load({ id: asc() }, 1, 1);

    expect(page.map((note: Any) => note.title)).toEqual(["b"]);
  });

  it("will replace a destroyed entity", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a" });

    made.set(null);

    const [next] = await type.load();

    expect(next).not.toBe(made);
    expect(next.title).toBe("a");
  });

  it("will key entities by a composite key", async () => {
    class Pick extends Ruled {
      id = key(() => [this.account, this.kind]);
      account = num();
      kind = str();
      note = str(null);
    }

    Memory.new({ Pick });
    Pick.read = () => true;
    Pick.write = () => true;

    const { type } = stand(Pick);

    await Pick.insert({ account: 1, kind: "a" });
    await Pick.insert({ account: 1, kind: "b" });

    const [a, b] = await type.load({ kind: asc() });

    expect(a).not.toBe(b);
    expect(await type.load({ kind: asc() })).toEqual([a, b]);

    await b.set({ note: "kept" });
    await type.update({ account: 1, kind: "b" }, { note: "again" });

    expect(b.note).toBe("again");

    await b.set({ note: "kept" });
    await a.delete();

    await expect(Pick.query({ kind: asc() })).resolves.toEqual([expect.objectContaining({ kind: "b", note: "kept" })]);
  });
});

describe("fromServer", () => {
  const row = (values: object) => ({ id: 1, title: "a", body: null, ...values });

  it("will wait for the schema, then give the entity a load would", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a", body: "b" });
    const { type: fresh } = notes();

    expect(() => fresh.fromServer(row({}))).toThrow(Promise);

    const entity = type.fromServer(row({ id: made.id, title: "c" }));

    expect(entity).toBe(made);
    expect(entity).toMatchObject({ title: "c", body: undefined });
    expect(type.fromServer(row({ id: 99 }))).toBeInstanceOf(type);
  });

  it("will give back what has no key", async () => {
    const { type } = notes();

    await type.query();

    for (const sent of [{ title: "a" }, null, "a", [1]])
      expect(type.fromServer(sent)).toBe(sent);
  });

  it("will take what an overridden toJSON adds, but nothing that is a member of an entity", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a" });
    const odd = { set: "x", delete: "x", constructor: "x", is: "x", toString: "x" };

    for (const id of [made.id, 99]) {
      const entity = type.fromServer(row({ id, initials: "A", ...odd }));

      expect(entity.initials).toBe("A");
      expect(entity.is).toBe(entity);
      expect(entity.set).toBeInstanceOf(Function);
      expect(entity.delete).toBeInstanceOf(Function);
      expect(entity.constructor).toBe(type);
      expect(String(entity)).not.toBe("x");
    }

    await made.set({ title: "b" });
    expect(made.title).toBe("b");
  });
});

describe("one", () => {
  it("will resolve the entity matching", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a" });

    await expect(type.one({ title: "a" })).resolves.toBe(made);
    await expect(type.one()).resolves.toBe(made);
  });

  it("will throw if none matches", async () => {
    const { type } = notes();

    await expect(type.one({ title: "a" })).rejects.toThrow("No Note found with");
    await expect(type.one({ title: "a" }, false)).resolves.toBeUndefined();
    await expect(type.one(false)).resolves.toBeUndefined();
  });

  it("will throw given undefined", async () => {
    const { type } = notes();

    await type.insert({ title: "a" });

    await expect(type.one({ title: undefined, rank: 0 })).rejects.toThrow("Note.one() was given no value for title");
    await expect(type.where(true).one({ title: undefined })).rejects.toThrow("Note.one() was given no value for title");
  });
});

describe("update", () => {
  it("will write by id and settle a loaded entity", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a", body: "text" });

    await type.update(1, { title: "b", body: null });
    await type.update(2, { title: "c" });

    expect(made.get()).toMatchObject({ title: "b", body: undefined });
    await expect(type.query()).resolves.toMatchObject([{ title: "b", body: undefined }]);
  });

  it("will settle on what the server stored", async () => {
    class Stamp extends Ruled {
      text = str();
      at = date.updated();
    }

    Memory.new({ Stamp });

    Stamp.read = () => true;
    Stamp.write = () => true;
    const { type } = stand(Stamp);
    const made = await type.where(true).insert({ text: "a", at: new Date(5) });

    await made.set({ text: "b" });

    expect(made.at > new Date(5)).toBe(true);

    Stamp.read = undefined;

    const at = made.at;

    await type.update(1, { text: "c" });
    await expect(type.update("1", { text: "d" })).rejects.toMatchObject({ code: "invalid" });
    await expect(type.delete("1")).rejects.toMatchObject({ code: "invalid" });

    expect(made.get()).toEqual({ id: 1, text: "c", at });
    await expect(Stamp.query()).resolves.toMatchObject([{ id: 1, text: "c" }]);
  });

  it("will write an entity made before the schema is known", async () => {
    class Memo extends Ruled {
      text = str();
    }

    Memory.new({ Memo });
    Memo.read = () => true;
    Memo.write = () => true;

    await Memo.insert({ text: "a" });
    await Memo.insert({ text: "b" });

    const { type } = stand(Memo);
    const make = (id: number) => (Model.new as Function).call(type, { id, text: "" });

    await make(1).set({ text: "c" });
    await make(2).delete();

    await expect(Memo.query()).resolves.toMatchObject([{ id: 1, text: "c" }]);
  });
});

describe("delete", () => {
  it("will remove by id and destroy a loaded entity", async () => {
    const { type } = notes();
    const made = await type.where(true).insert({ title: "a" });

    await type.delete(1);
    await type.delete(1);

    expect(made.get(null)).toBe(true);
    await expect(type.query()).resolves.toEqual([]);
  });
});

describe("entity", () => {
  it("will update values in place", async () => {
    const { type } = notes();
    const note = await type.where(true).insert({ title: "a" });
    const seen: string[] = [];

    note.get((current: Any) => {
      seen.push(current.title);
    });

    await expect(note.set({ title: "b", rank: undefined })).resolves.toEqual(["title"]);
    await expect(type.query()).resolves.toMatchObject([{ title: "b", rank: 0 }]);
    expect(seen).toEqual(["a", "b"]);
  });

  it("will resolve the written columns that changed", async () => {
    class Post extends Ruled {
      title = str();
      body = str(null);
      rank = num({ fallback: 0 });
      edited = date.updated();
    }

    Memory.new({ Post });
    Post.read = Post.write = () => true;
    await Post.insert({ title: "a", edited: new Date(5) });

    const { type } = stand(Post);

    class Titled extends type {
      get label(){
        return [this.title, this.rank];
      }
    }

    const note = await Titled.one();

    note.get((current: Any) => void current.label);

    const done = note.set({ title: "b", rank: 0 });

    await Titled.update(note.id, { title: "b" });
    note.body = "local";

    await expect(done).resolves.toEqual(["title", "edited"]);
  });

  it("will not apply a write the server refuses", async () => {
    const { type } = notes();
    const note = await type.where(true).insert({ title: "a" });

    await expect(note.set({ rank: "high" })).rejects.toMatchObject({ name: "RemoteError", code: "invalid" });
    expect(note.rank).toBe(0);
  });

  it("will keep an entity whose row a rule holds back from a write", async () => {
    class Post extends Ruled {
      owner = num();
      text = str();
    }

    Memory.new({ Post });
    Post.read = () => true;
    Post.write = () => ({ owner: 1 });
    await Post.insert({ owner: 2, text: "theirs" });

    const { type } = stand(Post);
    const post = await type.one();
    const refused = { name: "RemoteError", code: "denied" };

    await expect(post.set({ text: "x" })).rejects.toMatchObject(refused);
    await expect(type.update(1, { text: "x" })).rejects.toMatchObject(refused);
    await expect(post.delete()).rejects.toMatchObject(refused);
    await expect(type.delete(1)).rejects.toMatchObject(refused);

    expect(post.get(null)).toBe(false);
    expect(post.text).toBe("theirs");
  });

  describe("with requests answered out of turn", () => {
    const turn = () => new Promise(done => setTimeout(done));
    const OPEN = { id: 1, status: "open", priority: "low", revision: 0 };

    /** A loaded task, and a server answering each request after only when told, with what it is told. */
    async function held(){
      class Task extends Ruled {
        status = str({ fallback: "open" });
        priority = str({ fallback: "low" });
        revision = num({ fallback: 0 });
      }

      Memory.new({ Task });
      Task.read = Task.write = () => true;
      await Task.insert({});

      const serve = Task["server"](AT);
      const waiting: ((reply: unknown) => void)[] = [];
      const type: Any = Thin["client"]({ address: AT.address, name: "Task" }, (body: Any) => (
        body.op == "schema" || !task ? serve(body) : new Promise(done => waiting.push(done))
      ));

      let task: Any;

      task = await type.one();

      /** Answer the request sent at `index` with a stored row, or a refusal without one. */
      const answer = async (index: number, row?: Partial<typeof OPEN>, many?: boolean) => {
        const data = { ...OPEN, ...row };

        waiting[index](row ? { data: many ? [data] : data } : { error: { code: "denied", message: "No." } });
        await turn();
      };

      const shown = () => ({ id: task.id, status: task.status, priority: task.priority, revision: task.revision });

      return { answer, shown, task, type };
    }

    it.each([
      ["in order", [0, 1]],
      ["in reverse", [1, 0]]
    ])("will keep changes to two fields, and what the server set last, %s", async (_, order) => {
      const { answer, shown, task } = await held();
      const rows = [{ status: "done", revision: 1 }, { status: "done", priority: "high", revision: 2 }];

      task.set({ status: "done" });
      task.set({ priority: "high" });
      await turn();

      for (const index of order)
        await answer(index, rows[index]);

      expect(shown()).toEqual({ ...OPEN, ...rows[1] });
    });

    it.each([
      ["in order", [0, 1]],
      ["in reverse", [1, 0]]
    ])("will keep both changes where the server took the later one first, answered %s", async (_, order) => {
      const { answer, shown, task } = await held();
      const rows = [{ status: "done", priority: "high" }, { priority: "high" }];

      task.set({ status: "done" });
      task.set({ priority: "high" });
      await turn();

      for (const index of order)
        await answer(index, rows[index]);

      expect(shown()).toEqual({ ...OPEN, ...rows[0] });
    });

    it.each([
      ["in order", [0, 1]],
      ["in reverse", [1, 0]]
    ])("will keep the later change to one field, %s", async (_, order) => {
      const { answer, shown, task, type } = await held();
      const rows = [{ status: "done", revision: 1 }, { status: "shut", revision: 2 }];

      task.set({ status: "done" });
      type.update(1, { status: "shut" });
      await turn();

      for (const index of order)
        await answer(index, rows[index]);

      expect(shown()).toEqual({ ...OPEN, ...rows[1] });
    });

    it.each([
      ["in order", [0, 1]],
      ["in reverse", [1, 0]]
    ])("will keep a change whose neighbour was refused, %s", async (_, order) => {
      const { answer, shown, task } = await held();
      const refused = expect(task.set({ status: "done" })).rejects.toMatchObject({ code: "denied" });

      task.set({ priority: "high" });
      await turn();

      for (const index of order)
        await answer(index, index ? { priority: "high", revision: 1 } : undefined);

      await refused;
      expect(shown()).toEqual({ ...OPEN, priority: "high", revision: 1 });
    });

    it("will keep a change a read sent before it lacks", async () => {
      const { answer, shown, task, type } = await held();

      type.load();
      await turn();
      task.set({ status: "done" });
      await turn();

      await answer(1, { status: "done", revision: 1 });
      await answer(0, {}, true);

      expect(shown()).toEqual({ ...OPEN, status: "done", revision: 1 });
    });

    it("will keep the later of two reads, from the one that made the entity on", async () => {
      const { answer, type } = await held();

      type.load();
      await turn();
      const later = type.load();
      await turn();

      await answer(1, { id: 2, status: "done" }, true);
      await answer(0, { id: 2 }, true);

      expect((await later)[0].status).toBe("done");
    });

    it("will keep what a read between two saves brought", async () => {
      const { answer, shown, task, type } = await held();

      task.set({ status: "done" });
      await turn();
      type.load();
      await turn();
      task.set({ priority: "high" });
      await turn();

      await answer(2, { status: "done", priority: "high", revision: 3 });
      await answer(1, { status: "done", revision: 2 }, true);
      await answer(0, { status: "done", revision: 1 });

      expect(shown()).toEqual({ ...OPEN, status: "done", priority: "high", revision: 3 });
    });

    it("will take what a later read or save brings of a field saved before", async () => {
      const { answer, shown, task, type } = await held();

      task.set({ status: "done" });
      await turn();
      await answer(0, { status: "done", revision: 1 });

      type.load();
      await turn();
      await answer(1, { status: "theirs", revision: 2 }, true);
      expect(shown()).toEqual({ ...OPEN, status: "theirs", revision: 2 });

      task.set({ priority: "high" });
      await turn();
      await answer(2, { status: "hooked", priority: "high", revision: 3 });
      expect(shown()).toEqual({ ...OPEN, status: "hooked", priority: "high", revision: 3 });
    });

    it.each([
      ["its class", (type: Any) => type.delete(1)],
      ["its entity", (_: Any, task: Any) => task.delete()]
    ])("will read again where a row was deleted through %s since", async (_, remove) => {
      const { answer, task, type } = await held();
      const read = type.load();

      await turn();
      remove(type, task);
      await turn();
      await answer(1, {});
      expect(task.get(null)).toBe(true);

      await answer(0, {}, true);
      await answer(2, { id: 2 }, true);

      expect((await read).map((row: Any) => row.id)).toEqual([2]);
    });

    it("will read again for a class whose server names no table", async () => {
      const waiting: ((data: unknown) => void)[] = [];
      const type: Any = Thin["client"]({ address: "/api/bare", name: "Bare" }, async (body: Any) => ({
        data: body.op == "schema" ? { name: "Bare", key: ["id"], fields: { id: {} }, related: {} } : await new Promise(done => waiting.push(done))
      }));

      const read = type.load();

      await turn();
      type.delete(1);
      await turn();
      waiting[1](undefined);
      await turn();
      waiting[0]([{ id: 1 }]);
      await turn();
      waiting[2]([]);

      expect(await read).toEqual([]);
    });

    it("will give the next row for one deleted since", async () => {
      const { answer, type } = await held();
      const read = type.one({ status: "open" });

      await turn();
      type.delete(1);
      await turn();
      await answer(1, {});
      await answer(0, {}, true);
      await answer(2, { id: 2 }, true);

      expect((await read).id).toBe(2);
    });

    it("will take a row read after its delete, as where its key is used again", async () => {
      const { answer, task, type } = await held();

      task.delete();
      await turn();
      await answer(0, {});

      const read = type.load();

      await turn();
      await answer(1, { status: "new" }, true);

      const [again] = await read;

      expect(again).not.toBe(task);
      expect(again.status).toBe("new");
    });

    it("will not take a deleted row while another read it asked for before ends", async () => {
      const { answer, type } = await held();
      const reads = [type.load(), type.load()];

      await turn();
      type.delete(1);
      await turn();
      await answer(2, {});
      await answer(0, { id: 2 }, true);
      await answer(1, {}, true);
      await answer(3, { id: 2 }, true);

      expect((await Promise.all(reads)).flat().map((row: Any) => row.id)).toEqual([2, 2]);
    });

    it("will read again each time the row it gets was deleted since", async () => {
      const { answer, type } = await held();
      const read = type.load();

      await turn();
      type.delete(1);
      await turn();
      await answer(1, {});
      await answer(0, {}, true);

      type.delete(2);
      await turn();
      await answer(3, {});
      await answer(2, { id: 2 }, true);
      await answer(4, { id: 3 }, true);

      expect((await read).map((row: Any) => row.id)).toEqual([3]);
    });

    it("will keep no record of a delete once no read from before it is open", async () => {
      const { answer, type } = await held();
      const set = vi.spyOn(Map.prototype, "set");
      const noted = () => set.mock.calls.findIndex(([key, value]) => key == "[1]" && typeof value == "number");

      try {
        type.delete(1);
        await turn();
        await answer(0, {});
        expect(noted()).toBe(-1);

        const refused = expect(type.load()).rejects.toMatchObject({ code: "denied" });
        const read = type.load().then(() => type.load());

        await turn();
        type.delete(1);
        await turn();
        await answer(3, {});

        const record = set.mock.contexts[noted() + 1] as Map<unknown, unknown>;

        expect(record.size).toBe(1);
        await answer(1);
        await refused;
        expect(record.size).toBe(1);

        await answer(2, { id: 2 }, true);
        expect(record.size).toBe(0);

        await answer(4, {}, true);
        expect((await read)[0].id).toBe(1);
      }
      finally {
        set.mockRestore();
      }
    });

    it.each([
      ["after the delete", [1, 0]],
      ["before the delete", [0, 1]]
    ])("will settle a save the server took, answered %s", async (_, order) => {
      const { answer, task } = await held();
      const saved = task.set({ status: "done" });

      await turn();
      task.delete();
      await turn();

      for (const index of order)
        await answer(index, { status: "done" });

      await expect(saved).resolves.toEqual(order[0] ? [] : ["status"]);
      expect(task.status).toBe(order[0] ? "open" : "done");
    });

    it("will reject a save the server refused once its row was deleted", async () => {
      const { answer, task } = await held();
      const refused = expect(task.set({ status: "done" })).rejects.toMatchObject({ name: "RemoteError", code: "denied" });

      await turn();
      task.delete();
      await turn();
      await answer(1, {});
      await answer(0);

      await refused;
    });

    it("will reject a save or delete begun after its entity was deleted, and send nothing", async () => {
      const { type, send } = notes();
      const note = await type.where(true).insert({ title: "a" });

      await note.delete();
      send.mockClear();

      await expect(note.set({ title: "b" })).rejects.toThrow("Note 1 was deleted.");
      await expect(note.delete()).rejects.toThrow("Note 1 was deleted.");
      expect(send).not.toHaveBeenCalled();
    });

    it("will name a deleted entity with a composite key as its server does", async () => {
      class Pick extends Ruled {
        id = key(() => [this.account, this.kind]);
        account = num();
        kind = str();
      }

      Memory.new({ Pick });
      Pick.read = Pick.write = () => true;
      await Pick.insert({ account: 1, kind: "admin" });

      const { type } = stand(Pick);
      const [[own], [page]] = [await Pick.load(), await type.load()];

      await page.delete();
      await turn();

      for (const entity of [own, page])
        await expect(entity.delete()).rejects.toThrow(`Pick [1,"admin"] was deleted.`);
    });

    it("will resolve a delete begun while another is on its way, as a server does", async () => {
      const { authors, Author } = notes();

      await Author.insert({ name: "a" });

      for (const type of [authors, Author]) {
        const [author] = await type.load();

        await expect(Promise.all([author.delete(), author.delete()])).resolves.toEqual([undefined, undefined]);
        await Author.insert({ name: "a" });
      }
    });

    it("will settle a value assigned on the page to the stored one", async () => {
      const { answer, shown, task } = await held();

      task.set({ status: "done" });
      await turn();
      task.priority = "local";
      await answer(0, { status: "done", revision: 1 });

      expect(shown()).toEqual({ ...OPEN, status: "done", revision: 1 });
    });
  });

  it("will keep the other forms of set", async () => {
    const { type, send } = notes();
    const note = await type.where(true).insert({ title: "a" });
    const heard = vi.fn();

    send.mockClear();
    note.set(heard);
    note.title = "local";

    await expect(note.set()).resolves.toEqual(["title"]);
    expect(heard).toHaveBeenCalledWith("title", note);
    expect(send).not.toHaveBeenCalled();
  });

  it("will delete its row", async () => {
    const { type } = notes();
    const note = await type.where(true).insert({ title: "a" });

    await note.delete();

    expect(note.get(null)).toBe(true);
    await expect(type.load()).resolves.toEqual([]);
  });
});

describe("relation", () => {
  const caught = (read: () => unknown) => {
    try {
      read();
    }
    catch (thrown) {
      return thrown as Any;
    }
  };

  let named = 0;

  function posts(){
    const suffix = ++named;
    const Writer = { [`Writer${suffix}`]: class extends Ruled { name = str(); } }[`Writer${suffix}`];

    class Post extends Ruled {
      title = str();
      writer = one(Writer, null);
    }

    Memory.new({ Writer, Post });

    for (const type of [Writer, Post]) {
      type.read = () => true;
      type.write = () => true;
    }

    return { Writer, Post, name: Writer.name, ...stand(Post) };
  }

  it("will suspend until it loads, in one request for all its entity came with", async () => {
    const { Writer, Post, type } = posts();

    for (const name of ["Ann", "Bob"]) {
      const writer = await Writer.insert({ name });

      await Post.insert({ title: name, writer });
      await Post.insert({ title: name, writer });
    }

    const writers = stand(Writer);
    const loaded = await type.load({ id: asc() });
    const waiting = caught(() => loaded[0].writer);

    expect(waiting).toBeInstanceOf(Promise);
    await waiting;

    expect(loaded.map((post: Any) => post.writer.name)).toEqual(["Ann", "Ann", "Bob", "Bob"]);
    expect(loaded[0].writer).toBe(loaded[1].writer);
    expect(loaded[0].writer).toBe((await writers.type.load({ name: "Ann" }))[0]);
    expect(writers.send.mock.calls.filter(([body]: Any) => body.op == "select")[0]).toEqual([{ v: 1, op: "select", where: [["id", "IN", [1, 2]]] }]);
  });

  it("will show in an effect once loaded, and follow a change", async () => {
    const { Writer, Post, type } = posts();
    const ann = await Writer.insert({ name: "Ann" });
    const bob = await Writer.insert({ name: "Bob" });

    await Post.insert({ title: "a", writer: ann });
    stand(Writer);

    const [post] = await type.load();
    const seen: unknown[] = [];

    post.get((current: Any) => {
      seen.push(current.writer?.name);
    });

    await vi.waitFor(() => expect(seen).toEqual(["Ann"]));
    await post.set({ writer: bob.id });
    await vi.waitFor(() => expect(seen).toEqual(["Ann", "Bob"]));

    post.writer = undefined;
    await vi.waitFor(() => expect(seen).toEqual(["Ann", "Bob", undefined]));
  });

  it("will give and send its id without loading", async () => {
    const { Writer, Post, type, name } = posts();

    await Post.insert({ title: "a", writer: await Writer.insert({ name: "Ann" }) });

    const { send } = stand(Writer);
    const [post] = await type.load();

    expect(post.columns).toEqual({ id: 1, title: "a", writer: 1 });
    expect(JSON.parse(JSON.stringify({ post }))).toEqual({ post: { id: 1, title: "a", writer: 1 } });
    expect(Object.isFrozen(post.columns)).toBe(true);
    expect(post.get()).toEqual({ id: 1, title: "a", writer: 1 });
    expect(() => post.columns = {}).toThrow("columns is read-only.");
    expect(send.mock.calls.some(([body]: Any) => body.op == "select")).toBe(false);
    expect(name).toBe(Writer.name);
  });

  it("will load one whose class the page never uses through the class that leads to it, writable", async () => {
    class Org extends Ruled {
      name = str();
    }

    class Team extends Ruled {
      name = str();
      org = one(Org);
      parent = one(Team, null);
    }

    class User extends Ruled {
      team = one(Team);
    }

    Memory.new({ Org, Team, User });

    for (const type of [Org, Team, User]) {
      type.read = () => true;
      type.write = () => true;
    }

    const org = await Org.insert({ name: "o" });
    const top = await Team.insert({ name: "top", org });

    await User.insert({ team: await Team.insert({ name: "t", org, parent: top }) });

    const { type, send } = stand(User);
    const [user] = await type.load();

    await caught(() => user.team);

    const { team } = user;

    expect(team.constructor.name).toBe("Team");
    await caught(() => team.org);
    await caught(() => team.parent);
    expect([team.name, team.org.name, team.parent.name]).toEqual(["t", "o", "top"]);
    expect(team.parent).toBeInstanceOf(team.constructor);

    await team.set({ name: "u" });
    await expect(Team.query({ name: "u" })).resolves.toHaveLength(1);
    expect(send.mock.calls.filter(([body]: Any) => body.of == "Org").map(([body]: Any) => body.op)).toEqual(["schema", "select"]);

    Team.write = undefined;
    await expect(team.set({ name: "v" })).rejects.toMatchObject({ code: "denied" });

    const refusing = Thin["client"]({ address: "/shut/Team", name: "Shut" }, () => Promise.reject(new Error("No.")));

    await caught(() => user.team);
    expect(user.team).toBe(team);

    const answer = Team["server"](AT);
    const used = Thin["client"]({ address: "/unused/Team", name: "Crew" }, async body => structuredClone(await answer(structuredClone(body))));

    await (used as Any).load();
    expect(user.team).toBeInstanceOf(used);
    expect(user.team).not.toBeInstanceOf(refusing);
  });

  it("will throw for a class its own server can't answer for, unless the page uses that class, not another of its name", async () => {
    const { Writer, Post, name } = posts();

    await Post.insert({ title: "a", writer: await Writer.insert({ name: "Ann" }) });

    const answer = Writer["server"](AT);

    Writer["server"] = () => async () => {};

    const [post] = await stand(Post).type.load();
    const refused = `Post.writer is one ${name}, which its server doesn't share with this page - no rule of ${name} serves this caller, or it has a static server of its own. Read the id from columns.writer.`;

    expect(() => post.writer).toThrow(refused);

    Thin["client"]({ address: `/b/${name}`, name }, async () => ({ data: { name, key: ["id"], fields: {}, at: "other", related: {} } }));
    await caught(() => post.writer);
    expect(() => post.writer).toThrow(refused);

    Thin["client"]({ address: `/members/${name}`, name }, async body => answer(body));
    await caught(() => post.writer);
    await caught(() => post.writer);
    expect(post.writer.name).toBe("Ann");
  });

  it("will not load another class of its name in place of one with its own server", async () => {
    const [Shut, Open] = ["shut", "open"].map(table => class Label extends Ruled { static table = table; name = str(); });

    class Mid extends Ruled { label = one(Open); }
    class Root extends Ruled { label = one(Shut); mid = one(Mid); }

    Memory.new([Shut, Open, Mid, Root]);

    for (const type of [Shut, Open, Mid, Root])
      type.read = () => true;

    const mid = await Mid.insert({ label: await Open.insert({ name: "other" }) });

    await Root.insert({ label: await Shut.insert({ name: "own" }), mid });
    Shut["server"] = () => async () => {};

    const [root] = await stand(Root).type.load();

    expect(() => root.label).toThrow("Root.label is one Label, which its server doesn't share with this page");
    await caught(() => root.mid);
    await caught(() => root.mid.label);
    expect(root.mid.label.name).toBe("other");
  });

  it("will not load a related row deleted since", async () => {
    const { Writer, Post, type, name } = posts();

    await Post.insert({ title: "a", writer: await Writer.insert({ name: "Ann" }) });

    const { type: writers, send } = stand(Writer);
    const [post] = await type.load();

    await writers.count();

    const release = late(send);
    const read = caught(() => post.writer);

    await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ op: "select" })));
    await Post.update(1, { writer: null });
    await writers.delete(1);
    release();
    await read;

    expect(() => post.writer).toThrow(`no ${name} with id 1, or not one its read rule allows.`);
  });

  it("will throw what kept it from loading, until its entity is read again", async () => {
    const { Writer, Post, type, name } = posts();

    await Post.insert({ title: "a", writer: await Writer.insert({ name: "Ann" }) });
    Writer.read = () => ({ name: "Bob" });

    const { type: writers } = stand(Writer);
    const [post] = await type.load();

    await caught(() => post.writer);

    expect(() => post.writer).toThrow(`Failed to load Post.writer: no ${name} with id 1, or not one its read rule allows.`);
    expect(() => post.writer).toThrow("Failed to load");

    Writer.read = () => true;
    await type.load();
    await caught(() => post.writer);

    const ann = post.writer;

    expect(ann).toBeInstanceOf(writers);
    ann.set(null);
    await caught(() => post.writer);
    expect(post.writer).toMatchObject({ name: "Ann" });
    expect(post.writer).not.toBe(ann);
  });

  it("will load through the class that leads to it where a gate refuses the page's own", async () => {
    const { Writer, Post, type, name } = posts();

    await Post.insert({ title: "a", writer: await Writer.insert({ name: "Ann" }) });

    const [post] = await type.load();
    const writers = Thin["client"]({ address: `/admin/${name}`, name }, () => Promise.reject(new Error("Admins only.")));

    await caught(() => post.writer);
    await caught(() => post.writer);

    expect(post.writer.name).toBe("Ann");
    expect(post.writer).not.toBeInstanceOf(writers);
  });

  it("will ask for a thousand at a time", async () => {
    const { Writer, type, name } = posts();
    const { type: writers, send } = stand(Writer);

    await type.query();
    await writers.query();
    send.mockClear();
    send.mockImplementation(async ({ where }: Any) => ({ data: where[0][2].map((id: number) => ({ id, name })) }));

    const made = Array.from({ length: 1001 }, (_, i) => type.fromServer({ id: i + 1, title: "a", writer: i + 1 }));

    await Promise.all([caught(() => made[0].writer), caught(() => made[1000].writer)]);

    expect(send.mock.calls.map(([body]: Any) => body.where[0][2].length)).toEqual([1000, 1]);
    expect(made[1000].writer.id).toBe(1001);
  });

  it("will leave out of its request what is loaded, gone, empty or failed, each failing for itself", async () => {
    const { Writer, Post, type } = posts();

    for (const name of ["a", "b", "c", "d"])
      await Post.insert({ title: name, writer: await Writer.insert({ name }) });

    await Post.insert({ title: "none" });
    Writer.read = () => ({ name: isIn(["a", "c", "d"]) });

    const { type: writers, send } = stand(Writer);
    const [a, b, c, d, none] = await type.load({ id: asc() });

    await writers.load({ name: "c" });
    d.set(null);
    send.mockClear();
    await caught(() => a.writer);

    expect(send.mock.calls).toEqual([[{ v: 1, op: "select", where: [["id", "IN", [1, 2]]] }]]);
    expect([a.writer.name, c.writer.name, none.writer]).toEqual(["a", "c", undefined]);
    expect(() => b.writer).toThrow("Failed to load Post.writer: no Writer");

    a.writer.set(null);
    send.mockClear();
    await caught(() => a.writer);
    expect(send.mock.calls).toEqual([[{ v: 1, op: "select", where: [["id", "IN", [1]]] }]]);
  });

  it("will join a request already sent, and load for an entity made by hand", async () => {
    const { Writer, Post, type } = posts();
    const writer = await Writer.insert({ name: "Ann" });

    await Post.insert({ title: "a", writer });
    await Post.insert({ title: "b", writer });

    const { type: writers, send } = stand(Writer);
    const [first, second] = await type.load();
    const made = (Model.new as Function).call(type, { id: 9, writer: 1 });

    await writers.query();
    send.mockClear();

    const waiting = caught(() => made.writer);

    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    await Promise.all([waiting, caught(() => first.writer)]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(made.writer).toBe(second.writer);
  });

  it("will not know a row's columns before the schema", async () => {
    const { type } = posts();
    const post = (Model.new as Function).call(type, { id: 1 });

    await caught(() => post.columns);

    expect(post.columns).toMatchObject({ id: 1 });
  });
});

describe("list", () => {
  type Caller = "ann" | "bob" | undefined;

  let caller: Caller;

  async function claims(imported = true){
    caller = "ann";

    class Claim extends Ruled {
      name = str();
      statuses = many(Status);
      ranked = many(Status, { rank: asc(), text: desc() });
      flagged = many(Status, { hidden: "SECRET" });
      audits = many(Audit);
      kept = many(Kept);
      elsewhere = many(Elsewhere);
    }

    class Status extends Ruled {
      claim = one(Claim);
      text = str();
      rank = num({ fallback: 0 });
      owner = str({ fallback: "ann" });
      hidden = str({ fallback: "SECRET" }, internal);
      notes = many(Note);
    }

    class Note extends Ruled {
      status = one(Status);
      text = str();
    }

    class Audit extends Ruled {
      claim = one(Claim);
    }

    class Kept extends Ruled {
      claim = one(Claim);
      static read = () => true;
      static server = () => async () => ({ data: "own" });
    }

    class Elsewhere extends Ruled {
      claim = one(Claim);
      made = date.created();
    }

    Memory.new({ Claim, Status, Note, Audit, Kept });
    Memory.new({ Elsewhere });
    Claim.read = Note.read = Elsewhere.read = Elsewhere.write = () => true;
    Status.read = Status.write = () => ({ owner: caller });

    const first = await Claim.new({ name: "One" });
    const second = await Claim.new({ name: "Two" });

    for (const [claim, text, rank, owner] of [[first, "A", 1, "ann"], [first, "B", 2, "ann"], [first, "C", 2, "bob"], [second, "D", 1, "ann"]] as const)
      await Status.insert({ claim: claim.id, text, rank, owner });

    await Note.insert({ status: 1, text: "deep" });

    const page = stand(Claim);
    const status = imported ? stand(Status) : undefined;
    const [claim] = await page.type.load({ id: asc() });

    await status?.type.load({}, 1);

    return { claim, Elsewhere, Status, page, status };
  }

  const texts = (list: Any[]) => list.map(x => x.text);

  it("will hold what a filter matches, count it without loading and narrow it", async () => {
    const { status } = await claims();
    const { type, send } = status!;

    send.mockClear();

    const list = type.where({ rank: asc() });

    expect(send).not.toHaveBeenCalled();
    expect(await list.count()).toBe(3);
    expect(await type.count({ text: "D" })).toBe(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(texts(await list)).toEqual(["A", "D", "B"]);
    expect(texts(await list.where({ rank: 2 }))).toEqual(["B"]);
    expect(await list).toBe(list);
    expect(() => type.where()).toThrow("Status.where() needs a filter - pass true for every row.");
    await expect(type.count({ hidden: "SECRET" })).rejects.toThrow("Status.hidden isn't available to clients");
    await expect(send({ v: 1, op: "count", where: [["hidden", "=", "SECRET"]] })).resolves.toMatchObject({ error: { code: "unknown" } });
  });

  it("will read a relation, follow what is inserted and deleted, and place each by every order", async () => {
    const { claim } = await claims();

    class Page extends Model {
      claim = claim;
    }

    const seen: string[][] = [];

    Page.new().get(($: Any) => {
      seen.push(texts($.claim.ranked));
    });

    await vi.waitFor(() => expect(seen).toEqual([["A", "B"]]));

    const added = await claim.ranked.insert({ text: "BB", rank: 2 });

    await vi.waitFor(() => expect(seen.at(-1)).toEqual(["A", "BB", "B"]));
    expect(added.columns.claim).toBe(claim.id);
    expect(added.claim).toBe(claim);

    await added.delete();
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(["A", "B"]));
  });

  it("will read again when opened, for rows written elsewhere", async () => {
    const { claim, Status } = await claims();

    expect(texts(await claim.statuses)).toEqual(["B", "A"]);
    await Status.insert({ claim: claim.id, text: "E" });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 5000);

    const seen: string[][] = [];

    class Page extends Model {
      claim = claim;
    }

    Page.new().get(($: Any) => {
      seen.push(texts($.claim.statuses));
    });

    await vi.waitFor(() => expect(seen).toEqual([["B", "A"], ["E", "B", "A"]]));
    vi.restoreAllMocks();
  });

  it("will read and write a class the page does not import, by its own rules", async () => {
    const { claim, page } = await claims(false);
    const added = await claim.statuses.insert({ text: "E" });

    expect(added.columns).toMatchObject({ claim: claim.id, text: "E", owner: "ann" });
    expect(texts(await claim.statuses)).toEqual(["E", "B", "A"]);
    expect(await claim.statuses.count()).toBe(3);
    expect(texts(await claim.statuses[2].notes)).toEqual(["deep"]);
    await expect(claim.statuses[2].notes.insert({ text: "X" })).rejects.toThrow("Note can't take an insert.");
    await expect(page.send({ v: 1, of: "Status", op: "insert", data: { claim: 1, text: "X", owner: "bob" } })).resolves.toMatchObject({ error: { code: "denied" } });
  });

  it("will wait for the schema of a class still being imported", async () => {
    const { claim, Status } = await claims(false);
    const { type } = stand(Status);

    expect((await claim.statuses)[0]).toBeInstanceOf(type);
  });

  it("will go through the class it is on if the related one's import is refused", async () => {
    const { claim } = await claims(false);

    Thin["client"]({ address: "/api/refused", name: "Status" }, async () => {
      throw new Error("Forbidden");
    });

    expect(await claim.statuses.count()).toBe(2);
  });

  it("will drop a row deleted through a subclass or a class imported later", async () => {
    const { claim, Status } = await claims(false);
    const list = await claim.statuses;
    const { type } = stand(Status);

    class Shown extends type {}

    const [shown] = await (Shown as Any).load({ text: "A" });
    const [other] = await type.load({ text: "B" });

    await shown.delete();
    expect(texts(list)).toEqual(["B"]);
    await other.delete();
    expect(texts(list)).toEqual([]);
  });

  it("will not load a row deleted through another class since", async () => {
    const { claim, Status } = await claims(false);
    const { type, send } = stand(Status);
    const [status] = await claim.statuses;
    const release = late(send);
    const read = type.load();

    await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ op: "select" })));
    await status.delete();
    release();

    expect(texts(await read)).not.toContain("B");
  });

  it("will not name a relation when two classes reached share its name", async () => {
    const [One, Two] = [1, 2].map(() => {
      class Same extends Ruled {
        owner = one(Owner);
      }

      return Same;
    });

    class Owner extends Ruled {
      ones = many(One);
      twos = many(Two);
    }

    Memory.new({ Owner, One, Two });
    Owner.read = One.read = Two.read = () => true;

    const { send } = stand(Owner);

    expect(((await send({ v: 1, op: "schema" })) as Any).data.many).toBeUndefined();
    await expect(send({ v: 1, op: "select", of: "Same", where: [] })).resolves.toMatchObject({ error: { code: "unknown" } });
  });

  it("will list on another connection, newest first", async () => {
    const { claim, Elsewhere } = await claims();
    const { elsewhere } = claim;

    await Elsewhere.insert({ claim: claim.id, made: new Date(Date.now() + 1e6) });
    expect(await elsewhere.count()).toBe(1);
    await elsewhere;
    await elsewhere.insert({});
    expect(elsewhere.map((x: Any) => x.id)).toEqual([1, 2]);
  });

  it("will reach only what the related class's rules allow, whatever is sent", async () => {
    const { claim, page } = await claims();

    expect(texts(await claim.statuses)).not.toContain("C");
    await expect(claim.statuses.insert({ text: "X", owner: "bob" })).rejects.toThrow("outside its rule");
    await expect(page.send({ v: 1, op: "count", of: "Status", where: [] })).resolves.toEqual({ data: 3 });
    await expect(page.send({ v: 1, op: "count", of: "Status", where: [["owner", "=", "bob"]] })).resolves.toEqual({ data: 0 });

    for (const of of ["Audit", "Kept", "Missing"])
      for (const op of ["select", "count", "schema"])
        await expect(page.send({ v: 1, op, of, where: [] })).resolves.toMatchObject({ error: { code: expect.stringMatching(/unknown|denied/) } });

    caller = undefined;
    await expect(page.send({ v: 1, op: "count", of: "Status", where: [] })).resolves.toMatchObject({ error: { code: "denied" } });
  });

  it("will send nothing of a filter, nor name a relation this caller can't read", async () => {
    const { claim, page } = await claims();
    const { data }: Any = await page.send({ v: 1, op: "schema" });

    expect(data.many).toEqual({
      statuses: { to: "Status", at: expect.any(String), by: "claim", order: [] },
      ranked: { to: "Status", at: expect.any(String), by: "claim", order: [["rank", "asc"], ["text", "desc"]] },
      flagged: { to: "Status", at: expect.any(String) },
      elsewhere: { to: "Elsewhere", at: expect.any(String), by: "claim", order: [] }
    });
    expect(JSON.stringify(data)).not.toMatch(/hidden|SECRET|Audit|Kept/);
    expect(() => claim.flagged).toThrow("Claim.flagged has a condition or an order its server keeps, so a page can't read it - use Status.where() with your own.");
    expect(claim.audits).toBeUndefined();
    expect(Object.keys(claim.columns)).toEqual(["id", "name"]);
  });
});

describe("unsupported", () => {
  it("will throw naming the method", async () => {
    const { type } = notes();
    const not = (method: string) => `Note.${method} doesn't run on a client yet.`;

    expect(() => type.get(1)).toThrow(not("get(id)"));
    expect(() => type.new({ title: "a" })).toThrow(not("new()"));
    await expect(type.query(() => {})).rejects.toThrow(not("query(callback)"));
    await expect(type.query({}, 1, { id: 1 })).rejects.toThrow(not("query(where, limit, from)"));
    await expect(type.insert({ title: "a" }, { conflict: "ignore" })).rejects.toThrow(not("insert(values, options)"));
    await expect(type.update({ title: "a" }, { title: "b" })).rejects.toThrow(not("update(filter, values)"));
    await expect(type.delete({ title: "a" })).rejects.toThrow(not("delete(filter)"));
  });

  it("will still find an instance in context", () => {
    const { type } = notes();

    expect(type.get(false)).toBeUndefined();
    expect(() => type.get()).toThrow("Could not find Note in context.");
  });
});

describe("calendar days", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("will refuse a day outside the calendar from a page", async () => {
    class Task extends Ruled {
      due = date({ datatype: "date" });
      at = date(null);
    }

    const db = Memory.new({ Task });
    Task.read = () => true;
    Task.write = () => true;

    const type: Any = Thin["client"]({ address: AT.address, name: "Task" }, Task["server"](AT));
    const task = await type.where(true).insert({ due: "2028-02-29" });
    const refused = (given: string) => ({ code: "invalid", message: `Got '${given}' but value must be a Date or date string.` });

    await expect(type.insert({ due: "2027-13-01" })).rejects.toMatchObject(refused("2027-13-01"));
    await expect(task.set({ due: "2027-02-30" })).rejects.toMatchObject(refused("2027-02-30"));
    await expect(task.set({ at: "2027-02-30T10:00:00.000Z" })).rejects.toMatchObject(refused("2027-02-30T10:00:00.000Z"));
    await expect(type.query({ due: "2027-02-30" })).rejects.toMatchObject(refused("2027-02-30"));
    expect(await db.select("task", [])).toMatchObject([{ due: "2028-02-29" }]);
  });

  for (const zone of ["America/New_York", "Asia/Tokyo"])
    it(`will keep the day between a UTC server and ${zone}`, async () => {
      class Task extends Ruled {
        id = key(() => [this.due, this.slot]);
        due = date({ datatype: "date" });
        slot = num();
        done = date(null, { datatype: "date" });
      }

      const db = Memory.new({ Task });
      Task.read = () => true;
      Task.write = () => true;

      const answer = Task["server"](AT);
      const type: Any = Thin["client"]({ address: AT.address, name: "Task" }, async body => {
        vi.stubEnv("TZ", "UTC");

        try {
          return structuredClone(await answer(structuredClone(body)));
        }
        finally {
          vi.stubEnv("TZ", zone);
        }
      });

      vi.stubEnv("TZ", zone);

      const fifth = new Date(2026, 0, 5);
      const task = await type.where(true).insert({ due: fifth, slot: 1 });

      expect(task.due).toEqual(fifth);
      expect(task.done).toBeUndefined();
      expect(await db.select("task", [])).toMatchObject([{ due: "2026-01-05" }]);

      await task.set({ done: new Date(2026, 0, 6) });

      expect(task.done).toEqual(new Date(2026, 0, 6));
      expect(task.toJSON()).toEqual({ due: "2026-01-05", slot: 1, done: "2026-01-06" });
      expect(await db.select("task", [])).toMatchObject([{ done: "2026-01-06" }]);

      await expect(type.query({ due: fifth })).resolves.toMatchObject([{ due: fifth }]);
      await expect(type.count({ due: isIn([fifth]) })).resolves.toBe(1);
      await expect(type.count({ due: greaterThan(fifth) })).resolves.toBe(0);

      vi.stubEnv("TZ", "UTC");
      const [stored] = await Task.where(true);
      const returned = JSON.parse(JSON.stringify(stored));
      vi.stubEnv("TZ", zone);

      expect(returned).toMatchObject({ due: "2026-01-05", done: "2026-01-06" });
      expect(type["fromServer"](returned)).toBe(task);
      expect(task.due).toEqual(fifth);

      await type.update({ due: "2026-01-05", slot: 1 }, { done: null });
      expect(task.done).toBeUndefined();
      await type.delete({ due: fifth, slot: 1 });
      await expect(db.select("task", [])).resolves.toEqual([]);
    });
});

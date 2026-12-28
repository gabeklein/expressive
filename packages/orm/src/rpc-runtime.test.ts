import { Model } from '@expressive/mvc';
import { describe, expect, it, vi } from 'vitest';

import { Type as Thin } from './rpc-runtime';
import { date, json, key, num, str } from './fields';
import { Memory } from './memory';
import { one } from './one';
import { Type } from './Type';
import { asc, desc, equal, greaterThan, isIn } from './where';

const AT = { address: "/api/x", gates: ["/api"] };

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

type Any = any;

function stand(served: typeof Type, name = served.name){
  const answer = served["server"](AT);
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
        related: { Author: { name: "Author", key: ["id"], fields: expect.anything() } },
        key: ["id"],
        fields: {
          id: { type: "num", optional: true },
          title: { type: "str" },
          body: { type: "str", nullable: true },
          rank: { type: "num", optional: true },
          tags: { type: "json", nullable: true },
          author: { type: "one", to: "Author", nullable: true },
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
  it("will resolve the row as an entity", async () => {
    const { type } = notes();
    const note = await type.insert({ title: "Hello", tags: ["a"], body: undefined });

    expect(note).toBeInstanceOf(type);
    expect(note.get()).toEqual({ id: 1, title: "Hello", body: undefined, rank: 0, tags: ["a"], author: undefined, written: new Date(5) });
    expect("secret" in note).toBe(false);
  });

  it("will send an entity as its id", async () => {
    const { type, authors } = notes();
    const ann = await authors.insert({ name: "Ann" });
    const note = await type.insert({ title: "Hello", author: ann });

    expect(note.author).toBe(1);
    await expect(type.query({ author: ann })).resolves.toHaveLength(1);
    await expect(type.query({ author: isIn([ann, 7]) })).resolves.toHaveLength(1);
  });

  it("will resolve nothing where the server answers no row", async () => {
    const type: Any = Thin["client"]({ address: "/api/Drop", name: "Drop" }, async () => ({}));

    await expect(type.insert({ text: "x" })).resolves.toBeUndefined();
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

describe("load", () => {
  it("will keep one entity per row", async () => {
    const { type } = notes();
    const made = await type.insert({ title: "a" });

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
    const made = await type.insert({ title: "a" });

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
    const made = await type.insert({ title: "a", body: "b" });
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
    const made = await type.insert({ title: "a" });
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
    const made = await type.insert({ title: "a" });

    await expect(type.one({ title: "a" })).resolves.toBe(made);
    await expect(type.one()).resolves.toBe(made);
  });

  it("will throw if none matches", async () => {
    const { type } = notes();

    await expect(type.one({ title: "a" })).rejects.toThrow("No Note found with");
    await expect(type.one({ title: "a" }, false)).resolves.toBeUndefined();
    await expect(type.one(false)).resolves.toBeUndefined();
  });
});

describe("update", () => {
  it("will write by id and settle a loaded entity", async () => {
    const { type } = notes();
    const made = await type.insert({ title: "a", body: "text" });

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
    const made = await type.insert({ text: "a", at: new Date(5) });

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
    const made = await type.insert({ title: "a" });

    await type.delete(1);
    await type.delete(1);

    expect(made.get(null)).toBe(true);
    await expect(type.query()).resolves.toEqual([]);
  });
});

describe("entity", () => {
  it("will update values in place", async () => {
    const { type } = notes();
    const note = await type.insert({ title: "a" });
    const seen: string[] = [];

    note.get((current: Any) => {
      seen.push(current.title);
    });

    await expect(note.set({ title: "b", rank: undefined })).resolves.toEqual(["title"]);
    await expect(type.query()).resolves.toMatchObject([{ title: "b", rank: 0 }]);
    expect(seen).toEqual(["a", "b"]);
  });

  it("will not apply a write the server refuses", async () => {
    const { type } = notes();
    const note = await type.insert({ title: "a" });

    await expect(note.set({ rank: "high" })).rejects.toMatchObject({ name: "RemoteError", code: "invalid" });
    expect(note.rank).toBe(0);
  });

  it("will keep the other forms of set", async () => {
    const { type, send } = notes();
    const note = await type.insert({ title: "a" });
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
    const note = await type.insert({ title: "a" });

    await note.delete();

    expect(note.get(null)).toBe(true);
    await expect(type.load()).resolves.toEqual([]);
  });
});

describe("unsupported", () => {
  it("will throw naming the method", async () => {
    const { type } = notes();
    const not = (method: string) => `Note.${method} doesn't run on a client yet.`;

    expect(() => type.get(1)).toThrow(not("get(id)"));
    expect(() => type.new({ title: "a" })).toThrow(not("new()"));
    expect(() => type.where({})).toThrow(not("where()"));
    expect(() => type.count()).toThrow(not("count()"));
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

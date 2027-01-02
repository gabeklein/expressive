import { AsyncResource } from 'node:async_hooks';
import { describe, expect, it, vi } from 'vitest';

import { Connection, PLACE, RETIRE } from './Connection';
import { Field } from './Field';
import { bool, date, json, num, str } from './fields';
import { Builder } from './query/Builder';
import { one } from './one';
import { isLike } from './where';
import { Memory } from './memory';
import { Type } from './Type';

class Store extends Connection {
  _db = Memory.new();

  select(...args: Parameters<Connection["select"]>){
    return this._db.select(...args);
  }

  insert(...args: Parameters<Connection["insert"]>){
    return this._db.insert(...args);
  }

  update(...args: Parameters<Connection["update"]>){
    return this._db.update(...args);
  }

  remove(...args: Parameters<Connection["remove"]>){
    return this._db.remove(...args);
  }
}

describe("using", () => {
  it("will be a Model", () => {
    const db = Store.new();
    const didUpdate = vi.fn();

    db.get(didUpdate);

    expect(db.using).toEqual(new Set());
    expect(didUpdate).toHaveBeenCalledTimes(1);
  })

  it("will bind types", () => {
    class Foo extends Type {}

    const db = Store.new([Foo]);

    expect(Foo.connection).toBe(db);
    expect(db.using).toEqual(new Set([Foo]));
  })

  it("will refuse two classes whose names come to one table", async () => {
    class Ta extends Type { name = str(); }
    class ta extends Type { name = str(); }
    class Own extends Type { static table = "ta"; name = str(); }
    class Kept extends Type { static schema = "other"; name = str(); }

    expect(() => Store.new([Ta, ta])).toThrow('Ta and ta would share table "ta", each reading the other\'s rows - their names come to the same one. Bind them by different keys: Connection.new({ User, Person }), or give one `static table`.');
    expect(() => Store.new({ noteBook: Ta, note_book: ta })).toThrow('would share table "note_book"');

    await Store.new([Ta, Own]).close();
    await Store.new({ Ta, other: ta }).close();

    const db = Memory.new({ Ta: Kept });
    class View extends Ta {}

    await Ta.query();
    await View.query();
    await expect((async () => ta.query())()).rejects.toThrow('Ta and ta would share table "ta"');
    expect(db.using).toEqual(new Set([Kept, Ta]));
    await db.close();
  })

  it("will refuse a second class of one name on a shared connection", async () => {
    const db = Memory.new();
    const made = () => class User extends Type { name = str(); };

    await made().query();
    await expect((async () => made().query())()).rejects.toThrow('Two classes named User would share table "user", each reading the other\'s rows. Give each its own connection, or one a `static table`.');
    await db.close();
  })

  it("will refuse a class assigned a connection whose name comes to another's table", async () => {
    class Ta extends Type { name = str(); }

    const db = Memory.new([Ta]);

    class ta extends Type { static connection = db; name = str(); }

    const twin = (() => class Ta extends Type { static connection = db; name = str(); })();

    await expect((async () => ta.query())()).rejects.toThrow('Ta and ta would share table "ta"');
    await expect((async () => twin.query())()).rejects.toThrow('Two classes named Ta would share table "ta"');
    await db.close();
  })

  it("will let a class made anew take its table on an assigned connection", async () => {
    const db = Memory.new();
    const made = () => class User extends Type { static connection = db; name = str(); };

    await made().insert({ name: "a" });
    expect(await made().count()).toBe(1);
    await db.close();
  })

  it("will join a class after a view of it", async () => {
    class User extends Type { name = str(); }
    class View extends User {}

    const db = Memory.new();

    await View.query();
    await User.query();
    await db.close();
  })

  it("will bind types by key", () => {
    class Foo extends Type {}

    const db = Store.new({ Foo });

    expect(Foo.connection).toBe(db);
  })

  it("will name a table by its key", () => {
    const a = class extends Type {};
    const b = class extends Type {};

    Store.new({ BlogPost: a, user: b });

    expect(a.table).toBe("blog_post");
    expect(b.ref).toBe("user");
  })

  it("will not name a table by its key if assigned", () => {
    class Foo extends Type {
      static table = "foo_table";
    }

    Store.new({ Bar: Foo });

    expect(Foo.table).toBe("foo_table");
  })

  it("will throw if a type is bound twice", () => {
    class Foo extends Type {}

    expect(() => Store.new({ A: Foo, B: Foo })).toThrow("Type Foo is bound twice.");
    expect(() => Store.new([Foo, Foo])).toThrow("Type Foo is bound twice.");
  })

  it("will not name a table by index", () => {
    class Foo extends Type {}

    Store.new([Foo]);

    expect(Foo.table).toBe("foo");
  })

  it("will forget a key on close", async () => {
    class Foo extends Type {}

    const db = Store.new({ Bar: Foo });

    expect(Foo.table).toBe("bar");

    await db.close();

    expect(Foo.table).toBe("foo");
  })

  it("will match tables across minified classes", async () => {
    const server = Memory.new();

    class Remote extends Connection {
      select(...args: Parameters<Connection["select"]>){
        return server.select(...args);
      }

      insert(...args: Parameters<Connection["insert"]>){
        return server.insert(...args);
      }

      update(...args: Parameters<Connection["update"]>){
        return server.update(...args);
      }

      remove(...args: Parameters<Connection["remove"]>){
        return server.remove(...args);
      }
    }

    const api = class a extends Type { name = str() };
    const app = class b extends Type { name = str() };

    Memory.new({ User: api });
    Remote.new({ User: app });

    await app.new({ name: "Gabe" });

    expect(api.table).toBe(app.table);
    await expect(server.select("user", [])).resolves.toEqual([{ id: 1, name: "Gabe" }]);
  })

  it("will throw if type already has a connection", () => {
    class Foo extends Type {}

    Store.new([Foo]);

    expect(() => Store.new([Foo])).toThrow("Type Foo already has assigned connection.");
  })

  it("will unbind types on close", async () => {
    class Foo extends Type {}

    const db = Store.new([Foo]);

    await db.close();

    expect(db.get(null)).toBe(true);
    expect(Foo.connection).not.toBe(db);
    expect(() => Store.new([Foo])).not.toThrow();
  })

  it("will not unbind a type bound elsewhere", async () => {
    class Foo extends Type {}

    const db = Store.new([Foo]);
    const other = Memory.new();

    Foo.connection = other;
    db.set(null);

    expect(Foo.connection).toBe(other);
  })
})

describe("detached", () => {
  it("will default to one detached connection", async () => {
    class Foo extends Type {}
    class Bar extends Type {}

    await Memory.new().close();

    expect(Foo.connection).toBe(Bar.connection);
    expect(Foo.loaded.size).toBe(0);
    await expect(Foo.connection.select("foo", [])).rejects.toThrow("No database connection.");
    await expect(Foo.connection.insert("foo", {})).rejects.toThrow("No database connection.");
    await expect(Foo.connection.update("foo", 1, {})).rejects.toThrow("No database connection.");
    await expect(Foo.connection.remove("foo", 1)).rejects.toThrow("No database connection.");
  })
})

describe("retire", () => {
  it("will free its classes and place at once, for a connection taking over", async () => {
    class Foo extends Type {
      name = str();
    }

    const first = Store.new([Foo]);
    const place = PLACE.get(first);

    expect(first[RETIRE]()).toBeUndefined();

    const next = Store.new([Foo]);

    await next._after;
    expect(Foo.connection).toBe(next);
    expect(PLACE.get(next)).toBe(place);

    const other = Store.new([class Foo extends Type {}]);

    expect(PLACE.get(other)).not.toBe(place);
    expect(other._after).toBeUndefined();
  })

  it("will have the next wait until every one before has closed", async () => {
    const closed: (() => void)[] = [];

    class Slow extends Store {
      async close() {
        await new Promise<void>(resolve => closed.push(resolve));
      }
    }

    const done = vi.fn();

    Slow.new()[RETIRE]();
    Slow.new()[RETIRE]();
    Store.new()._after!.then(done);
    await Promise.resolve().then(() => {});

    closed[1]();
    await new Promise(resolve => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();

    closed[0]();
    await new Promise(resolve => setTimeout(resolve));
    expect(done).toHaveBeenCalled();
  })

  it("will log a handle that fails to close", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const reason = new Error("stuck");

    class Stuck extends Store {
      async close() {
        throw reason;
      }
    }

    Stuck.new()[RETIRE]();
    await Store.new()._after;

    expect(error.mock.calls).toEqual([[reason]]);
    error.mockRestore();
  })
})

describe("ambient", () => {
  it("will bind a type to the latest connection", () => {
    class Foo extends Type {}

    Store.new();
    const db = Store.new();

    expect(Foo.connection).toBe(db);
    expect(db.using).toEqual(new Set([Foo]));
  })

  it("will not bind the base Type", () => {
    const db = Store.new();

    expect(Type.connection).not.toBe(db);
    expect(db.using).toEqual(new Set());
  })

  it("will keep a bound type where it is", () => {
    class Foo extends Type {}

    const db = Store.new([Foo]);

    Store.new();

    expect(Foo.connection).toBe(db);
  })

  it("will stay with the connection it joined", () => {
    class Foo extends Type {}

    const db = Store.new();

    expect(Foo.connection).toBe(db);

    Store.new();

    expect(Foo.connection).toBe(db);
  })

  it("will not bind to a closed connection", async () => {
    class Foo extends Type {}

    const open = Store.new();
    const db = Store.new();

    expect(Foo.connection).toBe(db);

    await db.close();

    expect(Foo.hasOwnProperty("connection")).toBe(false);
    expect(Foo.connection).not.toBe(open);
    await expect(Foo.query()).rejects.toThrow("No database connection.");
  })

  it("will bind to a connection made after none", async () => {
    class Foo extends Type {}

    await Store.new().close();
    await expect(Foo.query()).rejects.toThrow("No database connection.");

    const db = Store.new();

    expect(Foo.connection).toBe(db);
  })

  it("will not bind to a connection with sync", async () => {
    class Foo extends Type {}

    const db = Store.new();

    db.sync = async () => {};

    expect(Foo.connection).not.toBe(db);
    expect(db.using).toEqual(new Set());
    await expect(Foo.query()).rejects.toThrow("No database connection.");
  })

  it("will refuse a type it can't store", () => {
    class Flag extends Type {
      on = bool();
    }

    class Coded extends Store {
      protected get codecs(){
        const codec: Connection.Codec = {
          datatypes: ["text", "integer"],
          storage: ({ datatype }: Field) => datatype,
          encode: (_field, value) => value,
          decode: (_field, value) => value
        };

        return new Map<Function, Connection.Codec>([[str, codec], [num, codec]]);
      }
    }

    Coded.new();

    expect(() => Flag.connection).toThrow("Coded can't store bool type 'boolean' (Flag.on).");
    expect(Flag.hasOwnProperty("connection")).toBe(false);
  })
})

describe("then", () => {
  it("will resolve without sync", async () => {
    const db = Memory.new();

    await expect(db).resolves.toBe(db);
    expect(db.then).toBeUndefined();
  })

  it("will sync when awaited", async () => {
    const db = Store.new();
    const sync = db.sync = vi.fn(async () => {
      db.set({ ready: true });
    });

    await db;
    await db;

    expect(sync).toHaveBeenCalledTimes(1);
    expect(db.ready).toBe(true);
  })

  it("will sync once for concurrent awaits", async () => {
    const db = Store.new();
    const sync = db.sync = vi.fn(async () => {
      await Promise.resolve();
      db.set({ ready: true });
    });

    await Promise.all([db.then(), db.then()]);

    expect(sync).toHaveBeenCalledTimes(1);
  })

  it("will resolve when sync returns the connection", async () => {
    const db = Store.new();

    db.sync = async () => {
      await Promise.resolve();
      db.set({ ready: true });
      return db;
    };

    await expect(db.then()).resolves.toBeUndefined();
  })

  it("will not sync when ready", async () => {
    const db = Store.new();
    const sync = db.sync = vi.fn(async () => {});

    db.set({ ready: true });
    await db.then();

    expect(sync).not.toHaveBeenCalled();
  })

  it("will collect instead of sync for a tool", async () => {
    const key = Symbol.for("@expressive/orm.collect");
    const found = new Set();
    const db = Store.new();
    const sync = db.sync = vi.fn(async () => {});

    Object.assign(globalThis, { [key]: found });

    try {
      await db;
    }
    finally {
      delete (globalThis as Record<symbol, unknown>)[key];
    }

    expect(sync).not.toHaveBeenCalled();
    expect(found).toEqual(new Set([db]));
  })

  it("will reject when sync fails", async () => {
    const db = Store.new();
    const failed = vi.fn();

    db.sync = () => Promise.reject(new Error("nope"));
    await db.then(undefined, failed);

    expect(failed).toHaveBeenCalledWith(new Error("nope"));
  })
})

describe("codecs", () => {
  const upper: Connection.Codec = {
    datatypes: ["text", "varchar"],
    storage: ({ datatype, length }: Field) => length ? `${datatype}(${length})` : datatype,
    encode: (_field, value) => String(value).toUpperCase(),
    decode: (_field, value) => String(value).toLowerCase()
  };

  const count: Connection.Codec = {
    datatypes: ["integer"],
    storage: () => "int",
    encode: (_field, value) => `#${value}`,
    decode: (_field, value) => Number(String(value).slice(1))
  };

  class Coded extends Store {
    protected get codecs(){
      return new Map<Function, Connection.Codec>([[str, upper], [num, count]]);
    }
  }

  it("will pass values through without codecs", () => {
    const db = Store.new();
    const field = new Field("name", { datatype: "text" });

    expect(db._encode(field, "a")).toBe("a");
    expect(db._decode(field, "a")).toBe("a");
    expect(db._storage(field)).toBe("text");
  })

  it("will store a field by its helper's codec", () => {
    class User extends Type {
      name = str({ datatype: "varchar", length: 8 });
    }

    const db = Coded.new([User]);
    const name = User.fields.get("name")!;

    expect(db._encode(name, "ann")).toBe("ANN");
    expect(db._decode(name, "ANN")).toBe("ann");
    expect(db._storage(name)).toBe("varchar(8)");
    expect(db._encode(name, null)).toBeNull();
    expect(db._decode(name, undefined)).toBeUndefined();
  })

  it("will store a relation by its key's codec", () => {
    class User extends Type {}

    class Post extends Type {
      author = one(User);
    }

    const db = Coded.new([User, Post]);
    const author = Post.fields.get("author")!;

    expect(db._encode(author, 3)).toBe("#3");
    expect(db._decode(author, "#3")).toBe(3);
    expect(db._storage(author)).toBe("int");
  })

  it("will refuse to bind a type it can't store", () => {
    class User extends Type {
      name = str();
      seen = date();
    }

    class Flag extends Type {
      on = bool();
    }

    expect(() => Coded.new([Flag, User])).toThrow("Coded can't store bool type 'boolean' (Flag.on).");
    expect(Flag.hasOwnProperty("connection")).toBe(false);
    expect(User.hasOwnProperty("connection")).toBe(false);
  })

  it("will refuse a datatype its codec lacks", () => {
    class Doc extends Type {
      body = str({ datatype: "uuid" });
    }

    expect(() => Coded.new([Doc])).toThrow("Coded can't store str type 'uuid' (Doc.body).");
  })

  it("will refuse a field without a helper", () => {
    const db = Coded.new();

    expect(() => db._encode(new Field("raw"), 1)).toThrow("Coded can't store a field of type '' (undefined.raw).");
  })

  it("will check and encode in a Builder", () => {
    class User extends Type {
      name = str();
    }

    Coded.new([User]);

    const builder = new Builder();
    const table = builder.use(User) as Record<string, Field>;

    expect(builder.encode(table.name, "ann")).toBe("ANN");
    expect(builder.decode(table.name, "ANN")).toBe("ann");
    expect(() => builder.encode(table.name, 3)).toThrow("Value must be a string.");
  })

  it("will check without a connection in a Builder", () => {
    const builder = new Builder();
    const field = new Field("data", { set: (value: unknown) => [value], get: (value: unknown) => `${value}!` });

    expect(builder.encode(field, 1)).toEqual([1]);
    expect(builder.decode(field, "a")).toBe("a!");
    expect(builder.decode(field, null)).toBe("undefined!");
  })

  it("will keep plain values in memory", async () => {
    class Event extends Type {
      static connection = Memory.new();
      at = date();
      data = json<{ tags: string[] }>();
    }

    const at = new Date("2024-06-01T12:00:00.000Z");
    const data = { tags: ["a"] };

    await Event.insert({ at, data });
    data.tags.push("b");

    const [row] = await Event.query({ at });

    expect(row).toEqual({ id: 1, at, data: { tags: ["a"] } });
    expect(await Event.count({ at: isLike("2024-06%") })).toBe(1);
  })
})

describe("identity map", () => {
  class User extends Type {
    name = str();
  }

  it("will be owned by the connection", async () => {
    const db = Store.new([User]);
    const user = await User.new({ name: "Gabe" });

    expect(db._loaded.get(User)!.get(user.id)).toBe(user);

    await db.close();
  })

  it("will destroy entities with the connection", async () => {
    const db = Store.new([User]);
    const user = await User.new({ name: "Gabe" });
    const destroyed = vi.fn();

    user.set(null, destroyed);
    db.set(null);

    expect(destroyed).toHaveBeenCalled();
    expect(db._loaded.size).toBe(0);
  })
})

describe("session", () => {
  class User extends Type {
    name = str();
  }

  class Clients extends Store {
    _routes(){
      return true;
    }

    async select(...args: Parameters<Connection["select"]>){
      await this.idle();
      return super.select(...args);
    }

    async insert(...args: Parameters<Connection["insert"]>){
      await this.idle();
      return super.insert(...args);
    }

    protected async transact<T>(fn: () => Promise<T>){
      return fn();
    }
  }

  it("will name a refused statement's class and kind on its error", async () => {
    const REFUSED = Symbol.for("@expressive/orm.refused");

    class Prepared extends Clients {
      prepare(_builder: unknown){
        const run = async () => {
          this._lent();
          throw new Error("other");
        };

        return { all: run, run, toString: () => "" };
      }
    }

    const db = Prepared.new([User]);
    const table = { type: User };
    const none = { deletes: new Set(), inserts: new Map(), updates: new Map(), tables: new Map() };
    const named = async (builder: object) => {
      const error = await db.prepare({ ...none, ...builder } as any).run().catch(error => error);
      return error[REFUSED];
    };

    let late!: Promise<unknown[]>;

    await db.session(async () => {
      late = new Promise(res => setTimeout(res)).then(() => Promise.all([
        named({ tables: new Map([[{}, table]]) }),
        named({ inserts: new Map([[table, new Map()]]) }),
        named({ updates: new Map([[table, new Map()]]) }),
        named({ deletes: new Set([table]) }),
        db.prepare(none as any).all().catch(error => error[REFUSED])
      ]));
    }, {});

    expect(await late).toEqual(["User query", "User insert", "User update", "User delete", "query"]);
    expect(await named({})).toBeUndefined();
    expect(`${db.prepare("raw")}`).toBe("");
    await db.close();
  })

  it("will keep its own identity map", async () => {
    const db = Store.new([User]);
    const outer = await User.new({ name: "Gabe" });

    await db.update(User.ref, outer.id, { name: "Bob" });

    const inner = await db.session(() => User.get(outer.id));

    expect(inner).not.toBe(outer);
    expect(inner.name).toBe("Bob");
    expect(outer.name).toBe("Gabe");
    expect(await User.get(outer.id)).toBe(outer);
    expect(db._loaded.get(User)!.size).toBe(1);

    await db.close();
  })

  it("will not share entities between sessions", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });

    const [a, b] = await Promise.all([
      db.session(() => User.get(id)),
      db.session(() => User.get(id))
    ]);

    expect(a).not.toBe(b);
    expect(db._loaded.get(User)!.size).toBe(0);

    await db.close();
  })

  it("will give a server what reads a body in it, where one holds a client", async () => {
    const open = () => !!(globalThis as any)[Symbol.for("@expressive/orm.session")]();

    await Store.new().session(async () => {
      await null;
      expect(open()).toBe(true);
      await Store.new().session(() => expect(open()).toBe(true));
    }, {});

    await Store.new().session(() => expect(open()).toBe(false));
    expect(open()).toBe(false);

    vi.resetModules();

    const copy = await import("./memory");

    await copy.Memory.new().session(() => expect(open()).toBe(true), {});
    await Store.new().session(() => expect(open()).toBe(true), {});
    expect(open()).toBe(false);
  });

  describe("returning a stream", () => {
    class User extends Type { name = str(); }

    const count = async () => String((await User.query()).length);
    const encode = (text: string) => new TextEncoder().encode(text);
    const pulled = (type?: "bytes") => new ReadableStream({
      type: type as undefined,
      async pull(controller) { controller.enqueue(encode(await count())); }
    }, { highWaterMark: 0 });

    async function* generated(){
      while (true)
        yield await count();
    }

    it("will refuse a query made as it is read, once the session ended", async () => {
      const db = Clients.new([User]);
      const ended = "This session has ended";

      const first = async (fn: () => unknown) => {
        const made: any = await db.session(fn, {});
        const body = made instanceof Response ? made.body! : made;

        return body instanceof ReadableStream ? body.getReader().read() : body.next();
      };

      for (const fn of [() => pulled(), () => pulled("bytes"), async () => new Response(pulled()), generated, () => db.session(generated), () => db.transaction(pulled)])
        await expect(first(fn)).rejects.toThrow(ended);

      const made = await db.session(generated, {});

      await expect(made.return(undefined)).resolves.toEqual({ done: true, value: undefined });

      await expect(db.session(async () => {
        const inner = await db.session(generated);
        return (await inner.next()).value;
      }, {})).resolves.toBe("0");
    });

    it("will keep the rest of a Response, and read and cancel its body as before", async () => {
      const db = Store.new();
      const cancel = vi.fn();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encode("a"));
          controller.enqueue(encode("b"));
          controller.close();
        }
      });

      const reply = await db.session(() => new Response(body, { status: 201, statusText: "Made", headers: { "content-length": "2" } }), {});

      expect([reply.status, reply.statusText, reply.headers.get("content-length"), await reply.text()]).toEqual([201, "Made", "2", "ab"]);

      for (const type of [undefined, "bytes"] as undefined[]) {
        const open = await db.session(() => new ReadableStream({ type, cancel }), {});

        await open.cancel("left");
        expect(cancel).toHaveBeenLastCalledWith("left");
      }
    });

    it("will leave what it need not or can not read", async () => {
      const db = Store.new();
      const fetched = Object.defineProperty(new Response("x"), "url", { value: "http://x/" });
      const bound = Object.assign(new Response("x"), { [Symbol.for("@expressive/orm.bound")]: true });
      const used = new Response("x");
      const locked = new ReadableStream();

      await used.text();
      locked.getReader();

      for (const value of [fetched, bound, used, locked, new Response(null, { status: 204 }), { body: pulled() }, null])
        expect(await db.session(() => value, {})).toBe(value);

      const plain = pulled();

      expect(await db.session(() => plain)).toBe(plain);
    });

    it("will read bytes in growing chunks, each as soon as it comes", async () => {
      const db = Store.new();
      const size = 1024 * 1024 + 10;
      const whole = await db.session(() => new Response(new Blob([new Uint8Array(size).fill(7)]).stream()), {});
      const bytes = new Uint8Array(await whole.arrayBuffer());

      expect([bytes.length, bytes.every(byte => byte === 7)]).toEqual([size, true]);

      const small = await db.session(() => pulled("bytes"), {});

      expect((await small.getReader().read()).value.buffer.byteLength).toBe(1);

      const asked: number[] = [];
      let left = 8;

      const filled = await db.session(() => new ReadableStream({
        type: "bytes",
        pull(controller) {
          const { byobRequest } = controller;
          const { byteLength } = byobRequest!.view!;

          if (left--) {
            asked.push(byteLength / 1024);
            return byobRequest!.respond(byteLength);
          }

          controller.close();
        }
      }), {});

      await new Response(filled).arrayBuffer();
      expect(asked).toEqual([16, 32, 64, 128, 256, 256, 256, 256]);

      for (const type of [undefined, "bytes"] as undefined[]) {
        let send!: ReadableStreamDefaultController;
        const slow = await db.session(() => new ReadableStream({ type, start: controller => void (send = controller) }), {});
        const reader = slow.getReader();

        for (const tick of ["one", "two"]) {
          const read = reader.read();

          send.enqueue(encode(tick));
          expect(new TextDecoder().decode((await read).value)).toBe(tick);
        }

        const last = reader.read();

        send.close();
        expect((await last).done).toBe(true);
      }
    });

    it("will pass on an error from it", async () => {
      const db = Store.new();

      for (const type of [undefined, "bytes"] as undefined[]) {
        const broken = await db.session(() => new ReadableStream({ type, pull() { throw new Error("broke"); } }, { highWaterMark: 0 }), {});

        await expect(broken.getReader().read()).rejects.toThrow("broke");
      }
    });
  });

  it("will share entities within a session", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });

    await db.session(async () => {
      expect(await User.get(id)).toBe(await User.get(id));
      expect(db._types()).toContain(User);
    });

    await db.close();
  })

  it("will return what fn returns", async () => {
    const db = Store.new([User]);

    expect(await db.session(() => 3)).toBe(3);
    await expect(db.session(() => { throw new Error("nope") })).rejects.toThrow("nope");

    await db.close();
  })

  it("will run a query fn returns, and one begun outside any session, on its client", async () => {
    const db = Clients.new([User]);
    const outside = new AsyncResource("outside");
    const [client, other] = [{}, {}];
    const used: unknown[] = [];
    const select = db.select.bind(db);

    db.select = async (...args) => {
      const rows = await select(...args);
      used.push(db._session()?.client);
      return rows;
    };

    await db.session(() => User.query(), client);

    let query!: Type.Query<User>;

    await db.session(async () => {
      query = User.query();
      await outside.runInAsyncScope(() => query.then());
    }, client);

    await expect(query).rejects.toThrow("This session has ended");
    await Store.new().session(() => { query = User.query(); }, client);
    await query;

    await db.session(async () => { await query; }, other);
    await db.session(() => { query = User.query(); });
    await query;
    await User.query();
    expect(used).toEqual([client, client, undefined, other, undefined, undefined]);

    await db.close();
  })

  it("will expose the client to the driver", async () => {
    const db = Store.new();
    const client = {};
    const other = {};

    expect(db._session()).toBeUndefined();

    await db.session(async () => {
      expect(db._session()!.client).toBe(client);

      await db.session(() => {
        expect(db._session()!.client).toBe(client);
      });

      await db.session(() => {
        expect(db._session()!.client).toBe(other);
      }, other);
    }, client);

    await db.session(() => {
      expect(db._session()!.client).toBeUndefined();
    });

    await db.close();
  })

  it("will start a fresh identity map when nested", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });

    await db.session(async () => {
      const outer = await User.get(id);
      const inner = await db.session(() => User.get(id));

      expect(inner).not.toBe(outer);
    });

    await db.close();
  })

  it("will hold a transaction per client", async () => {
    const db = Clients.new();
    const a = {};
    const b = {};
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);

    const first = db.session(() => db.transaction(async () => {
      order.push("a1");
      await held;
      order.push("a1 done");
    }), a);

    await new Promise(res => setTimeout(res));

    const second = db.session(() => db.transaction(() => { order.push("b") }), b);
    const third = db.session(() => db.transaction(() => { order.push("a2") }), a);

    await second;
    expect(order).toEqual(["a1", "b"]);

    release();
    await Promise.all([first, third]);
    expect(order).toEqual(["a1", "b", "a1 done", "a2"]);

    await db.close();
  })

  it("will lock a session on the connection's own client", async () => {
    const db = Clients.new();
    const client = {};
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);

    db._client = client;

    const outside = db.transaction(async () => {
      order.push("outside");
      await held;
      order.push("outside done");
    });

    await new Promise(res => setTimeout(res));

    const inside = db.session(() => db.transaction(() => { order.push("inside") }), client);

    await new Promise(res => setTimeout(res));
    expect(order).toEqual(["outside"]);

    release();
    await Promise.all([outside, inside]);
    expect(order).toEqual(["outside", "outside done", "inside"]);

    await db.close();
  })

  it("will keep a transaction to the client it opened on", async () => {
    const db = Clients.new();
    const a = {};
    const b = {};
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);

    const other = db.session(() => db.transaction(async () => {
      order.push("b1");
      await held;
      order.push("b1 done");
    }), b);

    await new Promise(res => setTimeout(res));

    await db.session(() => db.transaction(async () => {
      const outer = db._journal();

      expect(outer).toBeDefined();

      const inner = db.session(async () => {
        expect(db._journal()).toBeUndefined();

        await db.transaction(() => {
          order.push("b2");
          expect(db._journal()).not.toBe(outer);
        });
      }, b);

      await db.transaction(() => {
        expect(db._journal()).toBe(outer);
      });

      await new Promise(res => setTimeout(res));
      expect(order).toEqual(["b1"]);

      release();
      await inner;
    }), a);

    await other;
    expect(order).toEqual(["b1", "b1 done", "b2"]);

    await db.close();
  })

  it("will rejoin a client's transaction after a nested one on another", async () => {
    const db = Clients.new();
    const a = {};
    const b = {};

    const found = await db.session(() => db.transaction(async () => {
      const outer = db._journal();

      return db.session(() => db.transaction(() => (
        db.session(async () => {
          await db.select("item", []);
          return db._journal() === outer;
        }, a)
      )), b);
    }), a);

    expect(found).toBe(true);

    await db.transaction(async () => {
      await db.select("item", []);
      expect(db._journal()).toBeDefined();
    });

    await db.close();
  })

  it("will let the driver refuse a client before fn runs", async () => {
    class Picky extends Store {
      _admit(client: object){
        if (!("query" in client))
          throw new TypeError("Picky takes a client with query.");
      }
    }

    const db = Picky.new();
    const fn = vi.fn();

    await expect(db.session(fn, {})).rejects.toThrow("Picky takes a client with query.");
    expect(fn).not.toHaveBeenCalled();
    await expect(db.session(() => 1, { query(){} })).resolves.toBe(1);

    await db.close();
  })

  it("will join a transaction another connection opened on the same handle", async () => {
    const handle = {};
    const a = Clients.new();
    const b = Clients.new();

    a._client = handle;
    b._client = handle;

    await a.transaction(async () => {
      await b.select("item", []);
      expect(b._journal()).toBe(a._journal());
    });

    const c = {};

    await a.session(() => a.transaction(() => (
      b.session(async () => {
        await b.select("item", []);
        expect(b._journal()).toBe(a._journal());
      }, c)
    )), c);

    await a.close();
    await b.close();
  })

  it("will refuse to sync when awaited inside a transaction on its handle", async () => {
    const handle = {};
    const sync = vi.fn(async () => {});

    class Synced extends Clients {
      sync = sync;
    }

    const a = Clients.new();
    const b = Synced.new();

    a._client = handle;
    b._client = handle;

    await expect(a.transaction(async () => { await b })).rejects.toThrow("Synced can't sync inside a transaction - await it before one, or sync from a deploy step.");
    expect(sync).not.toHaveBeenCalled();

    await b;
    expect(sync).toHaveBeenCalledTimes(1);

    await a.close();
    await b.close();
  })

  it("will refuse to wait inside a transaction for a sync started outside", async () => {
    const handle = {};

    class Synced extends Clients {
      sync = vi.fn(async () => {
        await this.select("item", []);
      });
    }

    const a = Clients.new();
    const b = Synced.new();
    let enter!: () => void;
    let proceed!: () => void;
    const entered = new Promise<void>(res => enter = res);
    const gate = new Promise<void>(res => proceed = res);

    a._client = handle;
    b._client = handle;

    const transaction = a.transaction(async () => {
      enter();
      await gate;
      await b;
    });

    await entered;

    const outside = Promise.resolve(b);

    await new Promise(res => setTimeout(res));
    proceed();

    await expect(transaction).rejects.toThrow("Synced can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;
    expect(b.sync).toHaveBeenCalledTimes(1);

    await a.close();
    await b.close();
  })

  it("will refuse to wait for a sync started outside from a session on another client inside a transaction", async () => {
    const handle = {};

    class Synced extends Clients {
      sync = vi.fn(async () => {
        await this.select("item", []);
      });
    }

    const a = Clients.new();
    const b = Synced.new();
    let enter!: () => void;
    let proceed!: () => void;
    const entered = new Promise<void>(res => enter = res);
    const gate = new Promise<void>(res => proceed = res);

    a._client = handle;
    b._client = handle;

    const transaction = a.transaction(async () => {
      enter();
      await gate;
      await b.session(async () => { await b }, {});
    });

    await entered;

    const outside = Promise.resolve(b);

    await new Promise(res => setTimeout(res));
    proceed();

    await expect(transaction).rejects.toThrow("Synced can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;
    expect(b.sync).toHaveBeenCalledTimes(1);

    await a.close();
    await b.close();
  })

  it.fails("will finish a statement begun before a transaction that awaits it", async () => {
    class User extends Type { name = str(); }

    const db = Memory.new({ User });
    const count = User.count();

    await expect(Promise.race([
      db.transaction(() => count),
      new Promise(res => setTimeout(res, 50, "waiting"))
    ])).resolves.toBe(0);
  })

  it("will refuse a statement begun after its transaction ended", async () => {
    const handle = {};
    const a = Clients.new();
    const b = Clients.new();
    const other = Clients.new();
    const ended = "This transaction has ended";
    let resume!: () => void;
    let late!: Promise<unknown>;

    a._client = handle;
    b._client = handle;

    await a.transaction(async () => {
      late = new Promise<void>(res => resume = res).then(async () => {
        await expect(b.select("item", [])).rejects.toThrow(ended);
        await expect(a.transaction(async () => {})).rejects.toThrow(ended);
        await other.select("item", []);
        await a.session(() => a.select("item", []), {});
      });
    });

    resume();
    await late;
    await a.select("item", []);

    await a.close();
    await b.close();
    await other.close();
  })

  it("will refuse a statement left to begin while its transaction commits", async () => {
    class Slow extends Clients {
      protected async transact<T>(fn: () => Promise<T>){
        const result = await fn();

        await new Promise(res => setTimeout(res, 5));
        return result;
      }
    }

    const db = Slow.new();
    let late!: Promise<unknown>;

    await db.transaction(async () => {
      late = new Promise(res => setTimeout(res)).then(() => db.select("item", []));
      late.catch(() => {});
    });

    await expect(late).rejects.toThrow("This transaction has ended");
    await db.close();
  })

  it("will refuse a query in a stream read after its transaction ended", async () => {
    class User extends Type { name = str(); }

    const db = Memory.new({ User });
    const pulled = () => new ReadableStream({
      async pull(into) {
        into.enqueue(await User.query());
        into.close();
      }
    }, { highWaterMark: 0 });

    const stream = await db.transaction(pulled);
    const reply = await db.transaction(() => new Response(pulled(), { status: 201 }));
    const rows = await db.transaction(async function* () { yield User.query(); });
    const nested = await db.transaction(() => db.transaction(pulled));

    expect(reply.status).toBe(201);

    for (const read of [stream.getReader().read(), reply.text(), rows.next(), nested.getReader().read()])
      await expect(read).rejects.toThrow("This transaction has ended");

    await db.close();
  })

  it("will read a changed row heard in the context of a transaction that ended", async () => {
    let hear!: (change: Connection.Change) => void;
    let resume!: () => void;
    let late!: Promise<unknown>;

    class Live extends Clients {
      subscribe(listener: typeof hear){
        hear = listener;
        return () => {};
      }
    }

    class User extends Type { name = str(); }

    const db = Live.new({ User });
    const user = await db.transaction(async () => {
      late = new Promise<void>(res => resume = res).then(() => hear({ table: "user", op: "update", id: 1 }));
      return User.new({ name: "Gabe" });
    });

    await db.update("user", 1, { name: "Bob" });
    resume();
    await late;
    await vi.waitFor(() => expect(user.name).toBe("Bob"));
    await db.close();
  })

  it("will run transactions one at a time on a driver that ignores the client", async () => {
    class Plain extends Store {
      async select(...args: Parameters<Connection["select"]>){
        await this.idle();
        return super.select(...args);
      }

      protected async transact<T>(fn: () => Promise<T>){
        return fn();
      }
    }

    const db = Plain.new();
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);

    const first = db.session(() => db.transaction(async () => {
      order.push("a");
      await held;
      order.push("a done");
    }), {});

    await new Promise(res => setTimeout(res));

    const second = db.session(() => db.transaction(() => { order.push("b") }), {});

    await new Promise(res => setTimeout(res));
    expect(order).toEqual(["a"]);

    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["a", "a done", "b"]);

    await db.close();
  })

  it("will sync when awaited in a session on a driver that ignores the client", async () => {
    const sync = vi.fn(async () => {});

    class Plain extends Store {
      sync = sync;
    }

    const db = Plain.new();

    await db.session(async () => { await db }, {});
    expect(sync).toHaveBeenCalledTimes(1);

    await db.close();
  })

  it("will sync when awaited in a session on the connection's own handle", async () => {
    const sync = vi.fn(async () => {});
    const own = {};

    class Synced extends Clients {
      sync = sync;
    }

    const db = Synced.new();

    db._client = own;

    await db.session(async () => { await db }, own);
    expect(sync).toHaveBeenCalledTimes(1);

    await db.close();
  })

  it("will reject a client that is not an object", async () => {
    const db = Store.new();

    await expect(db.session(() => {}, "tenant")).rejects.toThrow("A session client is the driver's handle, an object - not string.");
    await expect(db.session(() => 1, () => {})).resolves.toBe(1);

    await db.close();
  })

  it("will refuse to sync when awaited inside a session with a client", async () => {
    const sync = vi.fn(async () => {});

    class Synced extends Clients {
      sync = sync;
    }

    const db = Synced.new();

    await expect(db.session(async () => { await db }, {})).rejects.toThrow("Synced can't sync inside a session - await it outside one, or sync from a deploy step.");
    expect(sync).not.toHaveBeenCalled();

    await db.session(async () => { await db });
    expect(sync).toHaveBeenCalledTimes(1);

    await db.close();
  })

  it("will join an outside sync when awaited inside a session", async () => {
    let finish!: () => void;
    const sync = vi.fn(() => new Promise<void>(resolve => finish = resolve));

    class Synced extends Clients {
      sync = sync;
    }

    const db = Synced.new();
    const outside = Promise.resolve(db);

    await new Promise(res => setTimeout(res));

    const inside = db.session(async () => { await db }, {});

    finish();
    await Promise.all([outside, inside]);

    expect(sync).toHaveBeenCalledTimes(1);

    await db.close();
  })

  it("will keep an entity a nested session deleted", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });

    await db.session(async () => {
      const user = await User.get(id);

      await db.session(() => User.delete(id));

      expect(User.get(id)).toBe(user);
      expect(user.get(null)).toBe(false);
      await expect(User.one({ id }, false)).resolves.toBeUndefined();
    });

    await db.close();
  })

  it("will keep its map for work that outlives it", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });
    let later!: Promise<User>;

    await db.session(() => {
      later = new Promise(res => setTimeout(res)).then(() => User.get(id));
    });

    await expect(later).resolves.toMatchObject({ name: "Gabe" });
    expect(db._loaded.get(User)?.get(id)).toBeUndefined();

    await db.close();
  })

  it("will refuse its client to work that outlives it, unless in a session of its own", async () => {
    const db = Clients.new([User]);
    const client = {};
    const wait = () => new Promise(res => setTimeout(res));
    const work: Promise<unknown>[] = [];

    await User.insert({ name: "Gabe" });

    const run = (fn: () => unknown) => work.push(Promise.allSettled([wait().then(fn)]).then(([result]) => result.status));

    await db.session(async () => {
      await db.session(() => {
        run(() => User.query());
        run(() => db.transaction(() => User.query()));
        run(() => db.session(() => User.query()));
        run(() => db.session(() => User.query(), client));
      });

      await expect(User.query()).resolves.toHaveLength(1);
    }, client);

    await expect(Promise.all(work)).resolves.toEqual(["rejected", "rejected", "rejected", "fulfilled"]);
    await expect(User.query()).resolves.toHaveLength(1);

    await db.close();
  })

  it("will stay open for work handed over, the response sent before it", async () => {
    const db = Clients.new([User]);
    const wait = (ms = 0) => new Promise(res => setTimeout(res, ms));
    const log: string[] = [];

    function respond(handle: (later: (task: Promise<unknown>) => void) => unknown){
      let ended!: Promise<unknown>;

      const response = new Promise<unknown>((resolve, reject) => {
        const background: Promise<unknown>[] = [];

        ended = db.session(async () => {
          try {
            resolve(await handle(task => background.push(Promise.allSettled([task]))));
          }
          catch (error) {
            reject(error);
          }

          while (background.length)
            await background.pop();
        }, {}).catch(reject).then(() => log.push("end"));
      });

      return { response, ended };
    }

    let forgotten!: Promise<unknown>;
    let release!: () => void;
    let proceed!: () => void;

    const released = new Promise<void>(resolve => (release = resolve));
    const responded = new Promise<void>(resolve => (proceed = resolve));
    const ok = respond(async later => {
      later(Promise.reject(new Error("failed task")));
      later(responded.then(async () => {
        await User.insert({ name: "log" });
        log.push("log");
        later(wait(5).then(() => User.insert({ name: "nested" })).then(() => log.push("nested")));
      }));
      forgotten = released.then(() => User.insert({ name: "forgotten" }));
      await wait(1);
      return "ok";
    });

    await expect(ok.response).resolves.toBe("ok");
    log.push("response");
    proceed();
    await ok.ended;

    expect(log).toEqual(["response", "log", "nested", "end"]);

    release();
    await expect(forgotten).rejects.toThrow("This session has ended");
    expect((await User.query()).map(row => row.name).sort()).toEqual(["log", "nested"]);

    const failed = respond(() => { throw new Error("handler") });

    await expect(failed.response).rejects.toThrow("handler");
    await failed.ended;
    await db.close();
  })

  it("will end an open transaction before resolving, even one never settling", async () => {
    const db = Clients.new([User]);
    const undone = vi.fn();
    let work!: Promise<unknown>;

    await db.session(() => {
      work = db.transaction(() => {
        db._journal()!.undo.push(undone);
        return new Promise(() => {});
      });
      work.catch(() => {});

      return vi.waitFor(() => expect(db._transactions.size).toBe(1));
    }, {});

    expect(undone).toHaveBeenCalled();
    expect(db._transactions.size).toBe(0);
    await expect(work).rejects.toThrow("This session has ended");

    await db.close();
  })

  it("will run a job in a session of its own past the end of the request's", async () => {
    const db = Clients.new([User]);
    const [request, own] = [{}, {}];
    const used: unknown[] = [];
    const insert = db.insert.bind(db);
    let job!: Promise<unknown>;

    db.insert = (...args) => {
      used.push(db._session()?.client);
      return insert(...args);
    };

    await db.session(async () => {
      job = db.session(async () => {
        await new Promise(res => setTimeout(res));
        await User.insert({ name: "job" });
      }, own);
    }, request);

    await job;
    expect(used).toEqual([own]);

    await db.close();
  })

  it("will not destroy session entities on close", async () => {
    const db = Store.new([User]);
    const { id } = await User.insert({ name: "Gabe" });
    const user = await db.session(() => User.get(id));
    const destroyed = vi.fn();

    user.set(null, destroyed);
    await db.close();

    expect(destroyed).not.toHaveBeenCalled();
  })

  it("will throw without AsyncLocalStorage", async () => {
    vi.resetModules();
    vi.spyOn(process, "getBuiltinModule" as any).mockReturnValue(undefined);

    try {
      const { Memory } = await import('./memory');
      const db = Memory.new();

      await expect(db.session(() => {})).rejects.toThrow("Sessions need AsyncLocalStorage from process.getBuiltinModule, which this runtime does not provide.");
    }
    finally {
      vi.restoreAllMocks();
      vi.resetModules();
    }
  })
})

describe("transaction", () => {
  it("will throw without driver support", async () => {
    const db = Store.new();

    await expect(db.transaction(() => {})).rejects.toThrow("Store does not support transactions.");
  })

  it("will throw without AsyncLocalStorage", async () => {
    vi.resetModules();
    vi.spyOn(process, "getBuiltinModule" as any).mockReturnValue(undefined);

    try {
      const { Memory } = await import('./memory');
      const db = Memory.new();

      await expect(db.transaction(() => {})).rejects.toThrow("Transactions need AsyncLocalStorage from process.getBuiltinModule, which this runtime does not provide.");
    }
    finally {
      vi.restoreAllMocks();
      vi.resetModules();
    }
  })
})

describe("on delete, after", () => {
  function setup(){
    const db = Memory.new();

    class Upload extends Type {
      static connection = db;
      path = str();
    }

    return { db, Upload };
  }

  async function seed(Upload: ReturnType<typeof setup>["Upload"], ...paths: string[]){
    for (const path of paths)
      await Upload.insert({ path });
  }

  it("will run after instance delete", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({ delete: row => () => didDelete(row) });

    const upload = await Upload.get(1);

    await upload.delete();

    expect(didDelete).toHaveBeenCalledTimes(1);
    expect(didDelete).toHaveBeenCalledWith({ id: 1, path: "a.png" });
  })

  it("will run after static delete by id", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png", "b.png");
    Upload.on({ delete: row => () => didDelete(row) });

    await Upload.delete(2);

    expect(didDelete).toHaveBeenCalledWith({ id: 2, path: "b.png" });
  })

  it("will give a dev server what removes a hook", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();
    const own = vi.fn();

    await seed(Upload, "a.png");
    (globalThis as any)[Symbol.for("@expressive/mvc.own")] = own;
    Upload.on({ delete: row => () => didDelete(row) });
    delete (globalThis as any)[Symbol.for("@expressive/mvc.own")];

    expect(own).toHaveBeenCalledTimes(1);
    own.mock.calls[0][0]();
    await Upload.delete(1);

    expect(didDelete).not.toHaveBeenCalled();
  })

  it("will run after remove called directly", async () => {
    const { db, Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({ delete: row => () => didDelete(row) });

    await db.remove("upload", 1);

    expect(didDelete).toHaveBeenCalledWith({ id: 1, path: "a.png" });
  })

  it("will not run or select for a delete by filter", async () => {
    const { db, Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png", "b.png", "c.txt");
    Upload.on({ delete: row => () => didDelete(row) });

    void db.select;
    const select = vi.spyOn(db, "select");

    expect(await Upload.delete({ path: isLike("%.png") })).toBe(2);
    expect(didDelete).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  })

  it("will pass relations as ids", async () => {
    const db = Memory.new();
    const didDelete = vi.fn();

    class User extends Type {
      static connection = db;
      name = str();
    }

    class File extends Type {
      static connection = db;
      owner = one(User);
    }

    await User.insert({ name: "Gabe" });
    await File.insert({ owner: 1 });
    File.on({ delete: row => () => didDelete(row) });

    await File.delete(1);

    expect(didDelete).toHaveBeenCalledWith({ id: 1, owner: 1 });
  })

  it("will await the handler", async () => {
    const { Upload } = setup();
    const done = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({
      delete: () => async () => {
        await new Promise(resolve => setTimeout(resolve, 1));
        done();
      }
    });

    await Upload.delete(1);

    expect(done).toHaveBeenCalled();
  })

  it("will run every registration", async () => {
    const { Upload } = setup();
    const first = vi.fn();
    const second = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({ delete: row => () => first(row) });
    Upload.on({ delete: row => () => second(row) });
    Upload.on({});

    await Upload.delete(1);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  })

  it("will stop when removed", async () => {
    const { db, Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png", "b.png");

    const release = Upload.on({ delete: row => () => didDelete(row) });

    expect(release()).toBe(true);

    void db.select;
    const select = vi.spyOn(db, "select");

    await Upload.delete(1);
    await Upload.delete({ path: "b.png" });

    expect(didDelete).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  })

  it("will not select without a hook", async () => {
    const { db, Upload } = setup();

    await seed(Upload, "a.png", "b.png");

    void db.select;
    const select = vi.spyOn(db, "select");

    await Upload.delete(1);
    await Upload.delete({ path: "b.png" });

    expect(select).not.toHaveBeenCalled();
  })

  it("will not run for a missing row", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();

    Upload.on({ delete: row => () => didDelete(row) });

    await Upload.delete(1);

    expect(didDelete).not.toHaveBeenCalled();
  })

  it("will log and not reject when a handler throws", async () => {
    const { Upload } = setup();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const after = vi.fn();
    const thrown = new Error("nope");

    await seed(Upload, "a.png");
    Upload.on({ delete: () => () => { throw thrown } });
    Upload.on({ delete: row => () => after(row) });

    await expect(Upload.delete(1)).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(thrown);
    expect(after).toHaveBeenCalled();
    expect(await Upload.count()).toBe(0);

    error.mockRestore();
  })

  it("will run after commit", async () => {
    const { db, Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png", "b.png");
    Upload.on({ delete: row => () => didDelete(row) });

    await db.transaction(async () => {
      await Upload.delete(1);
      await (await Upload.get(2)).delete();
      expect(didDelete).not.toHaveBeenCalled();
    });

    expect(didDelete).toHaveBeenCalledTimes(2);
  })

  it("will not run after rollback", async () => {
    const { db, Upload } = setup();
    const didDelete = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({ delete: row => () => didDelete(row) });

    await expect(db.transaction(async () => {
      await Upload.delete(1);
      throw new Error("rollback");
    })).rejects.toThrow("rollback");

    expect(didDelete).not.toHaveBeenCalled();
    expect(await Upload.count()).toBe(1);
  })

  it("will use the connection after commit", async () => {
    const { db, Upload } = setup();

    await seed(Upload, "a.png", "a.png.thumb");
    Upload.on({
      delete: ({ path }) => async () => {
        const [thumb] = await Upload.query({ path: `${path}.thumb` });
        await Upload.delete(thumb.id);
      }
    });

    await db.transaction(() => Upload.delete(1));

    expect(await Upload.count()).toBe(0);
  })

  it("will await handlers and not reject a transaction", async () => {
    const { db, Upload } = setup();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const done = vi.fn();

    await seed(Upload, "a.png");
    Upload.on({
      delete: () => async () => {
        await new Promise(resolve => setTimeout(resolve, 1));
        done();
        throw new Error("nope");
      }
    });

    await expect(db.transaction(() => Upload.delete(1))).resolves.toBeUndefined();

    expect(done).toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(await Upload.count()).toBe(0);

    error.mockRestore();
  })

  it("will not run for another connection", async () => {
    const { Upload } = setup();
    const other = Memory.new();
    const didDelete = vi.fn();

    class Shared extends Type {
      static connection = other;
      static table = "upload";
      path = str();
    }

    await Shared.insert({ path: "a.png" });
    Upload.on({ delete: row => () => didDelete(row) });

    await Shared.delete(1);

    expect(didDelete).not.toHaveBeenCalled();
  })
})

describe("on delete", () => {
  function setup(){
    const db = Memory.new();

    class Upload extends Type {
      static connection = db;
      path = str();
    }

    return { db, Upload };
  }

  it("will run before the row is removed", async () => {
    const { Upload } = setup();
    let count: number | undefined;

    await Upload.insert({ path: "a.png" });
    Upload.on({
      async delete(row){
        expect(row).toEqual({ id: 1, path: "a.png" });
        count = await Upload.count();
      }
    });

    await Upload.delete(1);

    expect(count).toBe(1);
    expect(await Upload.count()).toBe(0);
  })

  it("will cancel an instance delete", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();

    await Upload.insert({ path: "a.png" });
    Upload.on({ delete(){ throw new Error("locked") } });
    Upload.on({ delete: row => () => didDelete(row) });

    const upload = await Upload.get(1);

    await expect(upload.delete()).rejects.toThrow("locked");

    expect(upload.get(null)).toBe(false);
    expect(didDelete).not.toHaveBeenCalled();
    expect(await Upload.count()).toBe(1);
  })

  it("will cancel a static delete", async () => {
    const { db, Upload } = setup();
    const later = vi.fn();

    await Upload.insert({ path: "a.png" });
    Upload.on({ async delete(){ throw new Error("locked") } });
    Upload.on({ delete: later });

    await expect(Upload.delete(1)).rejects.toThrow("locked");
    await expect(db.remove("upload", 1)).rejects.toThrow("locked");

    expect(later).not.toHaveBeenCalled();
    expect(await Upload.count()).toBe(1);
  })

  it("will run before after, in order", async () => {
    const { Upload } = setup();
    const calls: string[] = [];

    await Upload.insert({ path: "a.png" });
    Upload.on({ delete: () => () => { calls.push("after") } });
    Upload.on({ delete: () => { calls.push("before 1") } });
    Upload.on({});
    Upload.on({ delete: () => { calls.push("before 2") } });

    await Upload.delete(1);

    expect(calls).toEqual(["before 1", "before 2", "after"]);
  })

  it("will not select for another table", async () => {
    const { db, Upload } = setup();

    class Note extends Type {
      static connection = db;
      text = str();
    }

    await Note.insert({ text: "hi" });
    Upload.on({ delete: vi.fn() });

    void db.select;
    const select = vi.spyOn(db, "select");

    await Note.delete(1);

    expect(select).not.toHaveBeenCalled();
    expect(await Note.count()).toBe(0);
  })

  it("will skip a missing row", async () => {
    const { Upload } = setup();
    const didDelete = vi.fn();

    Upload.on({ delete: didDelete });

    await Upload.delete(1);

    expect(didDelete).not.toHaveBeenCalled();
  })

  it("will stop when removed", async () => {
    const { db, Upload } = setup();
    const gate = vi.fn();
    const effect = vi.fn();

    await Upload.insert({ path: "a.png" });

    const stopBefore = Upload.on({ delete: gate });
    const stopAfter = Upload.on({ delete: row => () => effect(row) });

    expect(stopBefore()).toBe(true);
    expect(stopAfter()).toBe(true);

    void db.select;
    const select = vi.spyOn(db, "select");

    await Upload.delete(1);

    expect(gate).not.toHaveBeenCalled();
    expect(effect).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  })

  it("will not run for a delete by filter", async () => {
    const { Upload } = setup();
    const gate = vi.fn();

    await Upload.insert({ path: "a.png" });
    Upload.on({ delete: gate });

    await Upload.delete({ path: "a.png" });

    expect(gate).not.toHaveBeenCalled();
  })

  it("will roll back a transaction when it throws", async () => {
    const { db, Upload } = setup();
    const effect = vi.fn();

    await Upload.insert({ path: "a.png" });
    await Upload.insert({ path: "b.png" });
    Upload.on({
      delete(row){
        if (row.path == "b.png")
          throw new Error("locked");
      }
    });
    Upload.on({ delete: row => () => effect(row) });

    await expect(db.transaction(async () => {
      await Upload.delete(1);
      await Upload.delete(2);
    })).rejects.toThrow("locked");

    expect(effect).not.toHaveBeenCalled();
    expect(await Upload.count()).toBe(2);
  })

  it("will roll back where a request inside answered a throw, still resolving", async () => {
    const { db, Upload } = setup();
    const failed = () => (globalThis as any)[Symbol.for("@expressive/orm.failed")]();
    const effect = vi.fn();

    await Upload.insert({ path: "a.png" });
    Upload.on({ delete: row => () => effect(row) });

    await expect(db.transaction(async () => {
      await db.transaction(async () => {
        await Upload.delete(1);
        failed();
        await expect(Upload.count()).rejects.toThrow("A request answered in this transaction failed");
      });
      return "reply";
    })).resolves.toBe("reply");

    expect(effect).not.toHaveBeenCalled();
    expect(await Upload.count()).toBe(1);

    failed();
    await db.transaction(() => Upload.delete(1));
    expect(await Upload.count()).toBe(0);
  })

  it("will run inside the transaction", async () => {
    const { db, Upload } = setup();
    const calls: string[] = [];

    await Upload.insert({ path: "a.png" });
    Upload.on({ delete: () => { calls.push("before") } });
    Upload.on({ delete: () => () => { calls.push("after") } });

    await db.transaction(async () => {
      await Upload.delete(1);
      calls.push("inside");
    });

    expect(calls).toEqual(["before", "inside", "after"]);
  })
})

describe("on insert and update", () => {
  function setup(){
    class Stored extends Type {
      path = str();
    }

    class Upload extends Stored {
      static table = "upload";
      size = num();
    }

    const db = Memory.new({ Upload });
    const calls: unknown[] = [];

    return { db, calls, Stored, Upload };
  }

  it("will run a parent's hooks around an insert", async () => {
    const { db, calls, Stored, Upload } = setup();

    Stored.on({
      insert(row){
        if (row.path == "bad")
          throw new Error("nope");

        calls.push(row);

        return () => { calls.push("inserted") };
      }
    });

    await Upload.insert({ path: "a", size: 1 });
    await expect(Upload.insert({ path: "bad", size: 1 })).rejects.toThrow("nope");

    expect(calls).toEqual([{ id: undefined, path: "a", size: 1 }, "inserted"]);
    await expect(db.select("upload", [])).resolves.toEqual([{ id: 1, path: "a", size: 1 }]);
  })

  it("will run around an update by id with the row before and after", async () => {
    const { db, calls, Upload } = setup();

    await Upload.insert({ path: "a", size: 1 });

    const stop = Upload.on({
      update(row, next){
        if (next.size > 9)
          throw new Error("too big");

        calls.push([row.size, next.size, next.path]);

        return () => { calls.push("updated") };
      }
    });

    await Upload.update(1, { size: 2 });
    await expect(Upload.update(1, { size: 10 })).rejects.toThrow("too big");
    await Upload.update(5, { size: 3 });

    expect(calls).toEqual([[1, 2, "a"], "updated"]);
    await expect(db.select("upload", [])).resolves.toEqual([{ id: 1, path: "a", size: 2 }]);

    expect(stop()).toBe(true);
    await Upload.update(1, { size: 10 });

    expect(calls).toHaveLength(2);
  })

  it("will reach a subclass bound by assignment", async () => {
    class Base extends Type {
      name = str();
    }

    class Own extends Base {
      static connection = Memory.new();
    }

    const inserted = vi.fn();

    Base.on({ insert: inserted });
    await Own.insert({ name: "a" });

    expect(inserted).toHaveBeenCalledWith({ id: undefined, name: "a" });
  })
})

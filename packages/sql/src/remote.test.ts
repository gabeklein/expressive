import { afterEach, describe, expect, it, vi } from 'vitest';

import { asc, Connection, equal, isIn, notNull, num, one, Query, Remote, str, Type } from '@expressive/orm';

import { SQLiteConnection } from './sqlite/SQLiteConnection';
import { schema } from './tests/schema';

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

const wire = {
  encode: (value: unknown) => JSON.stringify(value, function(key, item){
    const raw = (this as Record<string, unknown>)[key];
    return raw instanceof Date ? { $date: raw.toISOString() } : item;
  }),
  decode: (text: string) => JSON.parse(text, (_key, item) => (
    item && typeof item == "object" && "$date" in item ? new Date(item.$date) : item
  ))
};

type Floor = "select" | "insert" | "update" | "remove";

const TZ = process.env.TZ;

afterEach(() => {
  if (TZ === undefined)
    delete process.env.TZ;
  else
    process.env.TZ = TZ;
});

async function setup(zone?: string){
  const server = schema();
  const client = schema();
  const host = await SQLiteConnection.new(server.types);

  for (const type of host.using) {
    (type as typeof Ruled).read = () => true;
    (type as typeof Ruled).write = () => true;
  }

  const sent = vi.fn();
  const received = vi.fn();

  async function call(method: Floor, args: unknown[]){
    const request = wire.encode(args);
    const local = process.env.TZ;

    sent(method, wire.decode(request));

    if (zone)
      process.env.TZ = zone;

    try {
      const response = await (host[method] as Function)(...wire.decode(request));
      const reply = wire.encode({ response });

      received(method, wire.decode(reply).response);

      return wire.decode(reply).response;
    }
    catch (error) {
      throw new Error((error as Error).message);
    }
    finally {
      if (zone)
        process.env.TZ = local;
    }
  }

  class Remote extends Connection {
    select(...args: Parameters<Connection["select"]>){
      return call("select", args);
    }

    insert(...args: Parameters<Connection["insert"]>){
      return call("insert", args);
    }

    update(...args: Parameters<Connection["update"]>){
      return call("update", args);
    }

    remove(...args: Parameters<Connection["remove"]>){
      return call("remove", args);
    }
  }

  const remote = await Remote.new(client.types);

  return { server, client, host, remote, sent, received, async close(){ await host.close(); await remote.close(); } };
}

describe("remote", () => {
  it("will round trip plain values through the server", async () => {
    const { client, server, sent, close } = await setup();
    const filed = new Date("2026-01-05T12:00:00.123Z");

    const attorney = await client.Attorney.insert({ name: "Lee", email: "lee@example.com" });
    const claim = await client.Claim.insert({
      attorney: attorney.id,
      filed,
      amount: 12.5,
      count: 3,
      closed: true,
      payment: ["check"]
    });

    const expected = { id: 1, attorney: 1, filed, amount: 12.5, count: 3, closed: true, payment: ["check"] };

    expect(claim).toEqual(expected);
    expect((await client.Claim.one({ id: claim.id })).columns).toEqual(expected);
    expect((await server.Claim.one({ id: claim.id })).columns).toEqual(expected);
    expect(sent).toHaveBeenCalledWith("insert", ["claim", {
      attorney_id: 1,
      filed,
      amount: 12.5,
      count: 3,
      closed: true,
      payment: ["check"]
    }, true, null]);

    await close();
  })

  it("will read rows the server wrote", async () => {
    const { client, server, close } = await setup();
    const filed = new Date("2026-02-01T00:00:00.000Z");

    await server.Attorney.insert({ name: "Kim", email: "kim@example.com" });
    await server.Claim.insert({ attorney: 1, filed, amount: 3.25, closed: false, payment: ["cash"] });

    const [claim] = await client.Claim.query({ filed });

    expect(claim).toEqual({ id: 1, attorney: 1, filed, amount: 3.25, count: undefined, closed: false, payment: ["cash"] });

    await close();
  })

  it("will keep entities live on the client", async () => {
    const { client, server, close } = await setup();

    await server.Attorney.insert({ name: "Kim", email: "kim@example.com" });
    await server.Claim.insert({ attorney: 1, closed: false });
    await server.Claim.insert({ attorney: 1, closed: false });

    const kim = await client.Attorney.get(1);
    const claims = await kim.claims.load();

    await claims[0].set({ closed: true, filed: new Date(0) });
    await claims[1].delete();

    expect(claims[0].attorney).toBe(kim);
    expect(await server.Claim.query()).toEqual([
      { id: 2, attorney: 1, filed: new Date(0), amount: undefined, count: undefined, closed: true, payment: undefined }
    ]);

    await close();
  })

  it.each([
    ["America/New_York", "UTC", [2026, 0, 5], "2026-01-05"],
    ["Asia/Tokyo", "UTC", [2026, 0, 2], "2026-01-02"],
    ["UTC", "Asia/Tokyo", [2026, 0, 2, 23, 30], "2026-01-02"],
    ["Pacific/Kiritimati", "Pacific/Pago_Pago", [2026, 0, 2], "2026-01-02"]
  ] as const)("will carry a calendar day from %s to a server in %s", async (zone, serverZone, parts, text) => {
    process.env.TZ = zone;

    const { client, host, sent, received, close } = await setup(serverZone);
    const [year, month, date, ...time] = parts;
    const given = new Date(year, month, date, ...time);
    const day = new Date(year, month, date);
    const claim = await client.Claim.insert({ due: given });

    expect(sent).toHaveBeenCalledWith("insert", ["claim", { due: text }, true, null]);
    expect(received).toHaveBeenLastCalledWith("insert", { id: 1, attorney_id: null, filed: null, due: text, amount: null, count: null, closed: null, payment: null });
    expect(claim.due).toEqual(day);

    const [found] = await client.Claim.query({ due: day });

    expect(sent).toHaveBeenLastCalledWith("select", ["claim", [["due", "=", text], ["id", "desc", null]], null, 0]);
    expect(found.due).toEqual(day);

    const entity = await client.Claim.get(1);

    await entity.set({ due: "2026-03-01" });

    expect(sent).toHaveBeenLastCalledWith("update", ["claim", 1, { due: "2026-03-01" }]);
    expect(entity.due).toEqual(new Date(2026, 2, 1));

    process.env.TZ = serverZone;

    const db = await (host as SQLiteConnection)["db"]();

    expect(await db.all("SELECT due FROM claim")).toEqual([{ due: "2026-03-01" }]);

    await close();
  })

  it("will reject a portable violation on the client", async () => {
    const { client, sent, close } = await setup();

    await expect(client.Claim.insert({ count: 12.5 })).rejects.toThrow("Value 12.5 out of range for integer.");
    await expect(client.Claim.insert({ amount: 1.234 })).rejects.toThrow("Value 1.234 exceeds scale of 2.");
    expect(sent).not.toHaveBeenCalled();

    await close();
  })

  it("will reject a portable violation on the server", async () => {
    const { remote, server, close } = await setup();

    await expect(remote.insert("claim", { count: 12.5 })).rejects.toThrow("Value 12.5 out of range for integer.");
    await expect(remote.insert("claim", { closed: "yes" })).rejects.toThrow("Value must be a boolean.");
    await expect(remote.select("claim", [["count", "=", 1.5]])).rejects.toThrow("Value 1.5 out of range for integer.");
    expect(await server.Claim.count()).toBe(0);

    await close();
  })

  it("will reject a storage violation on the server", async () => {
    const { client, server, close } = await setup();

    await client.Attorney.insert({ name: "Lee", email: "lee@example.com" });

    await expect(client.Attorney.insert({ name: "Leigh", email: "lee@example.com" })).rejects.toThrow(/UNIQUE/);
    expect(await server.Attorney.count()).toBe(1);

    await close();
  })

  it("will bind the same schema without codecs", async () => {
    const { remote, client, close } = await setup();

    expect(client.Claim.connection).toBe(remote);
    expect(remote._storage(client.Claim.fields.get("amount")!)).toBe("decimal");
    expect(Type.connection).not.toBe(remote);

    await close();
  })

  it.each([
    ["America/New_York", "UTC"],
    ["Asia/Tokyo", "UTC"],
    ["UTC", "Asia/Tokyo"]
  ])("will carry a calendar day through Remote from %s to a server in %s", async (zone, serverZone) => {
    process.env.TZ = zone;

    const server = schema();
    const client = schema();
    const host = await SQLiteConnection.new({ Attorney: server.Attorney, Claim: server.Claim });

    for (const type of host.using) {
      (type as typeof Ruled).read = () => true;
      (type as typeof Ruled).write = () => true;
    }

    const serve = Remote.handle(host);
    const sent = vi.fn();

    await Remote.new({ Attorney: client.Attorney, Claim: client.Claim }, async request => {
      const local = process.env.TZ;

      sent(wire.decode(wire.encode(request)));
      process.env.TZ = serverZone;

      try {
        return wire.decode(wire.encode(await serve(wire.decode(wire.encode(request)))));
      }
      finally {
        process.env.TZ = local;
      }
    });

    const day = new Date(2026, 0, 5);
    const claim = await client.Claim.insert({ due: new Date(2026, 0, 5, 23, 30) });

    expect(sent).toHaveBeenLastCalledWith(expect.objectContaining({ op: "insert", data: { due: "2026-01-05" } }));
    expect(claim.due).toEqual(day);

    const [found] = await client.Claim.query({ due: day });

    expect(found.due).toEqual(day);
    expect((await client.Claim.get(1)).due).toEqual(day);

    await host.close();
  })

  it("will write only while a row matches its rule", async () => {
    class Note extends Ruled {
      owner = num();
      text = str();
    }

    const host = await SQLiteConnection.new({ Note });
    const serve = Remote.handle(host);
    const ask = (request: object) => serve({ v: 1, type: "Note", ...request });
    const give = (owner: number) => Note.update({ id: equal(1) }, { owner });
    const upsert = { op: "insert", data: { id: 1, owner: 1, text: "c" }, conflict: { on: ["id"], update: ["text"] } };

    Note.read = () => true;
    Note.write = () => ({ owner: 1 });

    await Note.insert({ owner: 1, text: "a" });
    await ask({ op: "update", id: 1, data: { text: "b" } });
    await expect(Note.query()).resolves.toMatchObject([{ text: "b" }]);
    await ask(upsert);
    await expect(Note.query()).resolves.toMatchObject([{ text: "c" }]);

    const leave = async () => void await give(2);
    const stop = Note.on({ insert: leave, update: leave, delete: leave });

    await expect(ask({ op: "update", id: 1, data: { text: "x" } })).rejects.toMatchObject({ code: "denied" });
    await give(1);
    await expect(ask({ op: "remove", id: 1 })).rejects.toMatchObject({ code: "denied" });
    await give(1);
    await expect(ask({ ...upsert, data: { id: 1, owner: 1, text: "x" } })).rejects.toMatchObject({ code: "denied" });
    await expect(Note.query()).resolves.toEqual([{ id: 1, owner: 2, text: "c" }]);

    stop();
    await give(1);
    await ask({ op: "remove", id: 1 });
    await expect(Note.query()).resolves.toEqual([]);
    await host.close();
  })

  it("will say when others refer to a row it can't delete", async () => {
    class Author extends Ruled {
      name = str();
    }

    class Post extends Ruled {
      author = one(Author);
    }

    const host = await SQLiteConnection.new({ Author, Post });
    const serve = Remote.handle(host);
    const remove = (type: string, id: number) => serve({ v: 1, op: "remove", type, id });
    const referenced = { code: "referenced", message: "Author is still referenced by other rows.", cause: { message: expect.stringMatching(/FOREIGN KEY/) } };

    await Author.insert({ name: "Ann" });
    await Post.insert({ author: 1 });

    for (const refused of [
      () => Author.delete(1),
      () => Author.delete({ name: "Ann" }),
      async () => (await Author.get(1)).delete(),
      () => Query(where => { where(where(Author)).delete() })
    ])
      await expect(refused()).rejects.toMatchObject(referenced);

    await expect(Post.insert({ author: 9 })).rejects.not.toHaveProperty("code");

    Author.write = Post.write = () => true;
    await expect(remove("Author", 1)).rejects.toMatchObject(referenced);
    await expect((Author as any).server({ address: "/api/author" })({ v: 1, op: "remove", id: 1 })).resolves.toEqual({
      error: { code: "referenced", message: referenced.message }
    });

    Author.write = () => ({ name: "Ann" });
    await expect(remove("Author", 1)).rejects.toMatchObject(referenced);

    Author.write = () => ({ name: "Ben" });
    await expect(remove("Author", 1)).rejects.toMatchObject({ code: "denied" });

    const stop = Post.on({ delete: () => Post.insert({ author: 9 }).then(() => {}) });

    await expect(remove("Post", 1)).rejects.toMatchObject({ code: "failed" });
    stop();
    await remove("Post", 1);

    Author.write = () => true;
    await Author.insert({ name: "Ben" });
    await Post.insert({ author: 1 });

    const unhook = Author.on({ delete: ({ id }) => id == 2 ? Author.delete(1) : undefined });

    await expect(remove("Author", 2)).rejects.toMatchObject({ code: "failed" });
    unhook();
    await remove("Author", 2);
    await expect(Author.count()).resolves.toBe(1);
    await host.close();
  })

  it("will allow what any filter of a rule's list does", async () => {
    class Author extends Ruled {
      name = str();
      org = num(null);
    }

    class Post extends Ruled {
      author = one(Author);
      editor = one(Author, null);
      title = str();
    }

    const host = await SQLiteConnection.new({ Author, Post });
    const serve = Remote.handle(host);
    const ask = (request: object) => serve({ v: 1, type: "Post", ...request });
    const ann = await Author.insert({ name: "Ann", org: 1 });
    const ben = await Author.insert({ name: "Ben" });

    await Post.insert({ author: ann.id, editor: ben.id, title: "One" });
    await Post.insert({ author: ben.id, editor: ann.id, title: "Two" });
    await Post.insert({ author: ben.id, title: "Three" });

    Post.read = Post.write = () => [{ author: ann.id }, { author: ben.id, editor: notNull() }];
    Author.read = () => [{ org: 1, name: "Zed" }, { org: null, name: isIn(["Ben", "Cy"]) }];

    await expect(ask({ op: "select", where: [["id", "asc"]] })).resolves.toMatchObject([{ title: "One" }, { title: "Two" }]);
    await expect(ask({ op: "select", where: [["title", "=", "Three"]] })).resolves.toEqual([]);

    const served = await (Post as any).server({ address: "/api/post" })({
      v: 1,
      op: "query",
      args: [],
      tree: {
        tables: [{ type: "Post" }, { from: [0, "editor"] }],
        where: [],
        order: [[[0, "id"], "asc"]],
        returns: { m: [["title", { f: [0, "title"] }], ["editor", { f: [1, "name"] }]], n: [] }
      }
    });

    expect(served).toEqual({ data: [{ title: "One", editor: "Ben" }, { title: "Two" }] });

    await ask({ op: "update", id: 2, data: { title: "2" } });
    await expect(ask({ op: "update", id: 3, data: { title: "3" } })).rejects.toMatchObject({ code: "denied" });
    await expect(ask({ op: "remove", id: 3 })).rejects.toMatchObject({ code: "denied" });
    await expect(ask({ op: "update", id: 1, data: { author: ben.id, editor: null } })).rejects.toMatchObject({ code: "denied" });
    await ask({ op: "update", id: 1, data: { author: ben.id } });
    await ask({ op: "remove", id: 1 });
    await expect(Post.query({ id: asc() })).resolves.toMatchObject([{ title: "2" }, { title: "Three" }]);
    await host.close();
  })

  it("will serve a SQL connection without leaking it", async () => {
    const server = schema();
    const host = await SQLiteConnection.new({ Attorney: server.Attorney, Claim: server.Claim });

    for (const type of host.using) {
      (type as typeof Ruled).read = () => true;
      (type as typeof Ruled).write = () => true;
    }

    const serve = Remote.handle(host);

    await expect(serve({ v: 1, op: "insert", type: "Attorney", data: { name: "Lee", email: "lee@example.com" } })).resolves.toBeUndefined();

    const error = await serve({ v: 1, op: "insert", type: "Attorney", data: { name: "Leigh", email: "lee@example.com" } }).catch(e => e) as Error & { cause: Error };

    expect(error.message).toBe("Request failed.");
    expect(error.cause.message).toMatch(/UNIQUE/);

    await expect(serve({ v: 1, op: "select", type: "Claim", where: [["count", "IN", Array.from({ length: 40000 }, (_, i) => i)]] })).rejects.toThrow("Malformed request.");
    await expect(server.Attorney.count()).resolves.toBe(1);

    await host.close();
  })
})

import { Context, Model } from '@expressive/mvc';
import { describe, expect, it, vi } from 'vitest';

import type { Connection } from './Connection';
import { Memory } from './memory';
import { lazy, one } from './one';
import { Query } from './query/Query';
import { Type } from './Type';
import { str } from './fields';
import { asc, equal, isIn, notEqual } from './where';

function caught(read: () => unknown){
  try {
    return read();
  }
  catch (thrown) {
    return thrown;
  }
}

async function rejects(pending: unknown){
  const release = Model.on({ catch(){} });

  try {
    return await Promise.resolve(pending).then(() => undefined, error => error);
  }
  finally {
    release();
  }
}

function spy<K extends "select" | "insert" | "update" | "remove">(connection: Connection, key: K) {
  void connection[key];
  return vi.spyOn(connection, key);
}

function connect(){
  return class Table extends Type {
    static connection = Memory.new();
  }
}

describe("get", () => {
  it("will eager load relation", async () => {
    class Table extends connect() {}

    class User extends Table {
      static table = "user";
      name = str();
    }

    class Post extends Table {
      static table = "post";
      title = str();
      user = one(User);
    }

    await Table.connection.insert("user", { name: "John Doe" });
    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });

    const post = await Post.get(1);

    expect(post.id).toBe(1);
    expect(post.user).toBeInstanceOf(User);
    expect(post.user.id).toBe(1);
    expect(post.user.name).toBe("John Doe");
  });

  it("will be undefined if optional", async () => {
    class User extends connect() {
      static table = "user";
      name = str();
    }

    class Post extends User {
      static table = "post";
      title = str();
      user = one(User, null);
    }

    await Post.connection.insert("post", { title: "Hello World", user_id: null });

    const post = await Post.get(1);

    expect(post.id).toBe(1);
    expect(post.user).toBeUndefined();
  });

  it("will throw if required relation is missing", async () => {
    class User extends connect() {
      name = str();
    }

    class Post extends User {
      static table = "post";
      user = one(User);
    }

    await Post.connection.insert("post", { name: "Hello World" });

    await expect(rejects(Post.get(1))).resolves.toEqual(new Error("Missing required relation: User"));
  });

  it("will annotate failed relation", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject(new Error("offline")) });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User);
    }

    await db.insert("post", { user_id: 9 });

    await expect(rejects(Post.get(1))).resolves.toEqual(new Error("Failed to load relation User for user: offline"));
  });

  it("will pass through non-error rejection", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject("offline") });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User);
    }

    await db.insert("post", { user_id: 9 });

    await expect(rejects(Post.get(1))).resolves.toBe("offline");
  });
})

describe("insert", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = User.insert({ name: "John Doe" });

  it("will insert relation by id", async () => {
    const user = await ready;
    const post = await Post.insert({ title: "Hello World", user: user.id });

    expect(post.user).toBe(user.id);
  })

  it("will insert relation by row", async () => {
    const user = await ready;
    const post = await Post.insert({ title: "Hello World", user });

    expect(post.user).toBe(user.id);
  })

  it("will insert relation by instance", async () => {
    const user = await User.get((await ready).id);
    const post = await Post.insert({ title: "Hello World", user });

    expect(post.user).toBe(user.id);
  })

  it("will throw if required relation is missing", async () => {
    // @ts-expect-error
    const post = Post.insert({ title: "Hello World" });

    await expect(post).rejects.toThrow("Missing required relation: User");
  })

  it("will throw if relation is not inserted", async () => {
    const user = User.new({ name: "Ben" });
    const post = Post.insert({ title: "Hello World", user });

    await expect(post).rejects.toThrow("Cannot assign unsaved User to user_id");
    await user;
  })

  it("will not leak a rejection checking an unsaved relation", async () => {
    const unhandled = vi.fn();
    const insert = vi.spyOn(Table.connection, "insert").mockReturnValueOnce(new Promise(() => {}));
    const user = User.new({ name: "Ben" });

    process.on("unhandledRejection", unhandled);

    await expect(Post.insert({ title: "Hello World", user })).rejects.toThrow("Cannot assign unsaved User to user_id");

    user.set(null);
    await new Promise(res => setTimeout(res));
    process.off("unhandledRejection", unhandled);
    insert.mockRestore();

    expect(unhandled).not.toHaveBeenCalled();
  })

  it("will create relation by insert object", async () => {
    const post = await Post.insert({ title: "Hello World", user: { name: "Jane Doe" } });
    const jane = await User.one({ name: "Jane Doe" });

    expect(post.user).toBe(jane.id);
  })

  it("will update relation by object", async () => {
    const user = await ready;
    const { id } = await Post.insert({ title: "Hello World", user: user.id });
    const post = await Post.get(id);

    await post.set({ user: { name: "Bob" } });

    const [row] = await Post.connection.select("post", [["id", "=", post.id]]);
    const bob = await User.one({ name: "Bob" });

    expect(row.user_id).toBe(bob.id);
  });
})

describe("nullable", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User, null);
  }

  it("will insert null relation", async () => {
    const post = await Post.insert({ title: "Hello World", user: null });

    expect(post.user).toBeUndefined();
  })
})

describe("query", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = (async () => {
    for (const name of ["Gabe", "Alice", "Bob"])
      await Table.connection.insert("user", { name });

    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });
    await Table.connection.insert("post", { title: "Second Post", user_id: 1 });
    await Table.connection.insert("post", { title: "Another Post", user_id: 2 });
  })();

  it("will search for relation by id", async () => {
    await ready;
    const post = await Post.one({ user: 1 });

    expect(post.columns).toEqual({ id: 2, title: "Second Post", user: 1 });
  })

  it("will search for relation by instance", async () => {
    await ready;
    const gabe = await User.get(1);
    const post = await Post.one({ user: gabe });

    expect(post.id).toBe(2);
  })

  it("will search for relation by row", async () => {
    await ready;
    const alice = await User.one({ id: 2 });
    const post = await Post.one({ user: alice });

    expect(post.id).toBe(3);
  })

  it("will search for relation by query", async () => {
    await ready;
    const post = await Post.one({ user: { name: "Alice" } });

    expect(post.id).toBe(3);
    expect(post.title).toBe("Another Post");
  })
})

describe("filter by a relation's fields", () => {
  async function ready(){
    class User extends Type {
      name = str();
      nick = str(null);
    }

    class Post extends Type {
      title = str();
      author = one(User);
    }

    class Mine extends Post {
      static subset = { author: 2 };
    }

    Memory.new([User, Post]);

    await User.insert({ name: "Ann" });
    await User.insert({ name: "Bob" });

    for (const [title, author] of [["a", 1], ["b", 2], ["c", 2]] as const)
      await Post.insert({ title, author });

    return { Post, Mine };
  }

  it.each<[string, any]>([
    ["undefined", { name: undefined }],
    ["an undefined id", { id: undefined }],
    ["a skipped operator", { name: equal(undefined) }],
    ["an empty object", {}],
    ["an unknown property", { nmae: "Ann" }],
    ["only an order", { name: asc() }],
    ["only an inherited property", Object.create({ name: "Ann" })],
    ["an operator", notEqual({ name: undefined })],
    ["a list", isIn([1, { name: undefined }])]
  ])("will throw when it matches by nothing, given %s", async (_, author) => {
    const { Post } = await ready();
    const where = { title: isIn(["a", "b", "c"]), author };
    const message = "Relation User for author needs an id, an entity or a value to match by.";

    await expect(Post.query(where)).rejects.toThrow(message);
    await expect(Post.where(where)).rejects.toThrow(message);
    await expect(Post.one(where)).rejects.toThrow(message);
    await expect(Post.count(where)).rejects.toThrow(message);
    await expect(Post.update(where, { title: "z" })).rejects.toThrow(message);
    await expect(Post.delete(where)).rejects.toThrow(message);
    await expect(Post.count({ title: "z" })).resolves.toBe(0);
    await expect(Post.count()).resolves.toBe(3);
  })

  it("will match by the values given beside an undefined one", async () => {
    const { Post } = await ready();
    const where = { author: { name: "Ann", nick: undefined } };

    await expect(Post.query(where)).resolves.toMatchObject([{ title: "a" }]);
    await expect(Post.query({ author: { nick: undefined, name: "Bob" } })).resolves.toHaveLength(2);
    await expect(Post.count(where)).resolves.toBe(1);
    await expect(Post.delete(where)).resolves.toBe(1);
  })

  it("will scope by a property its subset inherits", async () => {
    const { Post, Mine } = await ready();

    Mine.subset = Object.create({ author: 2 });

    await expect(Mine.query()).resolves.toMatchObject([{ title: "c" }, { title: "b" }]);
    await expect(Mine.count()).resolves.toBe(2);
    await expect(Mine.insert({ title: "d", author: 1 })).resolves.toMatchObject({ author: 2 });
    await expect(Query(where => { where(Mine, { title: "e", author: 1 }) })).resolves.toBe(1);
    await expect(Mine.delete({ title: isIn(["a", "b", "e"]) })).resolves.toBe(2);
    await expect(Post.query({ id: asc() })).resolves.toMatchObject([{ title: "a" }, { title: "c" }, { title: "d", author: 2 }]);
  })

  it("will fill a list's insert only by what it matches", async () => {
    const { Post } = await ready();
    const list = Post.where(Object.create({ title: "a" }));

    await expect(list.query()).resolves.toHaveLength(3);
    await expect(list.query({ author: 2 })).resolves.toHaveLength(2);
    await expect(list.insert({ title: "d", author: 1 })).resolves.toMatchObject({ title: "d" });
  })

  it("will not write by a filter of only undefined values", async () => {
    const { Post, Mine } = await ready();

    for (const type of [Post, Mine])
      for (const where of [{ title: undefined }, { title: equal(undefined), id: undefined }, { author: undefined }, {}, Object.create({ title: "a" })]) {
        const message = `${type.name} needs a condition to write by query.`;

        await expect(type.update(where, { title: "z" })).rejects.toThrow(message);
        await expect(type.delete(where)).rejects.toThrow(message);
      }

    await expect(Post.query({ id: asc() })).resolves.toMatchObject([{ title: "a" }, { title: "b" }, { title: "c" }]);
    await expect(Mine.delete({ title: "b" })).resolves.toBe(1);
  })
})

describe("lazy", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User, lazy);
  }

  async function seed(){
    await Table.connection.insert("user", { name: "Gabe" });
    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });
  }

  const ready = seed();

  it("will suspend until loaded", async () => {
    await ready;
    const post = await Post.get(1);
    const get = spy(Table.connection, "select");

    expect(get).not.toHaveBeenCalled();

    const pending = caught(() => post.user);

    expect(pending).toBeInstanceOf(Promise);
    expect(pending).toMatchObject({
      name: "Suspense",
      message: `${post}.user is not yet available.`
    });

    expect(() => post.user).toThrow(expect.any(Promise));

    const user = await pending;

    expect(get).toHaveBeenCalledTimes(1);

    expect(user).toBeInstanceOf(User);
    expect(post.user).toBe(user);
    expect(post.user.name).toBe("Gabe");

    get.mockRestore();
  })

  it("will notify observers when loaded", async () => {
    await ready;
    const post = await Post.get(1);
    const effect = vi.fn((state: Post) => {
      return void state.user.name;
    });

    User.loaded.clear();
    await post.set({ user: 1 });
    post.get(effect);

    expect(effect).toHaveBeenCalledTimes(1);

    await expect.poll(() => effect.mock.calls.length).toBe(2);
    expect(post.user.name).toBe("Gabe");
  })

  it("will resolve async effect when loaded", async () => {
    await ready;
    const post = await Post.get(1);

    const get = spy(Table.connection, "select");

    User.loaded.clear();
    await post.set({ user: 1 });

    const user = await post.get(async ($) => $.user);

    expect(get).toHaveBeenCalledTimes(1);
    expect(user).toBeInstanceOf(User);
    expect(user.is).toBe(post.user);
    expect(user.name).toBe("Gabe");

    get.mockRestore();
  })

  it("will resolve from identity map", async () => {
    await ready;
    const user = await User.get(1);

    Post.loaded.clear();

    const post = await Post.get(1);

    expect(post.user).toBe(user);
  })

  it("will be undefined if row is missing", async () => {
    await ready;
    const post = await Post.new({ title: "Orphan", user: 1 });

    await post.set({ user: 9 });

    await caught(() => post.user);

    expect(post.user).toBeUndefined();
  })

  it("will discard load superseded by assignment", async () => {
    await ready;
    const post = await Post.new({ title: "Draft", user: 1 });

    User.loaded.clear();

    const other = await User.new({ name: "Other" });
    const { connection } = Table;
    const select = connection.select.bind(connection);
    const held = spy(connection, "select");
    let release!: () => void;

    held.mockImplementationOnce(async (...args) => {
      await new Promise<void>(res => release = res);
      return select(...args);
    });

    await post.set({ user: 1 });

    const pending = caught(() => post.user);

    await post.set({ user: other });
    release();

    await expect(pending).resolves.toBe(other);
    await new Promise(res => setTimeout(res));

    expect(post.user).toBe(other);

    held.mockRestore();
  })

  it("will throw on read if load fails", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject(new Error("offline")) });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User, lazy);
    }

    await db.insert("post", { user_id: 9 });

    const post = await Post.get(1);

    await caught(() => post.user);

    expect(() => post.user).toThrow(`Failed to load relation ${User.name} for user: offline`);

    await post.set({ user: 9 });

    const pending = caught(() => post.user);

    expect(pending).toBeInstanceOf(Promise);

    await caught(() => post.user);
    await new Promise(res => setTimeout(res));

    expect(() => post.user).toThrow(`Failed to load relation ${User.name} for user: offline`);

    const user = await User.new({ name: "Bob" });

    await post.set({ user });

    expect(post.user).toBe(user);
  })

  it("will reject pending read if destroyed", async () => {
    await ready;
    const user = await Table.connection.insert("user", { name: "Ann" }, true);
    const row = await Table.connection.insert("post", { title: "Gone", user_id: user!.id }, true);
    const post = await Post.get(row!.id as number);
    const pending = caught(() => post.user);

    post.set(null);

    await expect(pending).rejects.toThrow(`${post} is destroyed.`);
    expect(post.user).toBeUndefined();
  })
})

describe("references", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = (async () => {
    await Table.connection.insert("user", { name: "Gabe" });
    await Table.connection.insert("post", { title: "First", user_id: 1 });
    await Table.connection.insert("post", { title: "Second", user_id: 1 });
  })();

  it("will share one instance between parents", async () => {
    await ready;
    const [first, second] = await Promise.all([Post.get(1), Post.get(2)]);

    expect(first.user).toBeInstanceOf(User);
    expect(first.user).toBe(second.user);
  })

  it("will not destroy related entity with parent", async () => {
    await ready;
    const user = await User.get(1);
    const first = await Post.new({ title: "Third", user });
    const second = await Post.new({ title: "Fourth", user });
    const destroyed = vi.fn();

    user.set(null, destroyed);
    first.set(null);

    expect(destroyed).not.toHaveBeenCalled();
    expect(second.user).toBe(user);

    await expect(user.set({ name: "Bob" })).resolves.toEqual(["name"]);
  })

  it("will not join parent context", async () => {
    await ready;
    const user = await User.get(1);
    const post = await Post.new({ title: "Fifth", user });
    const context = new Context({ post });

    await post.set({ user });

    expect(post.user).toBe(user);
    expect(context.get(User, false)).toBeUndefined();
    expect(Context.get(user)).toBe(Context.root);

    context.pop();
  })

  it("will not dispatch for same relation", async () => {
    await ready;
    const post = await Post.get(1);
    const user = post.user;

    await expect(post.set({ user })).resolves.toEqual([]);
  })

  it("will dispatch when relation changes", async () => {
    await ready;
    const post = await Post.get(1);
    const other = await User.new({ name: "Other" });

    await expect(post.set({ user: other })).resolves.toEqual(["user"]);
  })

  it("will update relation in place", async () => {
    await ready;
    const post = await Post.get(2);

    await post.set({ user: { name: "Carol" } });

    expect(post.user).toBeInstanceOf(User);
    expect(post.user.name).toBe("Carol");
  })
})

describe("config", () => {
  it("will name the column after the property", () => {
    class User extends connect() {}

    class Post extends connect() {
      author = one(User);
      editor = one(User, null);
    }

    expect([Post.fields.get("author")!.column, Post.fields.get("editor")!.column]).toEqual(["author_id", "editor_id"]);
  })

  it("will throw if two fields use one column", () => {
    class User extends connect() {}

    class Post extends connect() {
      author = one(User);
      writer = one(User, { column: "author_id" });
    }

    expect(() => Post.fields).toThrow("Post.author and Post.writer both use column author_id.");
  })

  it("will record referential actions", () => {
    class User extends connect() {}

    class Post extends connect() {
      user = one(User, { onDelete: "cascade", onUpdate: "restrict", column: "author" });
    }

    expect(Post.fields.get("user")).toMatchObject({
      column: "author",
      onDelete: "cascade",
      onUpdate: "restrict",
      nullable: false
    });
  })

  it("will apply lazy after defaults", () => {
    class User extends connect() {}

    class Post extends connect() {
      user = one(User, lazy);
    }

    expect(Post.fields.get("user")).toMatchObject({ lazy: true });
  })
})

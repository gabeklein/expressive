import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asc, bool, date, desc, equal, greaterThan, greaterThanOrEqual, internal, isIn, isLike, isNull, join, key, lessThan, lessThanOrEqual, many, Memory, notEqual, notIn, notNull, num, one, optional, Query, str, Type, unique, View } from '.';
import { Type as Thin } from './rpc-runtime';

type Any = any;

class Ruled extends View {
  static read?(): Type.Rule<any>;
}

function setup(){
  class Team extends Type {
    id = key();
    name = str();
  }

  class User extends Type {
    id = key();
    name = str();
    bio = str(null);
    hash = str({ fallback: "none" });
    edited = date.updated();
    team = one(Team);
  }

  class Post extends Type {
    id = key();
    title = str();
    draft = bool({ fallback: false });
    author = one(User);
    editor = one(User, null);
  }

  class Tag extends Type {
    id = key();
    label = str();
    post = num();
  }

  class PublicUser extends Ruled {
    #user = join(User);

    name = this.#user.name;
    bio = this.#user.bio;

    get loud(){
      return this.name.toUpperCase();
    }
  }

  class PostCard extends Ruled {
    #post = join(Post, (post, where) => {
      where(post.draft).equal(false);
    });

    title = this.#post.title;
    by = this.#post.author.name;
    team = this.#post.author.team.name;
    editor = this.#post.editor.name;
  }

  class PostTag extends Ruled {
    #post = join(Post);
    #tag = join(Tag, (tag, where) => {
      where(tag.post).equal(this.#post.id);
    });

    id = this.#tag.id;
    title = this.#post.title;
    label = this.#tag.label;
  }

  const db = Memory.new({ Team, User, Post, Tag });

  async function seed(){
    await db;
    await Team.insert({ name: "Core" });
    await User.insert({ name: "Ann", bio: "hi", team: 1 });
    await User.insert({ name: "Bob", team: 1 });
    await Post.insert({ title: "One", author: 1, editor: 2 });
    await Post.insert({ title: "Two", author: 2 });
    await Post.insert({ title: "Hidden", author: 1, draft: true });
    await Tag.insert({ label: "a", post: 1 });
    await Tag.insert({ label: "b", post: 1 });
  }

  return { db, seed, Team, User, Post, Tag, PublicUser, PostCard, PostTag };
}

const ONE = { id: 1, title: "One", by: "Ann", team: "Core", editor: "Bob" };
const TWO = { id: 2, title: "Two", by: "Bob", team: "Core", editor: undefined };

describe("reads", () => {
  it("will read a join's rows, newest first", async () => {
    const { seed, PostCard } = setup();
    await seed();

    await expect(PostCard.query()).resolves.toEqual([TWO, ONE]);
    await expect(PostCard.count()).resolves.toBe(2);
  });

  it("will filter, order and limit by its columns", async () => {
    const { seed, PostCard } = setup();
    await seed();

    await expect(PostCard.query({ by: "Ann" })).resolves.toEqual([ONE]);
    await expect(PostCard.query({ by: asc() }, 1)).resolves.toEqual([ONE]);
    await expect(PostCard.query({ by: isLike("B%"), id: greaterThan(0) })).resolves.toEqual([TWO]);
    await expect(PostCard.query({ editor: isNull() })).resolves.toEqual([TWO]);
    await expect(PostCard.query({ editor: notNull() })).resolves.toEqual([ONE]);
    await expect(PostCard.query({ title: isIn(["One", "Hidden"]) })).resolves.toEqual([ONE]);
    await expect(PostCard.count({ by: "Ann" })).resolves.toBe(1);
  });

  it("will load entities with only the columns", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    const card = await PostCard.get(1);

    expect(card.columns).toEqual(ONE);
    expect(card.get()).toEqual(ONE);
    expect(JSON.parse(JSON.stringify(card))).toEqual(ONE);
    expect((await PostCard.one({ title: "One" })).columns).toEqual(ONE);
    expect((await PublicUser.get(1)).loud).toBe("ANN");
    await expect(Promise.resolve(PostCard.get(3))).rejects.toThrow("No PostCard found");
  });

  it("will repeat a row by an id of its own", async () => {
    const { seed, PostTag } = setup();
    await seed();

    expect((await PostTag.load({ id: asc() })).map(x => x.columns)).toEqual([
      { id: 1, title: "One", label: "a" },
      { id: 2, title: "One", label: "b" }
    ]);
  });

  it("will take a composite key of its columns", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Pair extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { where(tag.post).equal(this.#post.id); });
      id = key(() => [this.postId, this.tagId]);
      postId = this.#post.id;
      tagId = this.#tag.id;
    }

    await expect(Pair.query({ id: asc() })).resolves.toEqual([
      { id: "[1,1]", postId: 1, tagId: 1 },
      { id: "[1,2]", postId: 1, tagId: 2 }
    ]);
    expect((await Pair.get([1, 2])).tagId).toBe(2);
  });

  it("will keep every condition of a join", async () => {
    const { seed, Post, PostCard, Tag } = setup();
    await seed();

    class Same extends View {
      #post = join(Post, (post, where) => {
        where(where(post.title).equal("Hidden"), where(post.id).equal(1), where(post.id).equal(2));
        where(post.id).equal(post.author.id);
      });

      #tag = join(Tag, (tag, where) => {
        where(tag.id).equal(tag.post);
        where(tag.post).in([this.#post.id, 9]);
        where(tag.id).equal(this.#post.id);
      });

      title = this.#post.title;
      label = this.#tag.label;
    }

    await expect(Same.query()).resolves.toEqual([{ id: 1, title: "One", label: "a" }]);

    await expect(Query(where => {
      const card = where(PostCard);
      where(where(card.title).equal("Hidden"), where(card.by).equal("Ann"));
      return card.id;
    })).resolves.toEqual([1]);

    await expect(Query(where => {
      const card = where(PostCard);
      where(card.by).equal(card.editor!);
    })).resolves.toBe(0);

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);
      where(card.editor!).equal(tag.label);
    })).resolves.toBe(0);
  });

  it("will keep a row whose relation leads nowhere", async () => {
    const { seed, Post } = setup();
    await seed();

    class Edited extends View {
      #post = join(Post);
      team = this.#post.editor.team.name;
    }

    const teams = (await Edited.query({ id: asc() })).map((row): string | undefined => row.team);

    expect(teams).toEqual(["Core", undefined, undefined]);
  });

  it("will join by an earlier join's relation", async () => {
    const { seed, Post, PublicUser } = setup();
    await seed();

    class By extends View {
      #post = join(Post);
      #user = join(PublicUser, (user, where) => { where(user.id).equal(this.#post.editor.id!); });
      name = this.#user.name;
    }

    await expect(By.query()).resolves.toEqual([{ id: 1, name: "Bob" }]);
  });

  it("will filter by a relation's column", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Note extends Type {
      id = key();
      text = str();
      post = one(Post);
    }

    await Note.insert({ text: "n", post: 1 });
    await Note.insert({ text: "m", post: 2 });

    class Titled extends View {
      #post = join(Post, (post, where) => { where(post.editor.name!).equal(post.title); });
      title = this.#post.title;
    }

    class Noted extends View {
      #post = join(Post);
      #note = join(Note, (note, where) => {
        where(note.post.id).equal(this.#post.id);
        where(note.post.author.name).equal("Ann");
      });
      id = this.#note.id;
      title = this.#post.title;
      text = this.#note.text;
    }

    class Repeated extends View {
      #post = join(Post);
      #note = join(Note, (note, where) => { where(note.post.id).equal(this.#post.id); });
      text = this.#note.text;
    }

    class Alone extends View {
      #tag = join(Tag);
      #post = join(Post, (post, where) => { where(post.title).equal(post.author.name); });
      id = this.#post.id;
      label = this.#tag.label;
    }

    await expect(Titled.query()).resolves.toEqual([]);
    await expect(Noted.query()).resolves.toEqual([{ id: 1, title: "One", text: "n" }]);
    await expect(Repeated.query()).rejects.toThrow("can repeat a row for each Note");
    await expect(Alone.query()).rejects.toThrow("without a condition to a table before it");
  });

  it("will join a View not used before", async () => {
    const { seed, Post } = setup();
    await seed();

    class Inner extends View {
      #post = join(Post);
      title = this.#post.title;
    }

    class Outer extends View {
      #post = join(Post);
      // @ts-expect-error - joined only for its condition
      #inner = join(Inner, (inner, where) => { where(inner.id).equal(this.#post.id); });
      title = this.#post.title;
    }

    await expect(Outer.count()).resolves.toBe(3);
  });

  it("will join by a composite key", async () => {
    class Seat extends Type {
      id = key(() => [this.row, this.place]);
      row = num();
      place = num();
      name = str();
    }

    class Guest extends Type {
      row = num();
      place = num();
    }

    class Seated extends View {
      #guest = join(Guest);
      #seat = join(Seat, (seat, where) => {
        where(seat.row).equal(this.#guest.row);
        where(seat.place).equal(this.#guest.place);
      });

      name = this.#seat.name;
    }

    class Partly extends View {
      #guest = join(Guest);
      #seat = join(Seat, (seat, where) => { where(seat.row).equal(this.#guest.row); });
      name = this.#seat.name;
    }

    class Bare extends View {
      #seat = join(Seat);
      name = this.#seat.name;
    }

    class Named extends View {
      #seat = join(Seat);
      id = key(() => [this.row, this.place]);
      row = this.#seat.row;
      place = this.#seat.place;
      name = this.#seat.name;
    }

    class Whole extends View {
      #seat = join(Seat);
      id = this.#seat.id;
    }

    await Memory.new({ Seat, Guest });
    await Seat.insert({ row: 1, place: 2, name: "A" });
    await Guest.insert({ row: 1, place: 2 });

    await expect(Seated.query()).resolves.toEqual([{ id: 1, name: "A" }]);
    await expect(Partly.query()).rejects.toThrow("can repeat a row for each Seat");
    expect(() => Bare.fields).toThrow("needs an id of its own");
    expect(() => Whole.fields).toThrow("is a composite key");
    await expect(Named.query({ id: isNull() as Any })).rejects.toThrow("composite key");

    const named = { id: "[1,2]", row: 1, place: 2, name: "A" };

    expect(String(Query(where => where(Named)))).toMatch(/select Named$/);
    await expect(Query(where => where(Named))).resolves.toEqual([named]);
    await expect(Query(where => ({ seat: where(Named) }))).resolves.toEqual([{ seat: named }]);
    await expect(Named.query({ id: "[1,2]" as Any })).resolves.toEqual([{ id: "[1,2]", row: 1, place: 2, name: "A" }]);
    expect((await Named.get([1, 2])).name).toBe("A");
  });

  it("will be extended by a class with no joins of its own", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    class Loud extends PublicUser {
      get shout(){ return this.name + "!"; }
    }

    class Card extends PostCard {}

    expect((await Loud.get(1)).shout).toBe("Ann!");
    expect((await Card.get(1)).columns).toEqual(ONE);
    expect(Card.table).toBe(PostCard.table);
  });

  it("will not run an instance's own setup to read", async () => {
    const { seed, User } = setup();
    await seed();

    const made = vi.fn();

    class Watched extends View {
      #user = join(User);
      name = this.#user.name;
      new(){ made(); }
    }

    void Watched.fields;
    made.mockClear();
    await Watched.query();

    expect(made).not.toBeCalled();
  });

  it("will read values as their class does", async () => {
    const { seed, User, Post } = setup();
    await seed();

    class Dated extends View {
      #post = join(Post);
      draft = this.#post.draft;
      edited = this.#post.author.edited;
    }

    const { edited } = await User.get(1);

    await expect(Dated.query({ draft: true, edited })).resolves.toEqual([{ id: 3, draft: true, edited }]);
    await expect(Query(where => where(Dated).edited)).resolves.toContainEqual(edited);
  });
});

describe("writes", () => {
  it("will refuse every write, in types too", async () => {
    const { seed, User, PublicUser, PostCard } = setup();
    await seed();

    const ran = vi.fn();
    const stops = [User, PublicUser as Any].map(type => type.on({ insert: ran, update: ran, delete: ran }));
    const before = await User.query();

    for (const type of [PublicUser, PostCard] as Any[]) {
      const entity = await type.get(1);
      const refused = (run: Promise<unknown>) => expect(run).rejects.toThrow(`${type.name} is a View and read-only`);

      await refused(type.new({ name: "x" }));
      await refused(type.insert({ name: "x" }));
      await refused(type.insert({ id: 1, name: "x" }, { conflict: "update", on: "id" }));
      await refused(type.update(1, { name: "x" }));
      await refused(type.update({ id: 1 }, { name: "x" }));
      await refused(type.delete(1));
      await refused(type.delete({ id: 1 }));
      await refused(Promise.resolve(entity.set({ id: 2 })));
      await refused(entity.delete());

      for (const write of [
        (where: Any) => where(where(type)).delete(),
        (where: Any) => where(where(type)).update({ name: "x" }),
        (where: Any) => { where(type, { name: "x" }); }
      ])
        expect(() => Query(write)).toThrow(`${type.name} is a View and read-only`);
    }

    // @ts-expect-error - a View is read-only
    await expect(PublicUser.insert({ name: "x" })).rejects.toThrow("read-only");
    // @ts-expect-error - a View is read-only
    await expect(PublicUser.delete(1)).rejects.toThrow("read-only");

    expect(ran).not.toBeCalled();
    await expect(User.query()).resolves.toEqual(before);

    await User.update(1, { bio: "x" });
    expect(ran).toBeCalledTimes(1);
    stops.forEach(stop => stop());
  });

  it("will throw for a write rule", async () => {
    const { db, User } = setup();
    await db;

    // @ts-expect-error - a View is read-only
    class Ruling extends View {
      #user = join(User);
      name = this.#user.name;
      protected static write(){ return true; }
    }

    await expect((Ruling as Any).query()).rejects.toThrow("Ruling declares write, but a View is read-only");
  });

  it("will keep what an entity read", async () => {
    const { seed, User, PublicUser } = setup();
    await seed();

    const user = await PublicUser.get(1);

    await User.update(1, { name: "Anna" });
    expect(user.name).toBe("Ann");

    expect((await PublicUser.get(1)).name).toBe("Anna");

    await User.delete(1);
    expect(user.name).toBe("Ann");
    await expect(Promise.resolve(PublicUser.get(1))).rejects.toThrow("No PublicUser found");
  });

  it("will name one column twice", async () => {
    const { seed, User } = setup();
    await seed();

    class ByName extends View {
      #user = join(User);
      id = this.#user.name;
      name = this.#user.name;
      also = this.#user.name;
    }

    expect((await ByName.get("Ann")).columns).toEqual({ id: "Ann", name: "Ann", also: "Ann" });
  });
});

describe("mistakes", () => {
  it("will throw where a condition only looks to match one row", async () => {
    const { seed, Post, PostTag, Tag } = setup();
    await seed();

    class Slug extends Type {
      code = str(null, unique);
      post = num();
    }

    class Own extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => {
        where(tag.id).equal(tag.post);
        where(tag.post).over(this.#post.id);
      });
      label = this.#tag.label;
    }

    class Related extends View {
      #tag = join(Tag);
      #post = join(Post, (post, where) => {
        where(post.id).over(this.#tag.post);
        where(post.id).equal(post.author.id);
      });
      title = this.#post.title;
    }

    const { add, sub } = Query.fn;
    const math = (right: (tag: Any, post: Any) => unknown) => class Math extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => {
        where(tag.post).equal(this.#post.id);
        where(tag.id).equal(right(tag, this.#post) as Any);
      });
      label = this.#tag.label;
    };

    class Empty extends View {
      #post = join(Post);
      #slug = join(Slug, (slug, where) => {
        where(slug.code).equal(null);
        where(slug.post).equal(this.#post.id);
      });
      code = this.#slug.code;
    }

    class Tagged extends View {
      #post = join(Post);
      #tag = join(PostTag, (tag, where) => { where(tag.title).equal(this.#post.title); });
      label = this.#tag.label;
    }

    class Coded extends View {
      #slug = join(Slug);
      #tag = join(Tag, (tag, where) => { where(tag.post).equal(this.#slug.post); });
      id = this.#tag.id;
      code = this.#slug.code;
    }

    class Doubled extends View {
      #post = join(Post);
      #coded = join(Coded, (coded, where) => { where(coded.code).equal(this.#post.title); });
      label = this.#coded.code;
    }

    await Slug.insert({ post: 1 });

    for (const type of [Own, Related, math(tag => add(tag.id, 0)), math((tag, post) => add(add(post.id, 0), tag.post)), Empty, Tagged, Doubled])
      await expect((type as Any).query()).rejects.toThrow("can repeat a row");

    await expect(math((_, post) => sub(add(post.id, 1), 1)).query()).resolves.toEqual([{ id: 1, label: "a" }]);
  });

  it("will throw for a class with no table", async () => {
    const { db, PublicUser, User } = setup();
    await db;

    class None extends View {}

    class Note extends Type {
      text = str();
      author = one(PublicUser);
    }

    class Reader extends Type {
      text = str();
      users = many(PublicUser as Any);
    }

    await Memory.new({ Note, Reader });

    let kept: Any;

    class Leaks extends View {
      #user = kept = join(User);
      name = this.#user.name;
    }

    await expect(None.query()).rejects.toThrow("None joins no class");

    for (const [type, key] of [[Note, "author"], [Reader, "users"]] as Any[])
      for (let i = 0; i < 2; i++)
        await expect(type.insert({ text: "x", author: 1 })).rejects.toThrow(`${type.name}.${key} cannot relate to PublicUser, a View`);

    expect(() => { PublicUser.connection = db as Any; }).toThrow("uses the connection of the class it joins");
    expect(() => { PublicUser.table = "x"; }).toThrow("it has no table");

    void Leaks.fields;
    expect(() => kept.name).toThrow("only read by its own fields");
    expect(kept[Symbol.iterator]).toBeUndefined();

    const open = new (PublicUser as Any)();

    class Taken extends Type {
      name = join(User).name;
    }

    expect(() => Taken.fields).toThrow("only a View takes one");
    open.set(null);
    Object.getPrototypeOf(Type).new.call(PublicUser).set(null);
  });

  it("will throw on a connection without queries", async () => {
    class Item extends Type {
      name = str();
    }

    class Shown extends View {
      #item = join(Item);
      name = this.#item.name;
    }

    Object.defineProperty(Memory.new({ Item }), "prepare", { value: undefined });
    await expect(Shown.query()).rejects.toThrow("needs a connection with prepare()");
  });

  it("will throw for a join without a condition", async () => {
    const { Post, Tag } = setup();

    class Bad extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { where(tag.label).equal("a"); });
      id = this.#tag.id;
      title = this.#post.title;
    }

    await expect(Bad.query()).rejects.toThrow("without a condition");
  });

  it("will throw for a column of its own, or an unknown one", () => {
    const { User } = setup();

    class Own extends View {
      #user = join(User);
      name = this.#user.name;
      extra = str();
    }

    class Typo extends View {
      #user = join(User);
      // @ts-expect-error
      name = this.#user.nmae;
    }

    class Plain extends Type {
      user = join(User);
    }

    class Sum extends View {
      #user = join(User);
      next = this.#user.id + 1;
    }

    for (let i = 0; i < 2; i++) {
      expect(() => Own.fields).toThrow("Own.extra isn't from a join");
      expect(() => Typo.fields).toThrow("User has no column nmae");
    }

    expect(() => Plain.fields).toThrow("join() is for a field of a View");
    expect(() => Sum.fields).toThrow(/symbol/i);
    expect(() => Memory.new([Own])).toThrow("leave it out");
  });

  it("will throw for columns nested in a field", async () => {
    const { seed, Post, PublicUser, User } = setup();
    await seed();

    class Shown extends View {
      author = join(PublicUser);
      name = this.author.name;
    }

    class Private extends View {
      private author = join(PublicUser);
      name = this.author.name;
    }

    class Relation extends View {
      #post = join(Post);
      author = this.#post.author;
    }

    class Again extends View {
      #user = join(PublicUser);
      name = this.#user.name;
      author = this.#user;
    }

    class Shape extends View {
      #user = join(User);
      author = { name: this.#user.name };
    }

    class Listed extends View {
      #user = join(User);
      author = [{ of: [this.#user.name] }];
    }

    class Held extends View {
      #user = join(User);
      author = { user: this.#user };
    }

    class Bare extends View {
      #user = join(User);
      author = Object.assign(Object.create(null), { name: this.#user.name });
    }

    class Spread extends View {
      #user = join(User);
      author = { ...this.#user };
    }

    for (const type of [Shown, Private, Relation, Again, Shape, Listed, Held, Bare, Spread])
      for (let i = 0; i < 2; i++)
        expect(() => type.fields).toThrow(`${type.name}.author holds more than one column - keep a join in a # field`);

    const loop: Any = { text: "own", at: new Date(0), tags: [1] };

    loop.self = loop;

    class Extra extends View {
      #user = join(PublicUser);
      name = this.#user.name;
      note = loop;
    }

    expect([...Extra.fields.keys()]).toEqual(["id", "name"]);
    await expect(Extra.query({ id: 1 })).resolves.toEqual([{ id: 1, name: "Ann" }]);
    expect((await Extra.get(1)).note.text).toBe("own");
  });

  it("will throw for more than conditions in a join", async () => {
    const { Post, Tag } = setup();

    class Limited extends View {
      #post = join(Post, (_, where) => { where(1); });
      title = this.#post.title;
    }

    class Wider extends View {
      #post = join(Post, (post, where) => { where(where(Tag).post).equal(post.id); });
      title = this.#post.title;
    }

    class Nothing extends View {
      #post = join(Post, () => null);
      title = this.#post.title;
    }

    class Backward extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { (where as Any)(this.#post.author.id).equal(tag.post); });
      label = this.#tag.label;
    }

    await expect(Backward.query()).rejects.toThrow("Backward starts a condition with Post.author.id, of a join above - start with a column of Tag");
    await expect(Limited.query()).rejects.toThrow("conditions only");
    await expect(Nothing.query()).rejects.toThrow("conditions only");
    await expect(Wider.query()).rejects.toThrow("conditions only");
  });
});

function stand(served: Any){
  const answer = served["server"]({ address: `/api/${served.name}` });
  const send = async (body: unknown) => structuredClone(await answer(structuredClone(body)));

  return (Thin as Any)["client"]({ address: `/api/${served.name}`, name: served.name }, send) as Any;
}

describe("served", () => {
  it("will serve nothing without its own rule", async () => {
    const { seed, User, PublicUser } = setup();
    await seed();
    (User as Any).read = () => true;

    const answer = (PublicUser as Any)["server"]({ address: "/x" });

    await expect(answer({ v: 1, op: "schema" })).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(answer({ v: 1, op: "remove", id: 1 })).resolves.toMatchObject({ error: { code: "unknown" } });

    (PublicUser as Any).write = () => true;
    await expect(answer({ v: 1, op: "remove", id: 1 })).resolves.toMatchObject({ error: { code: "denied" } });
    delete (PublicUser as Any).write;
  });

  it("will serve its columns only, by its own rule", async () => {
    const { seed, PublicUser } = setup();
    await seed();

    PublicUser.read = () => true;

    const Page = stand(PublicUser);
    const answer = (PublicUser as Any)["server"]({ address: "/y" });

    await expect(Page.query({ name: "Ann" })).resolves.toEqual([{ id: 1, name: "Ann", bio: "hi" }]);
    await expect(Page.query({ hash: "none" })).rejects.toThrow("hash");
    await expect(answer({ v: 1, op: "select", where: [["name", "!=", "Ann"]] })).resolves.toMatchObject({ data: [{ name: "Bob" }] });
  });

  it("will refuse a page's writes, on the server too", async () => {
    const { seed, User, PostCard, PublicUser } = setup();
    await seed();

    const before = await User.query();

    for (const type of [PostCard, PublicUser] as Any[]) {
      type.read = () => true;

      const Page = stand(type);
      const answer = type["server"]({ address: "/w" });
      const [entity] = await Page.load({ id: 1 });

      await expect(entity.set({ name: "x", title: "x" })).rejects.toThrow("read-only");
      await expect(entity.delete()).rejects.toThrow("read-only");
      await expect(Page.insert({ name: "x" })).rejects.toThrow("read-only");
      await expect(Page.update(1, { name: "x" })).rejects.toThrow("read-only");
      await expect(Page.delete(1)).rejects.toThrow("read-only");

      for (const request of [
        { op: "insert", data: { name: "x" } },
        { op: "insert", data: { name: "x" }, conflict: { on: ["id"], update: ["name"] } },
        { op: "update", id: 1, data: { name: "x" } },
        { op: "remove", id: 1 }
      ])
        await expect(answer({ v: 1, ...request })).resolves.toMatchObject({ error: { code: "denied" } });
    }

    await expect(User.query()).resolves.toEqual(before);
  });

  it("will refuse a left join", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();
    PublicUser.read = PostCard.read = () => true;

    const User = stand(PublicUser);
    const Card = stand(PostCard);

    await expect(Promise.resolve(Query((where: Any) => {
      const user = where(User);
      const card = where(Card, true);
      where(card.id).equal(user.id);
      return user;
    }))).rejects.toThrow("PostCard is a View and can't be left joined");
    expect(() => Query(where => { where(PostCard, true); })).toThrow("PostCard is a View and can't be left joined");
  });

  it("will not explain to a page how a View is broken", async () => {
    const { seed, Post } = setup();
    await seed();

    class Empty extends Ruled {}

    class Nested extends Ruled {
      post = join(Post);
    }

    for (const type of [Empty, Nested]) {
      type.read = () => true;

      const answer = (type as Any)["server"]({ address: `/broken/${type.name}` });
      const tree = { tables: [{ type: type.name }], where: [], order: [] };

      for (const body of [{ op: "schema" }, { op: "select", where: [] }, { op: "query", args: [], tree }, { op: "schema", of: "User" }]) {
        const error = await answer({ v: 1, ...body }).then((given: Any) => given.error, (error: Any) => error);

        expect([error.code, error.message]).toEqual(type == Empty && "of" in body
          ? ["unknown", 'Empty has no relation to "User" it can answer for.']
          : ["failed", "Request failed."]);
      }
    }
  });

  it("will let a rule's own throw reach the caller", async () => {
    const { seed, PublicUser } = setup();
    await seed();

    const thrown = new Error("Sign in first");
    PublicUser.read = () => { throw thrown; };

    const answer = (PublicUser as Any)["server"]({ address: "/thrown" });
    const tree = { tables: [{ type: "PublicUser" }], where: [], order: [] };

    for (const body of [{ op: "schema" }, { op: "select", where: [] }, { op: "query", args: [], tree }])
      await expect(answer({ v: 1, ...body })).rejects.toBe(thrown);
  });

  it("will tell a View from another class of its name", async () => {
    const { seed, User, PostCard } = setup();
    await seed();
    PostCard.read = () => true;

    const Public = { User: class extends Ruled {
      #user = join(User);
      name = this.#user.name;
    } }.User;

    Public.read = () => true;
    stand(Public);

    const answer = (PostCard as Any)["server"]({ address: "/n" });
    const ask = () => answer({ v: 1, op: "query", args: [], tree: {
      tables: [{ type: "PostCard" }, { type: "User" }],
      where: [{ l: [1, "id"], o: "=", r: { f: [0, "id"] } }],
      order: [],
      returns: { t: 1 }
    } });

    await expect(ask()).resolves.toEqual({ data: [{ id: 1, name: "Ann" }, { id: 2, name: "Bob" }] });

    (User as Any).read = () => true;
    await expect(ask()).resolves.toMatchObject({ error: { code: "invalid", message: "More than one class served here is named User." } });
  });

  it("will compare to a View by its id", async () => {
    const { seed, Post, PublicUser } = setup();
    await seed();

    class Pair extends View {
      #post = join(Post);
      id = key(() => [this.post, this.author]);
      post = this.#post.id;
      author = this.#post.author.id;
    }

    const by = Query(where => {
      const post = where(Post);
      const user = where(PublicUser);
      where(post).match({ author: user } as Any);
      return { title: post.title, by: user.name };
    });

    expect(await by).toContainEqual({ title: "One", by: "Ann" });
    expect(() => Query(where => {
      const post = where(Post);
      where(post.id).equal(where(Pair) as Any);
    })).toThrow("to Pair, which has no single id.");
  });

  it("will answer a comparison to null as a class does", async () => {
    const { seed, PublicUser } = setup();
    await seed();
    PublicUser.read = () => true;

    const answer = (PublicUser as Any)["server"]({ address: "/null" });
    const count = async (...where: unknown[]) => (await answer({ v: 1, op: "select", where: [where] })).data.length;

    expect(await count("name", "=", null)).toBe(0);
    expect(await count("bio", "=", null)).toBe(1);
    expect(await count("bio", "!=", null)).toBe(1);
    expect(await count("name", "<>", null)).toBe(2);
    expect(await count("name", "IN", ["Ann", "Bob", "x"])).toBe(2);
    expect(await count("name", "LIKE", "A%")).toBe(1);
  });

  it("will not compare to a whole join", () => {
    const { Post, Tag } = setup();

    class Whole extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => {
        where(tag.post).equal(this.#post.id);
        where(tag).match({ post: this.#post as Any });
      });
      id = this.#tag.id;
    }

    expect(() => Query(where => where(Whole))).toThrow("Whole compares to a whole join - name its id.");
  });

  it("will not key by a column which can be empty", async () => {
    const { Post } = setup();

    class Editor extends View {
      #post = join(Post);
      id = this.#post.editor.id as Any;
    }

    class Pair extends View {
      #post = join(Post);
      id = key(() => [this.post, this.editor]);
      post = this.#post.id;
      editor = this.#post.editor.id;
    }

    expect(() => Editor.fields).toThrow("User.id can be empty here");
    expect(() => Pair.fields).toThrow("User.id can be empty here");
  });

  it("will not key by a column kept from clients", () => {
    class Account extends Type {
      name = str();
      secret = str(internal);
    }

    class Keyed extends View {
      #account = join(Account);
      id = this.#account.secret;
    }

    class Parts extends View {
      #account = join(Account);
      id = key(() => [this.name, this.secret]);
      name = this.#account.name;
      secret = this.#account.secret;
    }

    expect(() => Keyed.fields).toThrow("secret is kept from clients");
    expect(() => Parts.fields).toThrow("secret is kept from clients");
    expect(() => Parts.fields).toThrow("secret is kept from clients");
  });

  it("will keep an internal column internal", async () => {
    class Account extends Type {
      name = str();
      secret = str(internal);
    }

    class Shown extends Ruled {
      #account = join(Account);
      name = this.#account.name;
      secret = this.#account.secret;
    }

    await Memory.new({ Account });
    await Account.insert({ name: "a", secret: "s" });
    Shown.read = () => true;

    await expect(stand(Shown).query()).resolves.toEqual([{ id: 1, name: "a" }]);
  });

  it("will run a page's Query over Views, each by its rule", async () => {
    const { seed, PostCard, PostTag } = setup();
    await seed();
    PostCard.read = () => ({ by: "Ann" });
    PostTag.read = () => ({ label: "b" });

    const Card = stand(PostCard);
    const Tagged = stand(PostTag);

    await expect(Query((where: Any) => {
      const card = where(Card);
      where(card.team).equal("Core");
      return card;
    })).resolves.toEqual([{ ...ONE }]);

    await expect(Query((where: Any) => {
      const card = where(Card);
      const tagged = where(Tagged);
      where(tagged.title).equal(card.title);
      return { by: card.by, label: tagged.label };
    })).resolves.toEqual([{ by: "Ann", label: "b" }]);
  });

  it("will reach a View by its columns, and only one of a name", async () => {
    const { seed, PostCard, PostTag, PublicUser } = setup();
    await seed();
    PublicUser.read = PostCard.read = PostTag.read = () => true;

    const User = stand(PublicUser);
    const Tagged = stand(PostTag);

    stand(PostCard);

    const labels = () => Query((where: Any) => {
      const user = where(User);
      const tagged = where(Tagged);
      where(tagged.label).equal("a");
      where(tagged.id).equal(user.id);
      return { name: user.name, label: tagged.label };
    });

    await expect(labels()).resolves.toEqual([{ name: "Ann", label: "a" }]);

    stand(PostTag);
    await expect(labels()).resolves.toEqual([{ name: "Ann", label: "a" }]);

    const { data } = await (PublicUser as Any)["server"]({ address: "/api/PublicUser" })({ v: 1, op: "schema" });

    expect(data).toMatchObject({ name: "PublicUser", at: undefined, related: {} });

    (PostTag as Any).read = undefined;
    await expect(labels()).rejects.toThrow("PostTag is not served");
  });

  it("will ignore a joined class's own rule, and hold to its own", async () => {
    const { seed, User, PostCard } = setup();
    await seed();
    (User as Any).read = () => false;
    PostCard.read = () => true;

    const Page = stand(PostCard);

    await expect(Page.query({ id: 1 })).resolves.toEqual([ONE]);

    PostCard.read = () => false;
    await expect(Page.query({ id: 1 })).rejects.toThrow("can't be read");
  });
});

describe("runs", () => {
  const logged = vi.fn();

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(logged);
    vi.spyOn(console, "warn").mockImplementation(logged);
  });

  afterEach(() => {
    const { calls } = logged.mock;

    logged.mockReset();
    vi.restoreAllMocks();
    expect(calls).toEqual([]);
  });

  async function ready(){
    const { seed, User, Post, Tag } = setup();
    const caller: { id: Any, titles?: string[] } = { id: 1 };
    const made = vi.fn();

    class Mine extends Ruled {
      #user = join(User, (user, where) => {
        made();
        where(user.id).equal(caller.id);
      });

      #post = join(Post, (post, where) => {
        where(post.author.id).equal(this.#user.id);

        if (caller.titles)
          where(post.title).in(caller.titles);
      });

      id = this.#post.id;
      title = this.#post.title;
    }

    const above = Query(where => (id: number) => {
      const post = where(Mine);
      where(post.id).over(id);
      where(post.id).asc();
      return post.title;
    });

    await seed();
    void Mine.fields;
    made.mockClear();

    return { User, Post, Tag, Mine, above, caller, made };
  }

  it("will read for the caller of each call", async () => {
    const { Mine, above, caller } = await ready();

    await expect(above(0)).resolves.toEqual(["One", "Hidden"]);
    expect((await Mine.get(1)).title).toBe("One");

    caller.id = 2;
    const calls = [above(0), Query(where => where(Mine).title), Mine.load(), Mine.get(2), Mine.count()].map(call => Promise.resolve<Any>(call));
    const refused = expect(Promise.resolve(Mine.get(1))).rejects.toThrow("No Mine found with id 1");

    caller.id = 1;
    await expect(Promise.all(calls)).resolves.toMatchObject([["Two"], ["Two"], [{ id: 2 }], { title: "Two" }, 1]);
    await refused;
  });

  it("will not give an entity its joins no longer hold", async () => {
    const { Post, Mine } = await ready();
    const gone = (id: number) => expect(Promise.resolve(Mine.get(id))).rejects.toThrow(`No Mine found with id ${id}`);

    await expect(Post.connection.transaction(async () => {
      await Post.insert({ title: "New", author: 1 });
      expect((await Mine.get(4)).title).toBe("New");
      throw new Error("undo");
    })).rejects.toThrow("undo");

    await gone(4);
    await Mine.get(1);
    await Post.update(1, { author: 2 });
    await gone(1);
  });

  it("will construct a View no more than twice a call", async () => {
    const { Mine, made } = await ready();
    const count = async (run: () => unknown) => {
      made.mockClear();
      await run();
      return made.mock.calls.length;
    };

    Mine.read = () => true;

    const answer = (Mine as Any)["server"]({ address: "/count" });
    const above = Query(where => (id: number) => { where(where(Mine).id).over(id); });

    await expect(count(() => Mine.count())).resolves.toBe(1);
    await expect(count(() => Mine.query())).resolves.toBe(1);
    await expect(count(() => above(0))).resolves.toBe(1);
    await expect(count(() => Query(where => where(Mine).id))).resolves.toBe(2);
    await expect(count(() => answer({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Mine" }], where: [], order: [] } }))).resolves.toBe(1);
  });

  it("will throw where more than a template's values change", async () => {
    const { User, Mine, above, caller } = await ready();
    const changed = "Mine joins by other conditions than when this query was built - build it again.";

    class Outer extends View {
      #mine = join(Mine);
      title = this.#mine.title;
    }

    const titles = Query(where => () => where(Outer).title);

    caller.titles = ["Two"];
    expect(() => above(0)).toThrow(changed);
    expect(() => titles()).toThrow("Outer joins by other conditions");

    const listed = Query(where => () => where(Mine).title);

    caller.titles = ["One"];
    await expect(listed()).resolves.toEqual(["One"]);
    caller.titles = ["One", "Two"];
    expect(listed).toThrow(changed);

    caller.titles = undefined;
    caller.id = null;
    expect(() => above(0)).toThrow("not nullable");

    let on: Any;
    let more = 0;

    class Within extends View {
      #user = join(User, on);
      name = this.#user.name;
    }

    const names = Query(where => () => where(Within).name);

    await expect(names()).resolves.toEqual(["Ann", "Bob"]);
    on = (user: Any, where: Any) => { where(user.id).over(Query.fn.add(user.team.id, more)); };
    expect(names).toThrow("build it again");

    const math = Query(where => () => where(Within).name);

    await expect(math()).resolves.toEqual(["Bob"]);
    more = -1;
    expect(math).toThrow("build it again");
  });

  it("will take an argument against its columns, and in math on them", async () => {
    const { Mine } = await ready();

    const query = Query((where, fn) => (title: string, add: number, id: number) => {
      const post = where(Mine);
      where(post.title).not(title);
      where(post.id).in([id, 3]);
      where(post.id).under(fn.add(post.id, add), true);
      where(post.id).asc();
      return { title: post.title, sum: fn.add(post.id, 10) };
    });

    await expect(query("x", 0, 1)).resolves.toEqual([{ title: "One", sum: 11 }, { title: "Hidden", sum: 13 }]);
    await expect(query("One", 1, 1)).resolves.toEqual([{ title: "Hidden", sum: 13 }]);
    expect(() => query("x", "x" as Any, 1)).toThrow("an argument in math must be a number");
    expect(() => query("x", 1, "x" as Any)).toThrow("must be a number");
    expect(() => Query(where => (ids: Any) => { where(where(Mine).id).in(ids); })).toThrow("A Query argument stands for one value");
  });

  it("will throw for a static subset, its own or a joined class's", async () => {
    const { User, Mine } = await ready();

    class Admin extends User {
      static subset = { name: "Ann" };
    }

    class Joined extends View {
      #user = join(Admin);
      name = this.#user.name;
    }

    class Nested extends View {
      #joined = join(Joined);
      name = this.#joined.name;
    }

    class Own extends Mine {
      static subset = { title: "One" };
    }

    for (const type of [Joined, Nested, Own] as Any[]) {
      const message = `${type === Own ? "Own" : "Admin"} has a static subset`;

      await expect(type.query()).rejects.toThrow(message);
      await expect(type.count()).rejects.toThrow(message);
      expect(() => type.get(1)).toThrow(message);
      expect(() => Query(where => where(type))).toThrow(message);
    }

    class Late extends User {}

    class Named extends View {
      #late = join(Late);
      name = this.#late.name;
    }

    const names = Query(where => () => where(Named).name);

    await expect(names()).resolves.toHaveLength(2);
    Object.assign(Late, { subset: { name: "Ann" } });
    expect(names).toThrow("Late has a static subset");
    await expect(Named.query()).rejects.toThrow("Late has a static subset");
  });

  it("will take a filter as a table does", async () => {
    const { Mine } = await ready();
    const mine = Mine as Any;

    for (const nope of [1, undefined, asc()])
      for (const use of ["query", "count", "one", "where", "load"])
        await expect((async () => mine[use]({ nope }))()).rejects.toThrow("Mine.nope isn't a column, so a filter can't name it.");

    for (const id of [{}, { id: undefined }, "x"])
      for (const use of ["query", "count"])
        await expect((async () => mine[use]({ id }))()).rejects.toThrow();

    await expect(mine.query({ id: 99 })).resolves.toEqual([]);
    await expect(mine.query({ title: [desc(), asc()] })).resolves.toMatchObject([{ id: 1 }, { id: 3 }]);
  });

  it("will count the rows its query gives, given null", async () => {
    const { seed, Post } = setup();
    await seed();

    class Shown extends View {
      #post = join(Post);
      title = this.#post.title;
      editor = this.#post.editor.name;
    }

    const cases: [Any, number, number][] = [
      [null, 0, 2],
      [isNull(), 0, 2],
      [equal(null), 0, 2],
      [notNull(), 3, 1],
      [notEqual(null), 3, 1],
      ...[greaterThan, greaterThanOrEqual, lessThan, lessThanOrEqual, isLike, isIn, notIn].map((op): Any => [op(null as Any), 0, 0])
    ];

    for (const [value, required, empty] of cases)
      for (const [column, rows] of [["title", required], ["editor", empty]] as const) {
        const where: Any = { [column]: value };

        expect([(await Shown.query(where)).length, await Shown.count(where)], `${column} ${value?.op}`).toEqual([rows, rows]);
      }
  });

  it.each<[string, Any, number[]]>([
    ["a nullable column, ascending", { bio: asc() }, [2, 4, 1, 3]],
    ["a nullable column, descending", { bio: desc() }, [3, 1, 4, 2]],
    ["an optional column, ascending", { nick: asc() }, [1, 4, 2, 3]],
    ["an optional column, descending", { nick: desc() }, [3, 2, 4, 1]],
    ["a relation's column, ascending", { lead: asc() }, [2, 1, 3, 4]],
    ["a relation's column, descending", { lead: desc() }, [4, 3, 1, 2]],
    ["two columns", { lead: desc(), nick: asc() }, [4, 3, 1, 2]]
  ])("will page through missing values - %s", async (_, where, all) => {
    class User extends Type {
      name = str();
    }

    class Person extends Type {
      bio = str(null);
      nick = str(optional);
      lead = one(User, null);
    }

    class Shown extends View {
      #person = join(Person);
      bio = this.#person.bio;
      nick = this.#person.nick;
      lead = this.#person.lead.name;
    }

    await Memory.new({ User, Person });
    await User.insert({ name: "Ann" });
    await User.insert({ name: "Bob" });
    await Person.insert({ nick: "a", lead: 2 });
    await Person.insert({ bio: "a", nick: "c", lead: 1 });
    await Person.insert({});
    await Person.insert({ bio: "b", nick: "b" });

    const row = (rows: Any[]) => rows.map(({ id }) => id);

    await expect(Shown.query(where, 9).then(row)).resolves.toEqual(all);

    for (const [index, after] of (await Shown.query(where, 9)).entries())
      for (const limit of [1, 2, undefined])
        expect(row(await Shown.query(where, limit, JSON.parse(JSON.stringify(after))))).toEqual(all.slice(index + 1).slice(0, limit));
  });

  it("will read for each page's caller, and tell it nothing of a join that throws", async () => {
    const { User, Post, Tag, Mine, caller } = await ready();

    class Admin extends User {
      static subset = { name: "Ann" };
    }

    class Joined extends Ruled {
      #user = join(Admin);
      name = this.#user.name;
    }

    class Thrown extends Ruled {
      #user = join(User, () => { throw new Error("secret"); });
      name = this.#user.name;
    }

    class Repeats extends Ruled {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { where(tag.post).equal(this.#post.id); });
      label = this.#tag.label;
    }

    const ask = (type: typeof Ruled) => {
      type.read = () => true;

      const answer = (type as Any)["server"]({ address: `/runs/${type.name}` });
      const tree = { tables: [{ type: type.name }], where: [], order: [], returns: { o: { f: [0, "id"] } } };

      return [{ op: "select", where: [] }, { op: "query", args: [], tree }].map(body => async () => answer({ v: 1, ...body }));
    };

    const [select, query] = ask(Mine);

    await expect(query()).resolves.toEqual({ data: [1, 3] });
    caller.id = 2;
    await expect(query()).resolves.toEqual({ data: [2] });
    await expect(select()).resolves.toMatchObject({ data: [{ id: 2 }] });

    for (const [type, message] of [[Joined, "static subset"], [Thrown, "secret"], [Repeats, "can repeat a row"]] as const)
      for (const run of ask(type))
        await expect(run()).rejects.toMatchObject({
          code: "failed",
          message: "Request failed.",
          cause: { message: expect.stringContaining(message) }
        });

    await new Promise(done => setTimeout(done));
  });
});

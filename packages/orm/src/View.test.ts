import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asc, bool, date, greaterThan, internal, isIn, isLike, isNull, join, key, Memory, notEqual, notIn, notNull, num, one, Query, str, Type, unique, View } from '.';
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

  it("will page through a join", async () => {
    const { seed, PostCard } = setup();
    await seed();

    const seen: string[] = [];
    for await (const batch of PostCard.query({}, 1))
      seen.push(...batch.map(row => row.title));

    expect(seen).toEqual(["Two", "One"]);
  });

  it("will load entities with only the columns", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    const card = await PostCard.get(1);

    expect(card.columns).toEqual(ONE);
    expect(card.get()).toEqual(ONE);
    expect(JSON.parse(JSON.stringify(card))).toEqual(ONE);
    expect(await PostCard.one({ title: "One" })).toBe(card);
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

  it("will join in a Query", async () => {
    const { seed, PostCard, Tag } = setup();
    await seed();

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);

      where(card.id).equal(tag.post);
      where(tag.label).equal("b");

      return { label: tag.label, card };
    })).resolves.toEqual([{ label: "b", card: ONE }]);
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

  it("will match no row for an empty column which can't be", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    await expect(PostCard.query({ title: isNull() as Any })).resolves.toEqual([]);
    await expect(PostCard.query({ title: notNull() as Any })).resolves.toHaveLength(2);
    await expect(PublicUser.count({ name: notIn(["Ann"]) })).resolves.toBe(1);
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

  it("will scope a joined class by its subset", async () => {
    const { seed, Post } = setup();
    await seed();

    class Hidden extends Post {
      static table = "post";
      static subset = { draft: true };
    }

    class Card extends View {
      #post = join(Hidden);
      title = this.#post.title;
    }

    await expect(Card.query()).resolves.toEqual([{ id: 3, title: "Hidden" }]);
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

  it("will join a View", async () => {
    const { seed, PostCard, Tag } = setup();
    await seed();

    class Labelled extends View {
      #tag = join(Tag);
      #card = join(PostCard, (card, where) => { where(card.id).equal(this.#tag.post); });
      label = this.#tag.label;
      by = this.#card.by;
    }

    await expect(Labelled.query({ id: asc() })).resolves.toEqual([{ id: 1, label: "a", by: "Ann" }, { id: 2, label: "b", by: "Ann" }]);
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

    await PublicUser.load({ id: 1 });
    expect(user.name).toBe("Anna");

    await User.delete(1);
    expect(user.name).toBe("Anna");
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
  it("will throw for a join which repeats rows", async () => {
    const { Post, Tag } = setup();

    class Bad extends View {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { where(tag.post).equal(this.#post.id); });
      label = this.#tag.label;
    }

    await expect(Bad.query()).rejects.toThrow("Bad can repeat a row for each Tag");
  });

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

    for (const type of [Own, Empty, Tagged, Doubled])
      await expect((type as Any).query()).rejects.toThrow("can repeat a row");
  });

  it("will throw for a class with no table", async () => {
    const { db, PublicUser, User } = setup();
    await db;

    class None extends View {}

    class Note extends Type {
      author = one(PublicUser);
    }

    let kept: Any;

    class Leaks extends View {
      #user = kept = join(User);
      name = this.#user.name;
    }

    await expect(None.query()).rejects.toThrow("None joins no class");
    expect(() => Note.fields.get("author")!.reference).toThrow("cannot relate to PublicUser, a View");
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

  it("will fail a page's Query over a broken View, not explaining it", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Bad extends Ruled {
      #post = join(Post);
      #tag = join(Tag, (tag, where) => { where(tag.post).equal(this.#post.id); });
      label = this.#tag.label;
    }

    Bad.read = () => true;

    const answer = (Bad as Any)["server"]({ address: "/bad" });

    await expect(answer({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Bad" }], where: [], order: [] } })).rejects.toMatchObject({
      code: "failed",
      message: "Request failed.",
      cause: { message: expect.stringContaining("can repeat a row") }
    });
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

describe("view subset", () => {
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
    class User extends Type {
      name = str();
      role = str();
      org = num();
    }

    let org = 1;

    class Admin extends User {
      static subset = { role: "admin" };
    }

    class Other extends User {
      static subset = { role: notEqual("admin") } as {};
    }

    class Mine extends User {
      static get subset(){
        return { org };
      }
    }

    class Listed extends User {
      static get subset(){
        return { org: isIn([org, 99]) } as {};
      }
    }

    class Post extends Type {
      title = str();
      owner = num();
      author = one(Admin);
      editor = one(Mine, null);
    }

    class MinePost extends View {
      #user = join(Mine);
      #post = join(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
      id = this.#post.id;
      title = this.#post.title;
      name = this.#user.name;
      org = this.#user.org;
    }

    await Memory.new([User, Post]);

    await User.insert({ name: "Ann", role: "admin", org: 1 });
    await User.insert({ name: "Bob", role: "user", org: 1 });
    await User.insert({ name: "Cam", role: "admin", org: 2 });
    await Post.insert({ title: "One", owner: 1, author: 1, editor: 1 });
    await Post.insert({ title: "Two", owner: 2, author: 2, editor: 3 });
    await Post.insert({ title: "Three", owner: 3, author: 3 });

    return { User, Admin, Other, Mine, Listed, Post, MinePost, as: (to: number) => { org = to; } };
  }

  it("will scope a joined class, by a value, an operator and a getter", async () => {
    const { Admin, Other, Mine, Listed, as } = await ready();

    const named = (type: Type.Class<any>) => {
      class Named extends View {
        #user = join(type);
        name = (this.#user as any).name as string;
      }

      return async () => (await Named.query({ id: asc() })).map(row => row.name);
    };

    const mine = named(Mine);
    const listed = named(Listed);

    await expect(named(Admin)()).resolves.toEqual(["Ann", "Cam"]);
    await expect(named(Other)()).resolves.toEqual(["Bob"]);
    await expect(mine()).resolves.toEqual(["Ann", "Bob"]);
    await expect(listed()).resolves.toEqual(["Ann", "Bob"]);

    as(2);
    await expect(mine()).resolves.toEqual(["Cam"]);
    await expect(listed()).resolves.toEqual(["Cam"]);
  });

  it("will follow a joined class's subset on every run of a template", async () => {
    const { MinePost, as } = await ready();

    const titled = Query(where => (title: string, id: number) => {
      const post = where(MinePost);
      where(post.title).not(title);
      where(post.id).over(id);
      where(post.id).asc();
      return post.title;
    });

    await expect(titled("Two", 0)).resolves.toEqual(["One"]);

    as(2);
    await expect(titled("Two", 0)).resolves.toEqual(["Three"]);

    const second = titled("x", 0).then(rows => rows);
    as(1);
    const first = titled("x", 0).then(rows => rows);
    as(3);
    const none = titled("x", 0).then(rows => rows);

    await expect(Promise.all([first, second, none])).resolves.toEqual([["One", "Two"], ["Three"], []]);
  });

  it("will scope a relation, inner or empty", async () => {
    const { Post, as } = await ready();

    class Card extends View {
      #post = join(Post);
      title = this.#post.title;
      author = this.#post.author.name;
    }

    class Edited extends View {
      #post = join(Post);
      title = this.#post.title;
      editor = this.#post.editor.name;
    }

    await expect(Card.query({ id: asc() })).resolves.toEqual([
      { id: 1, title: "One", author: "Ann" },
      { id: 3, title: "Three", author: "Cam" }
    ]);

    const edited = async () => (await Edited.query({ id: asc() })).map(row => row.editor);

    await expect(edited()).resolves.toEqual(["Ann", undefined, undefined]);
    as(2);
    await expect(edited()).resolves.toEqual([undefined, "Cam", undefined]);
  });

  it("will keep to a subset of its own", async () => {
    const { MinePost, as } = await ready();
    let name = "Ann";

    class ByName extends MinePost {
      static get subset(){
        return { name };
      }
    }

    class Outer extends View {
      #by = join(ByName);
      title = this.#by.title;
    }

    const titles = Query(where => (id: number) => {
      const post = where(ByName);
      where(post.id).over(id);
      return post.title;
    });

    await expect(MinePost.count()).resolves.toBe(2);
    await expect(ByName.count()).resolves.toBe(1);
    await expect(ByName.query()).resolves.toMatchObject([{ title: "One" }]);
    await expect(Outer.query()).resolves.toEqual([{ id: 1, title: "One" }]);
    await expect(titles(0)).resolves.toEqual(["One"]);
    await expect(ByName.query(post => post.title)).resolves.toEqual(["One"]);

    await MinePost.get(2);
    await expect(Promise.resolve(ByName.get(2))).rejects.toThrow("No ByName found");

    name = "Cam";
    await expect(titles(0)).resolves.toEqual([]);
    as(2);
    await expect(titles(0)).resolves.toEqual(["Three"]);
    await expect(Outer.query()).resolves.toEqual([{ id: 3, title: "Three" }]);
  });

  it("will throw for a subset which can't scope", async () => {
    const { User, MinePost } = await ready();

    for (const subset of [{ role: undefined }, { role: [] }, { nope: 1 }] as {}[]) {
      class Broken extends User {
        static subset = subset;
      }

      class Joined extends View {
        #user = join(Broken);
        name = this.#user.name;
      }

      class Own extends MinePost {
        static subset = subset;
      }

      const message = "needs a column and a value";

      await expect(Joined.query()).rejects.toThrow(message);
      await expect(Joined.count()).rejects.toThrow(message);
      expect(() => Query(where => where(Joined))).toThrow(message);
      await expect((async () => Own.query())()).rejects.toThrow(message);
      expect(() => Query(where => where(Own))).toThrow(message);
    }
  });

  it("will take an argument against its columns, and in math on them", async () => {
    const { MinePost } = await ready();

    const query = Query((where, fn) => (org: number, add: number, ids: number) => {
      const post = where(MinePost);
      where(post.org).equal(org);
      where(post.id).in([ids, 2]);
      where(post.id).under(fn.add(post.org, add), true);
      where(post.id).asc();
      return { title: post.title, sum: fn.add(post.id, 10) };
    });

    await expect(query(1, 1, 1)).resolves.toEqual([{ title: "One", sum: 11 }, { title: "Two", sum: 12 }]);
    await expect(query(1, 0, 1)).resolves.toEqual([{ title: "One", sum: 11 }]);
    await expect((async () => query(1, "x" as any, 1))()).rejects.toThrow("an argument in math must be a number");
    await expect((async () => query("x" as any, 1, 1))()).rejects.toThrow("must be a number");
    expect(() => Query(where => (ids: any) => {
      where(where(MinePost).id).in(ids);
    })).toThrow("A Query argument stands for one value");
  });

  it("will scope what a page reads", async () => {
    const { User, MinePost, as } = await ready();

    (MinePost as Any).read = () => true;

    class ByName extends MinePost {
      static subset = { name: "Ann" };
    }

    class Broken extends User {
      static subset = { nope: 1 } as {};
    }

    class Joined extends Ruled {
      #user = join(Broken);
      name = this.#user.name;
    }

    class Own extends MinePost {
      static subset = { nope: 1 } as {};
    }

    (Joined as Any).read = () => true;

    const ask = (type: Any) => {
      const answer = type["server"]({ address: `/subset/${type.name}` });
      const send = async (body: Any) => answer({ v: 1, ...body });

      return {
        select: () => send({ op: "select", where: [] }),
        query: () => send({ op: "query", args: [], tree: { tables: [{ type: type.name }], where: [], order: [], returns: { o: { f: [0, "id"] } } } })
      };
    };

    const mine = ask(MinePost);
    const named = ask(ByName);

    await expect(mine.query()).resolves.toEqual({ data: [1, 2] });
    await expect(mine.select()).resolves.toMatchObject({ data: [{ id: 2 }, { id: 1 }] });
    await expect(named.query()).resolves.toEqual({ data: [1] });
    await expect(named.select()).resolves.toMatchObject({ data: [{ id: 1 }] });

    as(2);
    await expect(mine.query()).resolves.toEqual({ data: [3] });
    await expect(mine.select()).resolves.toMatchObject({ data: [{ id: 3 }] });
    await expect(named.query()).resolves.toEqual({ data: [] });

    const cause = expect.objectContaining({ message: expect.stringContaining("subset.nope needs a column and a value.") });

    for (const type of [Joined, Own])
      for (const run of Object.values(ask(type)))
        await expect(run()).rejects.toMatchObject({ code: "failed", message: "Request failed.", cause });

    await new Promise(done => setTimeout(done));
  });

  it("will not take a join by its own relation as matching one row", async () => {
    const { User, Post } = await ready();

    class Loose extends View {
      #user = join(User);
      #post = join(Post, (post, where) => {
        where(post.owner).over(this.#user.org);
        where(post.id).equal(post.author.id);
      });
      title = this.#post.title;
    }

    await expect(Loose.query()).rejects.toThrow("Loose can repeat a row for each Post");
  });

  it("will read what a join compares to again on every run", async () => {
    const { User, Post } = await ready();
    let org: number | undefined = 1;
    let names: string[] | undefined = ["Ann", "Bob"];

    class Within extends View {
      #user = join(User, (user, where) => {
        where(user.org).equal(org as number);

        if (names)
          where(user.name).in(names);
      });
      name = this.#user.name;
    }

    class Titled extends View {
      #user = join(Within);
      #post = join(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
      id = this.#post.id;
      title = this.#post.title;
    }

    const query = Query(where => (id: number) => {
      const user = where(Within);
      where(user.id).over(id);
      where(user.id).asc();
      return user.name;
    });
    const titles = Query(where => {
      const post = where(Titled);
      where(post.id).asc();
      return post.title;
    });

    await expect(query(0)).resolves.toEqual(["Ann", "Bob"]);
    await expect(query(1)).resolves.toEqual(["Bob"]);
    await expect(titles).resolves.toEqual(["One", "Two"]);

    names = ["Cam", "Bob"];
    const first = query(0).then(rows => rows);
    org = 2;
    const second = query(0).then(rows => rows);
    const third = titles.then(rows => rows);
    org = 3;
    await expect(Promise.all([first, second, third])).resolves.toEqual([["Bob"], ["Cam"], ["Three"]]);
    await expect(query(0)).resolves.toEqual([]);
    await expect(Within.query()).resolves.toEqual([]);

    const changed = "Within joins by other conditions than when this query was built - build it again.";
    const run = async () => query(0);

    org = undefined;
    await expect(run()).rejects.toThrow(changed);

    org = 1;
    names = ["Ann"];
    await expect(run()).rejects.toThrow(changed);

    names = undefined;
    await expect(run()).rejects.toThrow(changed);
    await expect((async () => titles)()).rejects.toThrow(changed);

    names = ["Ann", "Bob"];
    await expect(run()).resolves.toEqual(["Ann", "Bob"]);
  });

  it("will not take a join by math on its own column as matching one row", async () => {
    const { User, Post } = await ready();
    const { add, sub } = Query.fn;

    const loose = (right: (post: any, user: any) => unknown) => class Loose extends View {
      #user = join(User);
      #post = join(Post, (post, where) => {
        where(post.owner).over(this.#user.org, true);
        where(post.owner).equal(this.#user.id as number);
        where(post.id).equal(right(post, this.#user) as any);
      });
      title = this.#post.title;
    };

    const tight = loose((_, user) => sub(add(user.id, 1), 1));
    const message = "Loose can repeat a row for each Post";

    await expect(loose(post => add(post.id, 0)).query()).rejects.toThrow(message);
    await expect(loose((post, user) => add(add(user.id, 0), post.owner)).query()).rejects.toThrow(message);
    await expect(tight.query({ id: asc() })).resolves.toEqual([
      { id: 1, title: "One" },
      { id: 2, title: "Two" },
      { id: 3, title: "Three" }
    ]);
  });

  it("will follow a join's callback given only at times", async () => {
    const { User } = await ready();
    let org: number | undefined;
    let more = 0;

    class Within extends View {
      #user = join(User, org === undefined ? undefined : (user, where) => {
        where(user.org).equal(org as number);
        where(user.id).over(Query.fn.add(user.org, more - 9));
      });
      name = this.#user.name;
    }

    const names = () => Query(where => {
      const user = where(Within);
      where(user.id).asc();
      return user.name;
    });

    const open = names();
    await expect(open).resolves.toEqual(["Ann", "Bob", "Cam"]);

    org = 1;
    const kept = names();
    await expect(kept).resolves.toEqual(["Ann", "Bob"]);
    await expect((async () => open)()).rejects.toThrow("build it again");

    org = 2;
    await expect(kept).resolves.toEqual(["Cam"]);

    more = 1;
    await expect((async () => kept)()).rejects.toThrow("build it again");
  });
});

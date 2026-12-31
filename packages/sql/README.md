# @expressive/sql

Entities on [`@expressive/mvc`](https://github.com/gabeklein/expressive) Model, stored in SQLite with nothing else installed. Re-exports [`@expressive/orm`](https://github.com/gabeklein/expressive/tree/main/packages/orm): entities, field helpers, `Query` and a connection come from this one import. Full guide: [GUIDE.md](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md). Agent skill: [skills/expressive-sql](skills/expressive-sql/SKILL.md), shipped in the package with `expressive-orm`'s declared.

```sh
npm install @expressive/sql @expressive/mvc
```

SQLite is built into Bun (`bun:sqlite`) and Node 24 (`node:sqlite`). Elsewhere add `better-sqlite3` or `sqlite3`; the first found is used.

```ts
import { Query, SQLiteConnection, Type, greaterThan, num, one, str } from '@expressive/sql';

class User extends Type {
  name = str();
  age = num(null);
}

class Post extends Type {
  author = one(User);
  title = str({ datatype: "varchar", length: 120 });
}

const db = await SQLiteConnection.new([User, Post], "app.db");

const gabe = await User.new({ name: "Gabe", age: 35 });
await Post.insert({ author: gabe, title: "Hello" });

const adults = await User.query({ age: greaterThan(17) });

const titles = await Query(where => {
  const post = where(Post);

  where(post.author.name).equal("Gabe");

  return post.title;
});

gabe.get(({ name }) => console.log(name));
await gabe.set({ name: "Gabriel" });

await db.close();
```

`SQLiteConnection.new(types, filename?)` or `SQLiteConnection.new(types, { source?, timestamps? })` binds the classes; awaiting it creates missing tables, adds missing columns, indexes and `unique`, and checks existing columns. SQLite cannot add a required column defaulting to `sql.now`, or a `unique` one with a `fallback`; `sync` reports those. Omit `filename` for an in-memory database. `timestamps` is `"ms"` (default), `"seconds"` or `"iso"` - see [Datatypes](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#datatypes). As `source`, pass an `Engine` for any other SQLite host - see [SQLite hosts](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#sqlite-hosts).

## Also here

- `db.raw` - tagged templates for a statement `Query` can't express, each value bound as a parameter. See [Query](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#query).
- `sqlite(file, { migrations, seed })` - opens a file as an `Engine`, applying `.sql` migrations. See [Migrations](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#migrations).
- `expressive sql check` and `sync` - compare or update a database from the command line. See [Command line](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#command-line).
- `Connection` - the SQL connection base: orm's floor implemented over `Query`, so a dialect supplies `prepare` (with a `Generator` subclass) and `sync`.
- `Generator` - renders a `Query` builder as SQL.
- Driver seams - `Builder`, `DataTable`, `DataField`, `Parameter`, `Computed`, `QueryTemplate`, `Where` - import from `@expressive/orm/driver`. A dialect package lists `@expressive/orm` as a direct dependency, at the range this package depends on.
- `codecs` - how SQL stores each field helper's plain values, by helper; a dialect extends the map. `sql` - shorthand for orm's portable datatypes. See [Datatypes](https://github.com/gabeklein/expressive/blob/main/packages/orm/GUIDE.md#datatypes).

SQLite has no live rows - neither `node:sqlite` nor `bun:sqlite` exposes an update hook. For those, use [`@expressive/postgres`](https://github.com/gabeklein/expressive/tree/main/packages/postgres).

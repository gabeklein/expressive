// @acme/db, whose package.json has "bin": { "acme": "bin.js" }
class Db extends Model {
  static help = "Migrate and seed.";

  migrate = cmd({ lazy: () => import("./migrate.js") });
}

export default main(import.meta, Db, { as: "acme", name: "db" });

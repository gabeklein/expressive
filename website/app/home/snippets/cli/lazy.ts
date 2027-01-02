class Shop extends Model {
  import = cmd({
    lazy: () => import("./import.ts"),
    help: "Load products from a file."
  });

  report = cmd({
    lazy: () => import("./report.ts"),
    help: "Write this month's report."
  });
}

// shop report    reads report.ts, and not import.ts

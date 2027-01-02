class Shop extends Model {
  quiet = flag({ short: "q", help: "say less" });

  orders = cmd({ from: Orders });
  import = cmd({ lazy: () => import("./import.ts") });
}

// shop orders --open -q
// shop help import

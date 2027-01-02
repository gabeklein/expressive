class Shop extends Model {
  quiet = flag({ short: "q", help: "say less" });

  orders = cmd({ from: Orders });
  refund = cmd({ from: Refund });
}

// shop orders --open -q
// shop refund 1042 --reason late
// shop help refund

import { Model } from '@expressive/mvc';

type Item = { name: string; price: number; qty: number };

class Cart extends Model {
  items = [] as Item[];
  taxRate = 0.0825;

  get total() {
    return this.subtotal * (1 + this.taxRate);
  }

  get subtotal() {
    let sum = 0;
    for (const item of this.items) {
      sum += item.price * item.qty;
    }
    return sum;
  }

  add(item: Item) {
    this.items = [...this.items, item];
  }
}

function Checkout() {
  const { items, subtotal, total } = Cart.get();

  return (
    <section>
      <p>{items.length} items</p>
      <p>Subtotal: {subtotal}</p>
      <p>Total: {total}</p>
    </section>
  );
}

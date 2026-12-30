import { Model } from '@expressive/mvc';

class Cart extends Model {
  items: string[] = [];

  get count() {
    return this.items.length;
  }

  add(item: string) {
    this.items = [...this.items, item];
  }
}

const cart = Cart.new();

cart.get(({ count }) => console.log(count)); // 0
cart.add('Tea'); // logs 1

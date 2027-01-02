// models/show.ts
import { map, Model } from "@expressive/mvc";
import { Conflict } from "@expressive/dev/server";

export class Show extends Model {
  seats = 3;
  price = 20;
  holds = map<string, number>();

  get free() {
    return this.seats - this.holds.size;
  }

  hold(name: string) {
    if (!this.free) throw new Conflict();

    this.holds.set(name, this.price);

    return { name, price: this.price };
  }
}

export const show = Show.new();

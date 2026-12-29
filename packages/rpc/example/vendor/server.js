const rows = new WeakMap();

export class Table {
  id = 0;

  static async add(values) {
    const kept = await this.all();
    const row = Object.assign(new this(), values, { id: kept.length + 1 });

    kept.push(row);

    return row;
  }

  static async all() {
    return rows.get(this) ?? rows.set(this, []).get(this);
  }

  toJSON() {
    return { ...this };
  }

  static server() {
    return ({ add }) => (add ? this.add(add) : this.all());
  }
}

export class TallyError extends Error {}

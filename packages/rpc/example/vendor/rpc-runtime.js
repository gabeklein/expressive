export class Table {
  static remote({ send }) {
    return class extends this {
      static async add(values) {
        return Object.assign(new this(), await send({ add: values }));
      }

      static async all() {
        const rows = await send({});

        return rows.map(row => Object.assign(new this(), row));
      }
    };
  }
}

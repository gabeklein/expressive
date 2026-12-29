export class Table {
  static client(link, send) {
    return class extends this {
      static async add(values) {
        return Object.assign(new this(), await send({ add: values }));
      }

      static async all() {
        const rows = await send({});

        return rows.map(row => this.fromServer(row));
      }

      static fromServer(row) {
        return Object.assign(new this(), row);
      }
    };
  }
}

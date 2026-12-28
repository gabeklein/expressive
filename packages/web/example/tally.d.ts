declare module "tally" {
  export class Table {
    id: number;

    static add<T extends Table>(this: new () => T, values: Partial<T>): Promise<T>;
    static all<T extends Table>(this: new () => T): Promise<T[]>;
  }
}

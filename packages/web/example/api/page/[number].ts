import { NotFound } from "@expressive/web/server";

export function GET(this: { number: string }) {
  if (!/^\d+$/.test(this.number)) throw new NotFound(`${this.number} is not a page number.`);

  return { page: Number(this.number) };
}

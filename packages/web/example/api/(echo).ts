import { Current } from "@expressive/web/server";

export async function POST() {
  const { json } = Current.get();

  return { echo: await json() };
}

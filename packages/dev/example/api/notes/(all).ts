import { Current } from "@expressive/dev/server";

import { notes } from "../../server/notes";

export const GET = () => notes.list;

export async function POST() {
  const { text } = (await Current.get().json()) as { text: string };

  return { count: notes.add(text) };
}

import { Current } from "@expressive/web/server";

export async function served() {
  return Current.get().url.pathname;
}

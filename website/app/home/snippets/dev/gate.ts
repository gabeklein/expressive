// api/admin/index.ts
import { Current, Unauthorized } from "@expressive/dev/server";

export default async () => {
  const { user } = await session(Current.get().cookies);

  if (!user) throw new Unauthorized("Sign in first.");
};

import { todos } from "../../data/todos";

export async function stats(): Promise<{ total: number; done: number }> {
  const { count } = await import("../../data/count");

  return count(todos);
}

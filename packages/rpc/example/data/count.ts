import type { Todo } from "./todos";

export const count = (todos: Todo[]) => ({ total: todos.length, done: todos.filter(todo => todo.done).length });

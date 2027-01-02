import { Type, bool, str } from '@expressive/sql';

// A table, and its columns
export class Task extends Type {
  title = str();
  done = bool({ fallback: false });
}

// Add a row
await Task.new({ title: 'Call Ann' });

// Find the open ones
const open = await Task.where({ done: false });

// Change one, and it is saved
await open[0].set({ done: true });

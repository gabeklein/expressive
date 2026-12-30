// db/index.ts
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const notes = sqliteTable('notes', {
  id: integer().primaryKey(),
  text: text().notNull(),
  done: integer({ mode: 'boolean' }).notNull().default(false),
  added: integer({ mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date())
});

export type Note = typeof notes.$inferSelect;

export const db = drizzle(new Database('notes.db'));

// app/actions.ts
'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { db, notes } from '../db';

export async function addNote(form: FormData) {
  await db.insert(notes).values({ text: String(form.get('text')) });
  revalidatePath('/');
}

export async function setDone(id: number, done: boolean) {
  await db.update(notes).set({ done }).where(eq(notes.id, id));
  revalidatePath('/');
}

// app/page.tsx
import { asc } from 'drizzle-orm';

import { db, notes } from '../db';
import { addNote } from './actions';
import { Item } from './item';

export const dynamic = 'force-dynamic';

export default async function Notes() {
  const rows = await db.select().from(notes).orderBy(asc(notes.added));

  return (
    <main>
      <form action={addNote}>
        <input name="text" />
        <button>Add</button>
      </form>
      <ul>
        {rows.map((note) => (
          <Item key={note.id} note={note} />
        ))}
      </ul>
    </main>
  );
}

// app/item.tsx
'use client';

import { useOptimistic, useTransition } from 'react';

import type { Note } from '../db';
import { setDone } from './actions';

export function Item({ note }: { note: Note }) {
  const [, startTransition] = useTransition();
  const [done, setOptimistic] = useOptimistic(note.done);

  function toggle() {
    startTransition(async () => {
      setOptimistic(!done);
      await setDone(note.id, !done);
    });
  }

  return (
    <li>
      <label>
        <input type="checkbox" checked={done} onChange={toggle} />
        {note.text}
      </label>
    </li>
  );
}

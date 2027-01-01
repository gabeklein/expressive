# Editing pages in place

Trunk for `@expressive/mdx/edit`, on `feat/mdx-edit`. Experimental, and not coming to `main` until the whole editor is ready. This file does not land on `main`.

## Scope

- An opt-in plugin of `@expressive/mdx`: `plugins: [edit(), mdx()]`. Without it nothing changes, and nothing of it is ever in a build.
- Edits `.mdx` prose in the page under `expressive dev`, and writes it to the file it came from. Aim: light parity with popular site builders, for docs sites.
- Local only. The dev server answers a browser on the same computer, or one `https` address named in `EDIT_ORIGIN`, for a proxy that checks who is signed in.

Out: editing a deployed site, JSX text and styles. A package of its own (`@expressive/edit`) is the long-term home once it does more than MDX.

## Shape

- **Never guess.** A change is written to one block, then the page is read again. It is accepted only if exactly the wanted text, marks and structure changed, and refused otherwise. Source that didn't change is kept byte for byte.
- **The dev server holds the versions.** It serves the current one to the page, so unsaved work renders for real and survives a reload. Saving writes the file. Changes made outside are merged; a conflict blocks saving. Undoing never reverts what another program wrote.
- **Edit mode.** Any prose is one click away. ⌘-click (Ctrl off a Mac) turns the mode on from outside it and follows links inside it. Formatting is in a popover at the selection.
- **History is a timeline** in the bottom bar: undo and redo that can be dragged. No list of changes.
- **Diff is a mode of the timeline.** It adds a second handle, on the last save unless moved, and the file's commits.
- **Highlights are drawn by us**, for selections and changes alike.
- Hot refreshes never move a handle, a drag, the caret or the scroll position.

## Plan

1. Source engine: find prose in a page, rewrite, split and join it.
2. Editing in the page, as two PRs: the dev server's versions, saving and who may edit; then the page's edit mode, popover, undo and save, with the plugin's export.
3. Timeline: undo and redo that can be dragged.
4. Diff, as two PRs: the dev server's comparison of two versions or commits; then the timeline's second handle and the drawn highlights.
5. A + menu to add blocks and components.
6. Then, one each: block handles, component props, images, pages in the sidebar.

## Before `main`

- Skill docs, a guide page and a changeset.
- Safari and Firefox, a real accent menu and a Japanese keyboard.

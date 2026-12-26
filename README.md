# Stillpage

A calm, Notion-style workspace built with Vue 3, Tiptap and TypeScript on one Cloudflare Worker. Use it at [stillpage.baniamin.com](https://stillpage.baniamin.com/).

**One account, two apps.** Stillpage signs in with the same accounts as [Stillnote](https://stillnote.baniamin.com/). An account made in either app works in the other with the same username and password. Each app keeps its own session, so you sign in to each app once.

## Features

- **Block editor**: type `/` for text, headings, to-do lists, bulleted and numbered lists, toggles, quotes, callouts, code with syntax highlighting, dividers, images, sub-pages and databases. Markdown shortcuts (`#`, `-`, `1.`, `[]`, `>`, ```` ``` ````, `**bold**`) work as you type.
- **Formatting toolbar**: select text for bold, italic, underline, strikethrough, inline code, links, text colours and highlights.
- **Block handles**: hover a block to drag it somewhere else with `⋮⋮`, or click the handle to delete, duplicate or turn it into another block type. `+` adds a block below.
- **Nested pages**: pages live in a tree in the sidebar. Drag pages to reorder them or nest them. Pages have an emoji icon, a gradient or uploaded cover, and breadcrumbs.
- **Links and backlinks**: type `@` or `[[` to link a page. Each page lists the pages that link to it.
- **Databases**: table and board views of the same rows. Properties can be text, number, select, multi-select, date, checkbox or URL. Each view has its own filters and sorts. Drag cards between board columns. Every row opens as a full page with its properties at the top.
- **Search**: `Ctrl/⌘ + K` searches titles and page text.
- **Favourites, recent pages and Trash**: trashed pages can be restored or deleted permanently, along with everything inside them.
- **Version history**: open `⋯` → **Version history** on a page to preview an earlier version or restore it. Stillpage saves one about every 10 minutes while you edit.
- **Publish to web**: share a read-only link to any page. Viewers don't need an account.
- **Images**: upload from the slash menu, or paste or drop images into a page. They're stored in R2, up to 5 MB per image and 250 MB per account.
- **Export** a page as Markdown, or duplicate it (a duplicated database includes its rows).
- **Light and dark themes** in the same style as the portfolio and Stillnote. Works on phones.

## Develop

Use Node.js 22.12 or newer.

```sh
npm ci
npm test                 # Worker API + database logic tests
npm run build
npm run db:migrate:local # creates the tables in the local D1 database
npm run serve            # wrangler dev: UI, API, D1 and R2 on http://localhost:8787
```

Rebuild after UI changes, or run `npm run dev` for the Vite UI with hot reload. It proxies `/api` to `npm run serve`.

## Architecture

- `worker/` holds the API: `auth.ts` (shared with Stillnote, plus a Stillpage cookie), `pages.ts` (pages, databases, rows, publish, search) and `images.ts` (R2 uploads).
- Every page, database and database row is one row in `stillpage_pages`. A row is a page whose parent is a database, and its property values are in `props`. A database keeps its properties and views in `schema`.
- Body edits carry the version they're based on. If another tab or device saved newer text, the editor opens the saved version and offers **Keep as a copy** for your unsaved draft. Drafts are available in the same browser and account after a reload. The copy is a new private page.
- `stillpage_versions` holds earlier page bodies: the newest 20 per page, up to 2 MB per page and 25 MB per account (the oldest go first). A snapshot is written in the same D1 batch as the save. Without migration `0002`, saving still works and Version history says it isn't available yet. Versions are deleted with their page.
- `src/editor/` holds the Tiptap setup: slash menu, page links, callouts and the drag handle.
- `src/database/` holds the views. `db.ts` has the filter, sort and type-conversion logic, which is unit-tested.

## Shared database

`wrangler.jsonc` binds the existing `stillnote-db` D1 database:

- `accounts`, `sessions` and `auth_limits` belong to both apps. `0001_stillpage.sql` creates them with `IF NOT EXISTS`, so it does nothing to them in production and still works on a fresh local database. Keep their definitions identical to Stillnote's.
- Stillpage's own tables use the `stillpage_` prefix. Their migration history is kept in `stillpage_migrations`, so it never clashes with Stillnote's `d1_migrations`.

## Deploy

Cloudflare Workers Builds is connected to `MasterBen00/stillpage`. Pushes to `master` build from the repository root with `npm run build` and deploy with `npx wrangler deploy`; other branches get preview builds. Apply new D1 migrations before pushing them with `npm run db:migrate:remote`.

First-time setup (already done):

1. `npx wrangler r2 bucket create stillpage-images`
2. `npm run db:migrate:remote`
3. `npm run deploy`, or connect the repository to Cloudflare Workers Builds the same way as Stillnote.

The Worker serves `stillpage.baniamin.com` as a custom domain.

## Licence

The code is open source under the [MIT licence](LICENSE).

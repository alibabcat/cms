# Articles in /admin with a Lexical Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff write articles in `/admin/articles` with a Lexical editor (images, video via the S3-backed uploads), and the public site shows them from the database with `next/image`.

**Architecture:** The server's `Article` row stores the Lexical editor state (`contentJson`) plus a plain-text copy (`content`) for search, both cleaned by one server function. The website fetches articles from the API with ISR and renders the JSON as React through a pure renderer that receives the image and video components. A one-off server script converts the 8 MDX files into Lexical JSON and upserts them; then MDX is removed from the website.

**Tech Stack:** Express + Prisma (Postgres), `node:test`; Next.js 16 (plain JS, RTL), `lexical` + `@lexical/react` + `@lexical/rich-text` + `@lexical/list` + `@lexical/link` + `@lexical/table` + `@lexical/headless`; `mdast-util-from-markdown` + `mdast-util-gfm` + `micromark-extension-gfm` (server, import only).

**Spec:** [docs/superpowers/specs/2026-12-30-admin-articles-lexical-design.md](../specs/2026-12-30-admin-articles-lexical-design.md)

**Deviation from spec (planner's call):** `content` holds a **plain-text** copy computed on the server from `contentJson` (`lexicalText`), not browser-generated HTML. It is used only for search; plain text matches better, needs no `@lexical/html`/DOM, and the import script gets it for free.

## Global Constraints

- pnpm only (`pnpm add`, `pnpm --filter <pkg> …`, `pnpm exec`). Never edit `.env` / `.env.example`.
- Website is plain JS, Persian RTL; never create `middleware.ts`.
- Image upload ≤ 5 MB (`POST /api/uploads`), video ≤ 150 MB mp4/webm (`POST /api/uploads/media`); both return `{ url: '/uploads/<name>' }`.
- Drafts (`published: false`) never appear on the public site, its API list/detail, or the sitemap.
- Public article pages revalidate every 60 s; if the API is down at build time the build still succeeds (empty list).
- No `dangerouslySetInnerHTML` for article bodies.
- Link hrefs rendered on the site: only `http:`, `https:`, `mailto:`, `tel:`, or a path starting with a single `/`.
- After code changes run `graphify update .` (repo root).

## Review Focus

1. **Malformed or hostile `contentJson`** (not JSON, wrong root, `javascript:` link, unknown node types) — server rejects non-JSON/non-root with a Persian 400; renderer skips unknown nodes and drops unsafe hrefs. Tests in Task 1 and Task 3.
2. **Mass assignment on `PUT /api/articles/:id`** (today `req.body` goes straight to Prisma: `id`, `updatedAt`, arbitrary keys) — only whitelisted fields are written. Test in Task 1.
3. **Image without stored width/height** (pasted image whose size failed to load, imported content) — renders with fallback 1200×675 and `style={{ width: '100%', height: 'auto' }}`, never throws. Test in Task 3.
4. **Draft reached by slug** (`GET /api/articles/:slug` for an unpublished row) — 404. Test in Task 1.
5. **Slug collision on edit** (renaming an article's slug to one already used) — 409 with a Persian message instead of a 500/404. Test in Task 1.

---

### Task 1: Server — clean article input, plain-text copy, public shape

**Files:**
- Create: `apps/server/src/lib/articles.js`
- Modify: `apps/server/src/routes/articles.js`, `apps/server/prisma/schema.prisma` (model `Article`), `apps/server/package.json` (append `test/articles.test.js` to `test`)
- Test: `apps/server/test/articles.test.js`

**Interfaces:**
- Produces (lib/articles.js):
  - `slugify(s: string): string` (moved from the route, same behaviour)
  - `lexicalText(json: object): string` — text of every `text` node, blocks joined by `\n`, trimmed.
  - `cleanArticleInput(body: object, { partial?: boolean }): { data?: object, error?: string }` — whitelist `title, slug, excerpt, contentJson, cover, author, tags, published`. `title` required unless `partial`. `contentJson` accepted as string or object; must parse to an object with `root.type === 'root'` else error `'محتوای مقاله نامعتبر است'`; stored as a JSON string, and `data.content = lexicalText(parsed)`. `published` coerced to boolean. `slug` passed through `slugify` when given; when absent and not `partial`, `slugify(title)`. Strings trimmed.
  - `articleSummary(row)` → `{ id, title, slug, excerpt, cover, author, tags, createdAt, updatedAt }`
  - `articleDetail(row)` → `articleSummary(row)` + `{ contentJson: object | null }` (parsed; `null` when empty/invalid)
- Produces (HTTP):
  - `GET /api/articles?search&tag&limit` → `articleSummary[]`, published only, newest first
  - `GET /api/articles/:slug` → `articleDetail` or 404 (also for drafts)
  - `GET /api/articles/admin/all` → raw rows (admin needs `contentJson`, `published`)
  - `POST /api/articles`, `PUT /api/articles/:id` → raw row; 400 `{message}` on `error`; 409 `{ message: 'این نامک قبلا استفاده شده است' }` on unique-slug conflict (Prisma `P2002`) for PUT; POST keeps the existing suffix-on-collision behaviour.

- [ ] **Step 1: Add `contentJson String @default("")` to `model Article`; run `pnpm db:push` (repo root) and `pnpm --filter @kiawosch/server exec prisma generate`.** Expected: "Your database is now in sync".

- [ ] **Step 2: Write the failing tests** in `apps/server/test/articles.test.js` (pure functions, same style as `test/schedule.test.js`):

```js
const doc = (children) => ({ root: { type: 'root', children } })
const p = (text) => ({ type: 'paragraph', children: [{ type: 'text', text, format: 0 }] })

test('lexicalText joins blocks and nested text', () => {
  const json = doc([p('سلام'), { type: 'list', children: [{ type: 'listitem', children: [{ type: 'text', text: 'یک' }] }] }])
  assert.equal(a.lexicalText(json), 'سلام\nیک')
})
test('contentJson must be a Lexical root', () => {
  assert.equal(a.cleanArticleInput({ title: 'x', contentJson: '{bad' }).error, 'محتوای مقاله نامعتبر است')
  assert.equal(a.cleanArticleInput({ title: 'x', contentJson: { foo: 1 } }).error, 'محتوای مقاله نامعتبر است')
  const { data } = a.cleanArticleInput({ title: ' عنوان ', contentJson: doc([p('متن')]) })
  assert.equal(data.title, 'عنوان')
  assert.equal(data.content, 'متن')
  assert.deepEqual(JSON.parse(data.contentJson), doc([p('متن')]))
  assert.equal(data.slug, 'عنوان')
})
test('only whitelisted fields survive', () => {
  const { data } = a.cleanArticleInput({ id: 9, updatedAt: 'x', content: '<script>', evil: 1, title: 't', published: 'false' }, { partial: true })
  assert.deepEqual(Object.keys(data).sort(), ['published', 'slug', 'title'])
  assert.equal(data.published, false)
})
test('title required unless partial', () => {
  assert.match(a.cleanArticleInput({}).error, /عنوان/)
  assert.equal(a.cleanArticleInput({ excerpt: 'e' }, { partial: true }).error, undefined)
})
test('detail parses contentJson, summary omits bodies', () => {
  const row = { id: 1, title: 't', slug: 's', excerpt: '', cover: '', author: '', tags: '', published: true, content: 'متن', contentJson: JSON.stringify(doc([])), createdAt: new Date(0), updatedAt: new Date(0) }
  assert.equal('content' in a.articleSummary(row), false)
  assert.equal('contentJson' in a.articleSummary(row), false)
  assert.deepEqual(a.articleDetail(row).contentJson, doc([]))
  assert.equal(a.articleDetail({ ...row, contentJson: '' }).contentJson, null)
})
```

Note: `published: 'false'` → `false`; `true`/`'true'`/`1` → `true`.

- [ ] **Step 3: Run** `pnpm --filter @kiawosch/server exec node --test test/articles.test.js` — Expected: FAIL (module not found).

- [ ] **Step 4: Implement `apps/server/src/lib/articles.js`** per the Interfaces block.

- [ ] **Step 5: Run the test again** — Expected: PASS.

- [ ] **Step 6: Rewire `routes/articles.js`**: import from `../lib/articles.js`; public list maps `articleSummary`, detail returns `articleDetail` and 404s drafts (already); POST uses `cleanArticleInput(body)`; PUT uses `cleanArticleInput(body, { partial: true })` and maps Prisma `P2002` to 409, `P2025` to 404. Search `OR` keeps `content` (now plain text).

- [ ] **Step 7: Run** `pnpm test:server` — Expected: all pass.

- [ ] **Step 8: Commit** `git add apps/server && git commit -m "Articles API: Lexical JSON body, plain-text search copy, whitelisted fields"` (with the repo's Co-Authored-By trailer).

---

### Task 2: Server — import the MDX articles as Lexical JSON

**Files:**
- Create: `apps/server/src/lib/markdown-to-lexical.js`, `apps/server/scripts/import-mdx-articles.js`
- Modify: `apps/server/package.json` (deps + test list)
- Test: `apps/server/test/markdown-to-lexical.test.js`

**Interfaces:**
- Consumes: `cleanArticleInput` (Task 1).
- Produces:
  - `markdownToLexical(md: string): { root }` — Lexical serialized state (version 1 nodes, `direction: 'rtl'`).
  - `parseMdxArticle(source: string): { meta: object, body: string }` — `meta` from the `export const meta = {…}` literal (evaluated with `new Function('return (' + literal + ')')()`; files are our own), `body` the rest.
- Node mapping (mdast → Lexical type): `heading` depth 2/3/4 → `heading` tag `h2`/`h3`/`h4` (depth 1 → `h2`); `paragraph` → `paragraph`; `text` → `text` (format bits: bold 1, italic 2, strikethrough 4, underline 8, code 16, combined for nesting); `strong`/`emphasis`/`delete`/`inlineCode` → those bits; `link` → `link` `{ url }`; `list` → `list` `{ listType: ordered ? 'number' : 'bullet', tag: 'ol'|'ul', start }`, `listItem` → `listitem` (a paragraph inside a list item is unwrapped into the item's children; a nested list stays a child); `blockquote` → `quote` (inner paragraphs joined with `linebreak` nodes); `table` → `table` > `tablerow` > `tablecell` `{ headerState: row 0 ? 1 : 0 }` each holding one `paragraph`; `thematicBreak` → `horizontalrule`; `break` → `linebreak`; `image` → `image` `{ src, alt, width: 0, height: 0 }`; anything else → its text as a paragraph.

- [ ] **Step 1:** `pnpm --filter @kiawosch/server add mdast-util-from-markdown mdast-util-gfm micromark-extension-gfm`.

- [ ] **Step 2: Write failing tests:**

```js
test('headings, emphasis, links', () => {
  const { root } = m.markdownToLexical('## عنوان\n\nمتن **پررنگ _کج_** و [لینک](https://x.ir)')
  assert.equal(root.children[0].type, 'heading'); assert.equal(root.children[0].tag, 'h2')
  const para = root.children[1].children
  assert.deepEqual(para.filter((n) => n.type === 'text').map((n) => [n.text, n.format]), [['متن ', 0], ['پررنگ ', 1], ['کج', 3], [' و ', 0]])
  assert.equal(para.at(-1).type, 'link'); assert.equal(para.at(-1).url, 'https://x.ir')
})
test('gfm table: header row then body rows', () => {
  const { root } = m.markdownToLexical('| a | b |\n|---|---|\n| 1 | 2 |')
  const t = root.children[0]
  assert.equal(t.type, 'table'); assert.equal(t.children.length, 2)
  assert.equal(t.children[0].children[0].headerState, 1); assert.equal(t.children[1].children[1].headerState, 0)
  assert.equal(t.children[1].children[1].children[0].children[0].text, '2')
})
test('lists unwrap paragraphs, quote and rule', () => {
  const { root } = m.markdownToLexical('- **ویژگی**: یک\n- دو\n\n> نقل\n\n---')
  assert.equal(root.children[0].listType, 'bullet'); assert.equal(root.children[0].children[0].children[0].format, 1)
  assert.equal(root.children[1].type, 'quote'); assert.equal(root.children[2].type, 'horizontalrule')
})
test('parseMdxArticle reads meta and body', () => {
  const { meta, body } = m.parseMdxArticle("export const meta = {\n  slug: 'a',\n  title: 'ت',\n}\n\nمتن")
  assert.deepEqual(meta, { slug: 'a', title: 'ت' }); assert.equal(body.trim(), 'متن')
})
test('every real MDX article converts without unknown nodes', async () => { /* read apps/website/src/content/articles/*.mdx via fs, assert each converts and contains no node type outside the mapping list */ })
```

(The last test enumerates the allowed types `root, paragraph, heading, text, link, list, listitem, quote, table, tablerow, tablecell, horizontalrule, linebreak, image` and walks every converted article. Skip it with `{ skip: !exists }` once Task 6 deletes the files.)

- [ ] **Step 3: Run** `pnpm --filter @kiawosch/server exec node --test test/markdown-to-lexical.test.js` — Expected: FAIL.

- [ ] **Step 4: Implement `markdown-to-lexical.js`** with `fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })` and the mapping above. Every element node carries `direction: 'rtl', format: '', indent: 0, version: 1`; text nodes `detail: 0, mode: 'normal', style: '', version: 1`.

- [ ] **Step 5: Run the test** — Expected: PASS. Add both new test files to the `test` script.

- [ ] **Step 6: Implement `scripts/import-mdx-articles.js <dir>`**: for each `.mdx`, `parseMdxArticle`, `cleanArticleInput({ ...meta, contentJson: markdownToLexical(body), published: true })`, then `prisma.article.upsert({ where: { slug }, create: { ...data, createdAt: new Date(meta.createdAt) }, update: data })`. Print one line per article: `✔ <slug>`. Exit non-zero on any error.

- [ ] **Step 7: Run it against the dev DB:** `pnpm --filter @kiawosch/server exec node scripts/import-mdx-articles.js ../website/src/content/articles` — Expected: 8 `✔` lines; `curl -s localhost:4635/api/articles | node -e "console.log(JSON.parse(require('fs').readFileSync(0)).length)"` prints `8`.

- [ ] **Step 8: Commit** `"Import the MDX articles into the database as Lexical JSON"`.

---

### Task 3: Website — Lexical JSON renderer

**Files:**
- Create: `apps/website/src/lib/lexical-render.mjs`, `apps/website/test/lexical-render.test.mjs`
- Modify: `apps/website/package.json` (`"test": "node --test test/"`), root `package.json` (`"test:website": "pnpm --filter @kiawosch/website test"`)

**Interfaces:**
- Produces: `renderLexical(state: object | null, components: { Image, Video }): ReactNode` — uses `React.createElement` only (no JSX, no `@/` imports, so `node --test` can load it). `Image` receives `{ src, alt, width, height }`; `Video` receives `{ src, poster }`. Exports `safeHref(url: string): string | null`.
- Output mapping: `paragraph`→`p`, `heading`→its `tag` (only h2–h4, else h2), `quote`→`blockquote`, `list`→`ul`/`ol` (with `start`), `listitem`→`li`, `link`→`a` (`href` via `safeHref`; external gets `target="_blank" rel="noopener noreferrer"`; unsafe → children only), `linebreak`→`br`, `horizontalrule`→`hr`, `table`→`div.table-wrap > table > tbody`, `tablerow`→`tr`, `tablecell`→`th` when `headerState` ≠ 0 else `td`, `text`→string wrapped by format bits (16 `code`, 1 `strong`, 2 `em`, 8 `u`, 4 `s`, innermost first in that order), `image`→`Image` (width/height 0 or missing → 1200×675), `video`→`Video`. Unknown element with children → children in a fragment; unknown leaf → nothing. Every element gets a stable `key` (index path).

- [ ] **Step 1: Write failing tests** (render with `renderToStaticMarkup` from `react-dom/server`, stub components):

```js
const Image = (p) => React.createElement('img', { 'data-w': p.width, 'data-h': p.height, src: p.src, alt: p.alt })
const Video = (p) => React.createElement('video', { src: p.src, poster: p.poster })
const html = (children) => renderToStaticMarkup(renderLexical({ root: { type: 'root', children } }, { Image, Video }))

test('text formats nest', () => assert.equal(html([{ type: 'paragraph', children: [{ type: 'text', text: 'x', format: 3 }] }]), '<p><strong><em>x</em></strong></p>'))
test('unsafe link loses its href', () => {
  assert.equal(html([{ type: 'paragraph', children: [{ type: 'link', url: 'javascript:alert(1)', children: [{ type: 'text', text: 'a' }] }] }]), '<p>a</p>')
  assert.equal(safeHref('//evil.example'), null); assert.equal(safeHref('/courses'), '/courses')
})
test('image without size gets fallback', () => assert.match(html([{ type: 'image', src: '/uploads/a.png', alt: 'ع' }]), /data-w="1200" data-h="675"/))
test('table header row uses th', () => assert.match(html([{ type: 'table', children: [{ type: 'tablerow', children: [{ type: 'tablecell', headerState: 1, children: [] }] }] }]), /<th><\/th>/))
test('unknown nodes are skipped, null state renders nothing', () => {
  assert.equal(html([{ type: 'mystery', children: [{ type: 'text', text: 'k' }] }, { type: 'blob' }]), 'k')
  assert.equal(renderLexical(null, { Image, Video }), null)
})
test('video passes poster', () => assert.equal(html([{ type: 'video', src: '/uploads/v.mp4', poster: '/uploads/p.jpg' }]), '<video src="/uploads/v.mp4" poster="/uploads/p.jpg"></video>'))
```

- [ ] **Step 2: Run** `pnpm --filter @kiawosch/website test` — Expected: FAIL.
- [ ] **Step 3: Implement `lexical-render.mjs`.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `"Website: render Lexical JSON as React with injected image and video"`.

---

### Task 4: Admin — Lexical editor with image and video uploads

**Files:**
- Create: `apps/website/src/admin/editor/nodes.js` (ImageNode, VideoNode), `apps/website/src/admin/editor/ArticleEditor.jsx`, `apps/website/src/admin/editor/Toolbar.jsx`, `apps/website/src/admin/editor/editor.css`, `apps/website/test/editor-nodes.test.mjs`
- Modify: `apps/website/src/admin/AdminArticles.jsx`, `apps/website/package.json`

**Interfaces:**
- Consumes: `POST /api/uploads` (field `file`, image) and `POST /api/uploads/media` (field `file`, mp4/webm) via the existing `api` helper in `src/lib/api.js` — use whatever upload call `AdminArticles.jsx` already uses for the cover (line ~106).
- Produces:
  - `ImageNode` (`getType() 'image'`, serialized `{ type:'image', version:1, src, alt, width, height }`), `$createImageNode({ src, alt, width, height })`; `VideoNode` (`'video'`, `{ type:'video', version:1, src, poster }`), `$createVideoNode({ src, poster })`. Both `DecoratorNode`s, `decorate()` returns `createElement('img'|'video', …)` (no JSX in this file so the node test can import it). `isInline() false`.
  - `export const ARTICLE_NODES = [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode, TableNode, TableRowNode, TableCellNode, HorizontalRuleNode, ImageNode, VideoNode]`
  - `<ArticleEditor initialJson={object|null} onChange={(json: object) => void} />` — `LexicalComposer` with `ARTICLE_NODES`, `RichTextPlugin`, `HistoryPlugin`, `ListPlugin`, `LinkPlugin` (validate with the same rule as `safeHref`), `TablePlugin`, `HorizontalRulePlugin`, `OnChangePlugin` (emits `editorState.toJSON()`), contenteditable `dir="rtl"`. Pasting or dropping an image file uploads it and inserts an `ImageNode`.
  - Toolbar (react-icons `fi`): paragraph/H2/H3, bold, italic, underline, strikethrough, inline code, bulleted list, numbered list, quote, link (prompt for URL), table (insert 3×3 with header row), horizontal rule, image, video, undo, redo. Image button: pick file → upload → read natural size with `new Image()` → prompt alt text → insert. Video button: pick mp4/webm → upload (show progress/“در حال بارگذاری…”) → optional poster image upload → insert.

- [ ] **Step 1:** `pnpm --filter @kiawosch/website add lexical @lexical/react @lexical/rich-text @lexical/list @lexical/link @lexical/table @lexical/utils @lexical/selection` and `pnpm --filter @kiawosch/website add -D @lexical/headless`. All `@lexical/*` and `lexical` on the same version.

- [ ] **Step 2: Write failing test** `test/editor-nodes.test.mjs`: create `createHeadlessEditor({ nodes: ARTICLE_NODES })`, `parseEditorState` a state containing a paragraph, a table, an `image` (`{ src:'/uploads/a.png', alt:'ع', width:800, height:450 }`) and a `video` (`{ src:'/uploads/v.mp4', poster:'' }`), `setEditorState`, then assert `editor.getEditorState().toJSON()` deep-equals the input after normalising (the image and video nodes' fields unchanged; the output also renders through Task 3's `renderLexical` without throwing).

- [ ] **Step 3: Run** `pnpm --filter @kiawosch/website test` — Expected: FAIL.
- [ ] **Step 4: Implement `nodes.js`.**
- [ ] **Step 5: Run** — Expected: PASS.
- [ ] **Step 6: Implement `ArticleEditor.jsx`, `Toolbar.jsx`, `editor.css`** (RTL, toolbar wraps on phones, images max-width 100%, table cell borders, matches admin colours/day-night variables already used in admin CSS).
- [ ] **Step 7: Wire into `AdminArticles.jsx`**: `empty.contentJson = null`; replace the content `Textarea` with `<ArticleEditor key={editing.id || 'new'} initialJson={parse(editing.contentJson)} onChange={(json) => setEditing((e) => ({ ...e, contentJson: json }))} />`; stop sending `content`; load the editor with `next/dynamic` and `ssr: false`.
- [ ] **Step 8: Manual check** (`pnpm --filter @kiawosch/server dev`, `pnpm --filter @kiawosch/website dev`, log in at `localhost:4630/admin/articles`): create an article with H2, list, table, link, an image and a video; save; reopen — content is identical. With S3 configured the server log shows the bucket store; the file loads from `/uploads/<name>`.
- [ ] **Step 9: Commit** `"Admin: Lexical editor for articles with image and video uploads"`.

---

### Task 5: Website — read articles from the API, render with next/image

**Files:**
- Modify: `apps/website/src/lib/articles.js`, `apps/website/src/app/(site)/articles/page.jsx`, `apps/website/src/app/(site)/articles/[slug]/page.jsx`, `apps/website/src/app/(site)/page.jsx`, `apps/website/src/app/sitemap.js`, `apps/website/src/app/admin/(panel)/links/page.jsx`, `apps/website/src/components/Cards.jsx` (ArticleCard), `apps/website/next.config.mjs` (`images.localPatterns`)
- Create: `apps/website/src/components/ArticleMedia.jsx`

**Interfaces:**
- Consumes: `serverGet` (`src/lib/server-api.js`), `renderLexical` (Task 3), API shapes (Task 1).
- Produces (lib/articles.js, `import 'server-only'`):
  - `async getArticles({ limit } = {}): articleSummary[]` — `serverGet('/articles' + (limit ? '?limit=' + limit : ''), { revalidate: 60 })`, `[]` on null.
  - `async getArticleBySlug(slug): articleDetail | null` — `serverGet('/articles/' + encodeURIComponent(slug), { revalidate: 60 })`.
  - `articleTags(article)` unchanged.
- `ArticleMedia.jsx` exports `ArticleImage({ src, alt, width, height })` → `next/image` with `sizes="(max-width: 860px) 100vw, 800px"`, `style={{ width: '100%', height: 'auto' }}`, `unoptimized` only for absolute `http(s)` URLs (same rule as `Cards.jsx`); `ArticleVideo({ src, poster })` → `<video controls preload="metadata" playsInline poster={poster || undefined} src={src} style={{ width: '100%' }} />`.

- [ ] **Step 1:** Rewrite `lib/articles.js` per Interfaces (drop the MDX imports).
- [ ] **Step 2:** Every consumer `await`s: home (`await getArticles({ limit: 3 })`), list page, sitemap (`safe(() => getArticles())` already handles promises — confirm), admin links page (make the component `async`).
- [ ] **Step 3:** Article page: `export const revalidate = 60`; `export const dynamicParams = true`; `generateStaticParams` returns `(await getArticles()).map(...)`; `generateMetadata` awaits; body becomes `<div className="content">{renderLexical(article.contentJson, { Image: ArticleImage, Video: ArticleVideo })}</div>` in place of `<Content />`; cover `<img>` → `next/image` `priority`, `fill` inside the existing wrapper with `sizes="100vw"` and `objectFit: 'cover'` (keep max height 420).
- [ ] **Step 4:** `ArticleCard` cover `<img>` → `next/image` `fill` with the same `sizes` as `CourseCard`.
- [ ] **Step 5:** `next.config.mjs` `images.localPatterns: [{ pathname: '/uploads/**' }, { pathname: '/**' }]` — keep whatever static paths the site already uses working (check `public/` images still render).
- [ ] **Step 6: Verify:** with the server running and Task 2's import done, `pnpm --filter @kiawosch/website dev`; `/articles` lists 8, each article page shows tables/quotes/lists like before; image requests go to `/_next/image?url=%2Fuploads%2F…`; unpublish one in admin → gone from `/articles` and `/sitemap.xml` within 60 s. Then stop the server and run `pnpm --filter @kiawosch/website build` — Expected: build succeeds.
- [ ] **Step 7: Commit** `"Website: articles from the API, bodies and covers through next/image"`.

---

### Task 6: Remove MDX

**Files:**
- Delete: `apps/website/src/content/articles/*.mdx`, `apps/website/src/mdx-components.jsx`
- Modify: `apps/website/next.config.mjs` (drop `createMDX`/`withMDX` and its comment block; `export default nextConfig`), `apps/website/package.json` (remove `@mdx-js/loader`, `@mdx-js/react`, `@next/mdx`, and `@types/mdx` if present), CLAUDE.md line "Articles are MDX in `src/content/articles/`" → "Articles are in the server's database, edited in `/admin/articles`".

- [ ] **Step 1:** `grep -rn "mdx" apps/website/src apps/website/next.config.mjs` — Expected after the edits: no matches.
- [ ] **Step 2:** `pnpm --filter @kiawosch/website remove @mdx-js/loader @mdx-js/react @next/mdx`; delete the files.
- [ ] **Step 3:** `pnpm test:server && pnpm --filter @kiawosch/website test && pnpm --filter @kiawosch/website build` — Expected: all pass (the markdown-to-lexical real-files test reports skipped).
- [ ] **Step 4:** `graphify update .` and `pnpm codemap`.
- [ ] **Step 5: Commit** `"Remove MDX: articles live in the database"`.

## Deploy note (for the PR description)

Production needs `prisma db push` for the new `contentJson` column (the server's usual path) and one run of `node scripts/import-mdx-articles.js <dir>` against production **before** Task 6 ships, or the 8 articles disappear from the site. Run it from a checkout that still has the MDX files.

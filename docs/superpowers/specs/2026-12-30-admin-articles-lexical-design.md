# Articles in /admin with a Lexical editor — design

Date: 2026-12-30. Status: approved in conversation.

## Intent

Staff publish and fix articles (مقاله) from the website's own `/admin`, in a
rich-text editor with images and video, without a developer or a redeploy.

Today `/admin/articles` ([AdminArticles.jsx](../../../apps/website/src/admin/AdminArticles.jsx))
edits the server's `Article` table through a raw-HTML textarea, but the public
site only reads the 8 MDX files in `apps/website/src/content/articles/`
(via `apps/website/src/lib/articles.js`). Nothing saved in the admin reaches the site.

## Goals

- Replace the HTML textarea with an RTL Lexical editor (`lexical` + `@lexical/react`;
  Payload's `@payloadcms/richtext-lexical` only runs inside Payload's admin).
- Toolbar: paragraph/H2/H3, bold, italic, underline, strikethrough, inline code,
  bulleted and numbered lists, quote, link, table, horizontal rule, image, video, undo/redo.
- Images and videos upload through the existing routes (`POST /api/uploads`,
  `POST /api/uploads/media`), which store in the S3 bucket when configured
  (`apps/server/src/lib/storage.js`) and return `/uploads/<name>`.
- Image node keeps `src`, `alt`, `width`, `height` (natural size read in the browser
  at upload time). Video node keeps `src` and optional `poster` (an uploaded image).
  Images can also be pasted or dropped into the editor.
- Public site reads articles from the server (`/api/articles`): the list page, article
  page, home-page cards, sitemap, and the admin links page target picker.
- Article body renders from the Lexical JSON as React on the server: images become
  `next/image` (responsive `sizes`, lazy, WebP/AVIF via the optimizer), videos become
  `<video controls preload="metadata" playsInline poster>`. Cover images use `next/image`
  on list, home and article pages.
- New and edited articles appear on the site without a rebuild (ISR, revalidate ~60s).
- One-off import of the 8 MDX articles into the `Article` table as Lexical JSON, after
  which the MDX files, the MDX loader config and `@mdx-js/*`/`@next/mdx` are removed.
- Drafts (`published: false`) never appear on the site or in the sitemap.

## Non-goals

- Payload CMS changes. Video transcoding or adaptive streaming (Next.js cannot optimize
  video; the existing `/uploads` serving already streams from the bucket with Range and an
  immutable one-year cache). Collaborative editing, revision history, scheduled publishing.

## Anti-goals

- Admin saves that do not show on the site.
- Losing content on the MDX import (tables, quotes, lists, links must survive).
- Layout shift from article images (hence stored width/height).
- Rendering stored HTML with `dangerouslySetInnerHTML` on the public page.

## Data

`Article` (apps/server/prisma/schema.prisma) gains `contentJson String @default("")`
(the Lexical editor state). `content` keeps a plain-HTML copy generated in the browser
on save (`@lexical/html`), used only for the existing `contains` search. Schema applied
with `pnpm db:push`.

## Approaches considered

1. **Lexical JSON + HTML copy, render JSON as React (chosen).** Lossless editing; images
   map cleanly to `next/image`; HTML only for search.
2. HTML only, render with an HTML-to-React parser swapping `<img>` for `next/image`.
   Simpler schema, but Lexical's HTML round-trip is lossy for custom nodes (video poster,
   image size) and the public page parses HTML on every render.
3. Payload's Lexical inside Payload, website reads Payload. Rejected: the user wants it
   in the site's own `/admin`; the website no longer reads Payload.

## Constraints

- Website is plain JS (no TS), Persian RTL. Use pnpm.
- Server reads `API_ORIGIN`; the website fetches the server at build and runtime. If the
  server is down at build time, article pages must still build (empty list, ISR fills in).
- Image upload cap stays 5 MB, video 150 MB (`proxyClientMaxBodySize` matches).
- `next/image` with local `/uploads/...` paths works through the `/uploads` rewrite; set
  `images.localPatterns` if Next 16 requires it.

## Left to the builder

Toolbar layout and icons (react-icons, as elsewhere in admin); the JSON-to-React renderer
structure; the MDX-to-Lexical import mechanism (e.g. `@lexical/markdown` headless with
table support, run as a server script); test coverage for the server route changes and
the renderer.

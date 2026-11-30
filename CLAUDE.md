# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SuperReader is a multi-platform article reader application that uses Postlight Parser to extract clean article content from web pages. The app supports saving articles, reading preferences, social features (friends, sharing, comments, likes), and tag management.

## Architecture

```
SuperReader/
├── web/          # Next.js 16 frontend (React 19, Tailwind v4) → Deploy on Vercel
├── parser-api/   # Netlify serverless function wrapping Postlight Parser
├── parser/       # Postlight Parser library (local dependency)
└── ios/          # iOS SwiftUI app (separate git submodule)
```

### Data Flow
1. User submits URL in web app
2. Web app calls parser-api Netlify function
3. Parser-api uses Postlight Parser to extract article content
4. Parsed content is saved to Supabase database via web app
5. iOS app shares the same Supabase backend

### Key Integration Points
- **Supabase**: Authentication (magic link), database for articles, user profiles, friendships, shares, comments, likes, and user preferences
- **Parser API**: `POST /.netlify/functions/parse` accepts `{ url }` and returns parsed article data
- **Environment Variables** (web):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXT_PUBLIC_PARSE_FUNCTION_URL`

## Development Commands

### Web Frontend
```bash
cd web
npm install
npm run dev      # Start dev server
npm run build    # Production build
npm run lint     # ESLint
```

### Parser API (requires netlify-cli)
```bash
cd parser-api
npm install
netlify dev      # Local function development
```

### Parser Library
```bash
cd parser
yarn install
yarn build       # Lint + Rollup + tests
yarn test        # Run node + web tests
yarn test:node   # Jest tests only
```

## Web App Structure

- `src/app/` - Next.js App Router pages (articles, auth, friends, login, profile, shared)
- `src/components/` - React components (ArticleList, CommentsSection, TagManagement, etc.)
- `src/contexts/` - React contexts (Auth, Articles, ArticleFilters, Friends, ReadingPreferences, Theme)
- `src/lib/api.ts` - All Supabase API functions for articles, comments, likes, friends, shares
- `src/lib/supabase.ts` - Supabase client and TypeScript types for all entities

## Database Types (Supabase)

Key entities defined in `web/src/lib/supabase.ts`:
- `Article` - articles with reading_status, reading_progress, tags, is_favorite, like_count, comment_count
- `Comment`, `Like`, `Share` - social engagement
- `UserProfile`, `Friendship`, `ArticleShare` - user and social features
- `UserPreferences` - font, theme, line_height, content_width, view_mode settings

## Design system (Editorial Teal, web + iOS)

Web and iOS share one design system. iOS is the source of truth:
`ios/SuperReader/SuperReader/Core/Theme/Theme.swift`. The web mirrors it in
`web/src/app/globals.css` (CSS variables exposed as Tailwind utilities):

- Colors: `bg-app-page`, `bg-app-rail`, `bg-app-card`, `bg-app-surface`, `border-app-line`,
  `text-ink`, `text-app-muted`, `bg-app-hover` (iOS `sink`), `accent` (teal `#33666C`,
  dark `#7FB3B9`) with the `accent-100…900` ramp, `sage` = neutral slate (iOS `accent2`).
  Light/Dark are rebound under `[data-theme]`; Sepia is reader-only
  (`[data-reader-theme="sepia"]`, `hooks/useReaderSepia.ts`, stored locally because the
  `user_preferences.color_theme` CHECK has no 'sepia').
- Type: Inter for every UI string (iOS: SF Pro), `font-heading` = Inter bold. Reader body:
  Lora (serif, default), Figtree (sans), Mono — `web/src/lib/readerFonts.ts` also maps the
  iOS values (`lora`, `literata`, `figtree`, …) stored in `font_family`.
- Radii: card 16 (`rounded-2xl`), sheet/modal 22, thumbnail 14, pill/button 999.
  No gradients, no image "washed" filter; scrim `var(--app-scrim)`, shadows only on
  floating chrome and sheets.
- Never hard-code Tailwind palette colors (purple/gray/…) in new UI: use the tokens.
  Red/green stay only for destructive/success states. Text on `bg-accent` is `text-app-page`.

## Adding new Supabase tables

Supabase stops auto-granting `public.*` to the Data API roles on 2026-10-30. The repo
runs two SQL scripts (idempotent) to standardize the project:

- `web/supabase-grants.sql` — grants for `authenticated` + `service_role` on all
  current and future objects in `public` (via `ALTER DEFAULT PRIVILEGES`).
- `web/supabase-anon-hardening.sql` — REVOKE ALL from `anon` on `public.*`. anon is
  granted by exception only. The one exception today is public article links
  (`web/supabase-migration-public-articles.sql`): anon may only `execute`
  `get_public_article(token)` (SECURITY DEFINER, safe column subset), never read tables.

Template for every new table migration:

```sql
create table public.your_table (...);

alter table public.your_table enable row level security;

create policy "..." on public.your_table for select to authenticated using (auth.uid() = user_id);
-- ... additional policies as needed

grant select, insert, update, delete on public.your_table to authenticated;
grant all on public.your_table to service_role;
-- DO NOT grant to anon unless the table is intentionally read without an
-- auth session (e.g. public share tokens). If you do, also remember that
-- supabase-anon-hardening.sql has stripped anon's default grants on public.

-- For RPC functions:
grant execute on function public.your_function(...) to authenticated, service_role;
```

## DB retention (Free plan: 500 MB)

`rss_articles` holds the full feed HTML per user and is the largest table, so it is
pruned nightly inside Supabase (pg_cron job `superreader-db-retention`, 03:30 UTC),
defined in `web/supabase-migration-db-retention.sql`:

- `cleanup_rss_articles()`: read > 14 days, unread > 30 days, max 100 per (user, feed).
- Trigger `rss_articles_skip_expired`: the sync never re-inserts items with
  `pub_date` older than 30 days (keep it aligned with the unread retention).
- `cleanup_logs()`: `query_performance_log` > 7 days, `activity_feed` > 90 days.
- `articles` (the user's library) is never pruned.

There is no app-side cleanup (the old Vercel cron was removed). DELETE does not shrink
the database: after a big cleanup run `vacuum full analyze <table>;` manually from the
SQL Editor. Check sizes with `web/supabase-db-size-diagnostics.sql`.

## Sites that block automated readers

Some sites answer the parser with an anti-bot challenge (e.g. Cloudflare "Just a
moment...", header `cf-mitigated: challenge`). We never try to get around it
(`parser-api/lib/blocked.js`):

- `parse` detects the challenge and never saves it as content. It falls back to the
  site's RSS feed (`partial: true`, `blocked: true`, summary + link to the original),
  otherwise answers 422 `{ code: 'SITE_BLOCKED' }`.
- `parse` also accepts `{ url, html }`: the HTML of the page the user opened in their own
  browser. The iOS share extension sends it when sharing from Safari
  (`SharePreprocessor.js` → App Group file `SharedPages/`, map `PendingSharedHTML`,
  read in `ContentView.processSharedURLs`).

## Library protection

On 2026-11-30 deleting 3 rows from the legacy `public.users` table (Table Editor) cascaded
into `articles` and wiped the whole library (Free plan: no backups).
`web/supabase-migration-protect-library.sql`:

- drops every FK pointing to the legacy `public.users` (the apps never use it; auth is
  `auth.users`, profiles are `user_profiles`), so it can no longer cascade anything;
- adds trigger `articles_guard_bulk_delete`: any single DELETE removing more than 10
  articles (cascades included) is rejected. Intentional bulk delete: in a transaction,
  `set local superreader.allow_bulk_article_delete = 'on';` first.

Never add a new `ON DELETE CASCADE` into `articles` from a user/profile table.

## Public article links

The owner of an article can publish it via an unguessable link `/p/<token>` readable
without an account (web: `PublicLinkButton` in the reader top bar; iOS: "Public Link" in
the reader's More menu → `PublicLinkSheet`).

- DB: `articles.public_share_token` (NULL = private) + `public_link_expires_at`
  (NULL = never) + RPCs `enable_article_public_link(p_article_id, p_expires_in_days)`
  (owner only; validity 1, 7 or NULL days; keeps the token while the link is active and
  returns `{ token, expires_at }`), `disable_article_public_link` and
  `get_public_article` (anon; expired links return no rows).
  `public_link_validity_days` stores the validity picked (NULL = never, or legacy link).
  Migrations, in order: `web/supabase-migration-public-articles.sql`,
  `web/supabase-migration-public-articles-expiry.sql`,
  `web/supabase-migration-public-articles-validity.sql`.
- "Public links" view listing active/expired links: web `/public-links` (sidebar),
  iOS `PublicLinksView` (You tab → Public links).
- `articles.user_id` is TEXT in this project: compare with `auth.uid()::text`.
- Web page: `web/src/app/p/[token]/page.tsx`, server-rendered, `force-dynamic` so
  revocation is immediate, `noindex`. Content is always passed through
  `sanitizeArticleHtml` (sanitize-html) because it is shown on our origin to anonymous
  and logged-in visitors.
- iOS always builds public links on `SupabaseConfig.publicWebUrl` (production), never
  on the Debug LAN URL.

## Smart Library grouping (iOS home)

The iOS Library tab (`Views/Main/HomeView.swift`) opens with the "Up next" queue
(`UpNextSectionView`), followed by every other Library article grouped into topic
shelves (`CategoryShelfView`, "See all" → `CategoryArticlesView`).

- Categories: `Models/ArticleCategory.swift` (news, politics, business, technology,
  science, health, sports, culture, lifestyle, environment, other). Stored in
  `articles.category` + `articles.category_source` (`user` > `model` > `heuristic`,
  a lower rank never overwrites a higher one). Migration:
  `web/supabase-migration-article-category.sql` (keep its CHECK list aligned with the enum).
- Pipeline (`Services/ArticleCategoryStore.swift`): instant on-device heuristic
  (`HeuristicCategoryClassifier`: publisher domain, URL section, tags, IT/EN keywords in
  `CategoryLexicon`, NLEmbedding semantic similarity) → refinement with Apple Foundation
  Models when available (`ModelCategoryClassifier`, iOS 26+) → saved to Supabase. Results
  are also cached on disk, so the app works (on-device only) before the migration is run.
- Between Up next and the shelves, an "All articles" row opens `CategoryArticlesView`
  with scope `.all`: the whole Library (Up next included) newest save first, grouped
  by save date (Today / Yesterday / This week / This month / month name).
  It is paginated on the server with infinite scroll (`AllArticlesViewModel`, 15 rows per
  request via `SupabaseService.getLibraryArticlesPage`, exact total for the header, the
  reading-status filter applied in the query); category pages still slice the home's
  in-memory Library.
- Manual "Move to…" in the long-press menu stores source `user`.
- Feed items can be added to Up next from their long-press menu
  (`RSSLibrarySaveStore.addToUpNext`): the item is saved to the Library first (or the
  existing copy is reused), since `reading_queue` only references `articles`.

## iOS App

Located in `ios/SuperReader/SuperReader/` with MVVM architecture:
- `Views/` - SwiftUI views
- `Models/` - Data models
- `Services/` - API services (Supabase integration)
- `Components/` - Reusable UI components

The iOS app uses the `azreader://` URL scheme for magic link authentication deep links.

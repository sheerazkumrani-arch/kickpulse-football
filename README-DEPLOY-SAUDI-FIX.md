# Saudi Pro League page fix — deploy guide

This package touches **only** the Saudi Pro League live-scores page and the build script that
fills it in. Nothing else on the site is changed.

## 1. What's in this zip, and where it goes

Unzip this archive **directly over the root of the `kickpulse-football` repo** (the same folder
that contains `vercel.json`, `package.json`, `scripts/`, `assets/`, etc.). The paths inside the
zip already match the repo layout exactly:

```
saudi-pro-league-live-scores/index.html   -> replaces the existing file
scripts/prerender.js                      -> replaces the existing file
assets/kp-news.v1.css                     -> new file
assets/kp-insights.v1.js                  -> new file
assets/kp-rss.v1.js                       -> new file
README-DEPLOY-SAUDI-FIX.md                -> this file (not part of the site; keep at repo root or delete after reading)
VERIFICATION-REPORT.md                    -> this file (not part of the site; keep at repo root or delete after reading)
```

No other file in the repo is touched. In particular: `scripts/kp-editorial.js`,
`scripts/kp-centre.js`, `scripts/check-site.js`, `api/_espn.js`, `site-config.js`, `robots.txt`,
`sitemap.xml`, every other league/team page, and `assets/app.e2b39741.v13.min.js` are all
untouched by this package.

## 2. What changed, briefly

- **`saudi-pro-league-live-scores/index.html`**: the tall hero block (big `<h1>`, intro
  paragraph, breadcrumb, chips) was replaced with a compact single-row header (small heading +
  live/match-count chips + links to the table and to league news). A labelled, empty 80–90px
  "Advertisement" placeholder now sits right after the header and before the date/tabs controls.
  The existing match list, date tabs, fixtures/results boxes and league table are untouched
  internally — only their surrounding sections moved. The old intro paragraph text was kept, moved
  into the SEO text block near the bottom of the page. Two new sections were added near the
  bottom: **Saudi Pro League top scorers** and **Saudi Pro League News** (Pitchside Notes
  articles, data insights, and BBC Sport headlines, each with its own placeholder marker). The
  `<title>` and meta description were tightened to mention the table and transfer news, and one
  new, separate `SportsEvent` JSON-LD block was added (it does not touch the existing
  BreadcrumbList/FAQPage/WebPage JSON-LD blocks).
- **`scripts/prerender.js`**: surgically edited (not rewritten) to load two new helper files the
  same way existing helpers are loaded, fill the five new placeholder markers after the existing
  MATCHES/TABLE step, and — most importantly — register the four new text markers
  (`NEWSARTICLES`, `NEWSINSIGHTS`, `NEWSHEADLINES`, `SCORERS`) with the file's own existing
  `noLoading()` safety net, so none of them can ever ship as "Loading..." even if every new data
  source fails.
- **`assets/kp-news.v1.css`** (new): styles for the compact header, ad placeholder and news
  sections. Every class name is prefixed `kp-head`, `kp-adslot` or `kpnews` and was checked against
  the site's existing stylesheets with no collisions.
- **`assets/kp-insights.v1.js`** (new): pure helper that turns the standings/results data the
  build already fetches into short "team form / table leader" sentences. No network calls.
- **`assets/kp-rss.v1.js`** (new): fetches BBC Sport's public football RSS feed and filters it by
  Saudi Pro League keywords, using only Node's built-in `https` module.

## 3. Deploy to a preview first — do not push straight to `main`/production

1. Create a new branch from `main`, e.g. `saudi-pro-league-fix-v2`, and unzip this package over
   it (overwriting the two files, adding the three new ones).
2. Commit and push that branch, and open a pull request (or just push the branch) — Vercel will
   automatically build a **Preview Deployment** for it. Do **not** merge the branch into `main`
   yet; a preview build never touches the production site.
3. Vercel's PR/branch view (or the Deployments tab in the Vercel dashboard) will show a preview
   URL such as `https://kickpulse-football-git-saudi-pro-league-fix-v2-<team>.vercel.app/`.

## 4. What to check on the preview

- Open `<preview-url>/saudi-pro-league-live-scores/` directly (this is the only page that
  changed).
- Confirm the new compact header + "Advertisement" placeholder sit above the match list, and that
  live scores are visible with very little scrolling.
- Scroll down: the match list, date tabs, league table and fixtures/results boxes should look and
  behave exactly as before.
- Further down, confirm the new **Saudi Pro League top scorers** and **Saudi Pro League News**
  sections render real text (not "Loading...") — they may show the short fallback sentences
  instead of live data the first time if ESPN's leaders endpoint or BBC's feed are briefly
  unavailable at build time; that is expected and by design, not a bug.
- Open the browser's "View Page Source" (not just the rendered DOM) and check that none of the
  three new `<script type="application/ld+json">` blocks is missing a closing brace — browsers
  and Google both tolerate a broken one silently, so this is worth a manual look once.
- Check the Vercel build log for that deployment for lines such as `helper file missing, skipped:
  ...`, `ignored error: ...` — the build intentionally logs every place a new data source failed
  or had nothing to show, so a line like `ignored error: BBC RSS fetch failed: ...` is informative,
  not fatal; the build still finishes and the page still looks correct either way.
- No other page on the site should look any different. Spot check the homepage and one other
  league page to confirm.

## 5. Rolling back

Because this only ever reaches production once you merge the branch:
- **Before merging**: simply close the pull request / stop using the branch. Production is
  never touched.
- **After merging**: `git revert` the merge commit (or the two commits) on `main` and push; this
  restores the previous `saudi-pro-league-live-scores/index.html` and `scripts/prerender.js` and
  removes the three new asset files on the next deploy. Vercel will redeploy production
  automatically from the reverted `main` branch.

## 6. Scope reminder

This package changes the Saudi Pro League live-scores page and the shared build script only. It
does not fix, and does not include any code for, the two pre-existing bugs noted in
`VERIFICATION-REPORT.md` (duplicate `/api/scores` calls and the "0 matches" counter mismatch in
`assets/app.e2b39741.v13.min.js`) — those are described there purely for information, as asked,
and are out of scope for this delivery.

// Runs on Vercel before deploy. Copies the site into dist/ and puts today's matches and the league table
// into each league page's HTML (so Google sees real content). If ESPN fails, pages stay as they are.
// Update 20: this script can never fail the deploy because of data: global ESPN time budget, one request per
// identical URL (memo), helper files loaded safely, always exits with code 0, one summary line at the end.
// Update 21 (Saudi page polish pass): adds a Saudi-page-only "next 48 hours across every covered competition"
// block (KP:NEXT48 / KP:NEXT48LD, built by the new assets/kp-next48.v1.js -- the home page's existing 7-league
// topHtml/CENTRE.top block below is completely untouched), cleanly removes the top-scorers section instead of
// leaving a placeholder sentence when ESPN has no usable leaders data, and gives the Pitchside Notes articles
// block thumbnails + a "view all" link. See assets/CHANGES-KICKPULSE.txt and VERIFICATION-REPORT-V3.md for detail.
// Update 22 (home page rollout): the home page's own "next 48 hours" block described in Update 21 above
// (the 7-league LG array feeding kp-centre.js's CENTRE.top()) is REPLACED below by a home-page-only
// KP:HOMENEXT48 / KP:HOMENEXT48LD block that reuses the exact same all-competitions league list and the
// same generic assets/kp-next48.v1.js html()/ld() functions already shipped for the Saudi Pro League
// page's KP:NEXT48 block, so the home page now gets the identical "Matchday Radar" card design and the
// same all-leagues coverage. The Saudi page's own NEXT48_LG / next48Items / KP:NEXT48 code path further
// down is untouched by this update -- see that block's own comment. kp-centre.js and assets/kp-next48.v1.js
// themselves are not modified by this update; CENTRE.top() simply has no caller left in this file.
const fs = require("fs"), path = require("path");
const T0 = Date.now(), BUDGET = Number(process.env.KP_BUDGET_MS) || 180000; // about 3 minutes for all ESPN calls together
// Helper files are loaded safely: if one is missing from the repo the build still finishes (that part of the HTML is just not pre-filled).
// A copy that was uploaded to the repo root by mistake is used as a second choice.
const MISSING = [];
// Newest version of a helper in assets/ (kp-fixtures.vN.js etc.), so a new version never needs edits here or in the pages.
const newest = (base, min) => { try { const v = fs.readdirSync(path.join(__dirname, "..", "assets")).map((n) => (n.match(new RegExp("^" + base + "\\.v([0-9]+)\\.js$")) || [])[1]).filter(Boolean).map(Number); return Math.max.apply(null, v.concat([min])); } catch (e) { return min; } };
const VFX = newest("kp-fixtures", 3), VMLS = newest("kp-mls", 1), VSTD = newest("kp-standings", 2);
const safe = (...ps) => { for (const p of ps) { try { return require(p); } catch (e) { if (e && e.code !== "MODULE_NOT_FOUND") console.log("helper file has an error, skipped:", p, e.message); } } MISSING.push(ps[0]); console.log("helper file missing, skipped:", ps[0]); return null; };
const ESPN = safe("../api/_espn") || { getJson: () => Promise.resolve({ status: 0, data: null }) };
const CENTRE = safe("./kp-centre") || { centre: () => "", top: () => "" };
const INSIGHTS = safe("../assets/kp-insights.v1.js", "../kp-insights.v1.js") || { insightsHtml: () => "" };
const RSS = safe("../assets/kp-rss.v1.js", "../kp-rss.v1.js") || { headlines: () => Promise.resolve([]) };
const NEXT48 = safe("../assets/kp-next48.v1.js", "../kp-next48.v1.js") || { html: () => "", ld: () => [] };
const FX = safe("../assets/kp-fixtures.v" + VFX + ".js", "../assets/kp-fixtures.v3.js", "../kp-fixtures.v3.js") || { collect: () => Promise.resolve(null), norm: () => null, list: () => "", fmtUtc: () => "" };
if (typeof FX.norm !== "function") FX.norm = () => null; // an older kp-fixtures.v3.js without norm must not break the fallback
const MLS = safe("../assets/kp-mls.v" + VMLS + ".js", "../assets/kp-mls.v1.js", "../kp-mls.v1.js") || { today: () => ({}), ans: () => "", tbl: () => "", resAns: () => "", resHtml: () => "" };
const STD = safe("../assets/kp-standings.v" + VSTD + ".js", "../assets/kp-standings.v2.js", "../kp-standings.v2.js") || { find: () => null, groups: () => [], ans: () => "", tbl: () => "", clubAns: () => "", clubCard: () => "" };
const STAT = {}; // how ESPN answered during this build (printed at the end, visible in the Vercel build log)
const MEMO = new Map(); let calls = 0, memoHits = 0, overBudget = 0;
// Every ESPN request goes through here: identical URLs are fetched once, nothing new starts after the time budget.
const getJson = (u, ms) => {
  if (MEMO.has(u)) { memoHits++; return MEMO.get(u); }
  const left = BUDGET - (Date.now() - T0);
  if (left < 1000) { overBudget++; return Promise.resolve({ status: 0, data: null }); }
  calls++;
  const p = Promise.resolve().then(() => ESPN.getJson(u, Math.min(ms || 6000, left))).catch(() => ({ status: 0, data: null }))
    .then((r) => { r = r || { status: 0, data: null }; STAT[r.status] = (STAT[r.status] || 0) + 1; return r; });
  MEMO.set(u, p);
  return p;
};
const gj = getJson;
const R = path.join(__dirname, ".."), OUT = path.join(R, "dist");
// Site address in ONE place. To move to your own domain set KP_SITE_URL in Vercel (Settings > Environment Variables),
// e.g. https://www.kickpulse.com - every page, JSON-LD, sitemap, robots and llms file is rewritten at build time.
const OLD_SITE = "https://kickpulse-football.vercel.app", SITE = String(process.env.KP_SITE_URL || OLD_SITE).replace(/\/+$/, "");
const BUILD_ISO = new Date().toISOString();
// Text shown in the built HTML instead of "Loading..." when ESPN gave nothing at build time (never claims "no matches").
const PH = { FXRES: "Recent results are shown when this page opens in your browser.", FXUP: "Upcoming matches are shown when this page opens in your browser.", CLANS: "The current table position is shown when this page opens in your browser.", TDANS: "Today's MLS matches are shown when this page opens in your browser.", STANS: "The current MLS standings are shown when this page opens in your browser.", RESANS: "The latest MLS results are shown when this page opens in your browser.", NEWSARTICLES: "Pitchside Notes articles for this league will appear here soon.", NEWSINSIGHTS: "Data insights for this league will appear here soon.", NEWSHEADLINES: "Saudi Pro League headlines will appear here soon.", SCORERS: "Top scorer data will appear here soon.", NEXT48: "Fixtures for the next 48 hours across these competitions will appear here soon." };
const noLoading = (h) => h.replace(/<!--KP:([A-Z0-9]+)-->([\s\S]*?)<!--\/KP:\1-->/g, (all, tag, body) => (PH[tag] && /Loading/i.test(body) ? "<!--KP:" + tag + "-->" + body.replace(/Loading[^<]*/, PH[tag]) + "<!--/KP:" + tag + "-->" : all));
// Google Fonts was linked twice (async + blocking); keep only the async one plus a noscript copy.
const oneFont = (h) => { const re = /\n?\s*<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)">/; return /fonts\.googleapis\.com\/css2[^"]*" media="print"/.test(h) ? h.replace(re, (a, u) => "<noscript><link rel=\"stylesheet\" href=\"" + u + "\"></noscript>") : h; };
const SKIP = new Set([".git", ".github", "github", ".vercel", "node_modules", "dist", "api", "scripts", "_pages", "package.json", "prerender.js"]);
// Files uploaded to the repo root by mistake that also exist in assets/ (same name) are not published.
const ASSETN = (() => { try { return new Set(fs.readdirSync(path.join(R, "assets"))); } catch (e) { return new Set(); } })();
const stray = (n) => /\.(js|css|png|svg|jpg)$/.test(n) && n !== "site-config.js" && ASSETN.has(n) && fs.statSync(path.join(R, n)).isFile();
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stat = (e, n) => { const s = (e.stats || []).find((x) => x.name === n); return s ? (s.displayValue != null ? s.displayValue : s.value) : ""; };
function tableHtml(data) {
  const g = (data && data.children) || [];
  return g.map((c) => {
    const rows = ((c.standings && c.standings.entries) || []).slice().sort((a, b) => (Number(stat(a, "rank")) || 999) - (Number(stat(b, "rank")) || 999)).map((e, i) => "<tr><td class=\"c\">" + esc(stat(e, "rank") || i + 1) + "</td><td class=\"tn\">" + esc(e.team && (e.team.displayName || e.team.name)) + "</td><td>" + esc(stat(e, "gamesPlayed")) + "</td><td>" + esc(stat(e, "wins")) + "</td><td>" + esc(stat(e, "ties")) + "</td><td>" + esc(stat(e, "losses")) + "</td><td class=\"gf\">" + esc(stat(e, "pointDifferential")) + "</td><td class=\"pts\">" + esc(stat(e, "points")) + "</td></tr>").join("");
    return rows ? (g.length > 1 ? "<div class=\"lt-g\">" + esc(c.name) + "</div>" : "") + "<div class=\"lt-wrap\"><table class=\"lt-t\"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th class=\"gf\">GD</th><th>Pts</th></tr></thead><tbody>" + rows + "</tbody></table></div>" : "";
  }).join("");
}
function matchesHtml(data) {
  const ev = ((data && data.events) || []).slice(0, 30).map((e) => {
    const c = (e.competitions && e.competitions[0]) || {}, t = c.competitors || [], h = t.find((x) => x.homeAway === "home") || t[0], a = t.find((x) => x.homeAway === "away") || t[1];
    if (!h || !a || !h.team || !a.team) return "";
    const st = (e.status && e.status.type) || {}, when = st.state === "pre" ? new Date(e.date).toISOString().slice(0, 16).replace("T", " ") + " UTC" : st.shortDetail || "";
    return "<div class=\"m\"><div class=\"st\">" + esc(when) + "</div><div class=\"tm\"><div class=\"t\"><span class=\"nm\">" + esc(h.team.displayName) + "</span></div><div class=\"t\"><span class=\"nm\">" + esc(a.team.displayName) + "</span></div></div><div class=\"sc\"><b>" + (st.state === "pre" ? "vs" : esc(h.score) + " - " + esc(a.score)) + "</b></div></div>";
  }).join("");
  return ev ? "<div class=\"group\"><div class=\"rows\">" + ev + "</div></div>" : "";
}
// Best-effort top-scorers table from ESPN's "leaders" endpoint (shape varies by league and is not guaranteed
// to exist for every competition). Returns "" when there is nothing usable, which now makes the caller
// remove the whole top-scorers column instead of ever shipping "Loading..." or a placeholder sentence.
function scorersHtml(data) {
  const cats = (data && data.leaders) || [];
  const goals = cats.find((c) => /goal/i.test((c && (c.name || c.displayName)) || "")) || cats[0];
  const rows = ((goals && goals.leaders) || []).slice(0, 10);
  if (!rows.length) return "";
  const line = (r, i) => {
    const ath = r.athlete || {}, tm = (r.team && (r.team.displayName || r.team.name)) || (ath.team && ath.team.displayName) || "";
    const val = r.value != null ? r.value : (r.displayValue != null ? r.displayValue : "");
    return "<tr><td class=\"c\">" + esc(i + 1) + "</td><td>" + esc(ath.displayName || ath.shortName || "") + "</td><td>" + esc(tm) + "</td><td class=\"pts\">" + esc(val) + "</td></tr>";
  };
  return "<div class=\"kpnews-scorers\"><table class=\"kpnews-scorers-t\"><thead><tr><th>#</th><th>Player</th><th>Team</th><th>Goals</th></tr></thead><tbody>" + rows.map(line).join("") + "</tbody></table></div>";
}
// Removes the whole top-scorers column (<div id="kpscorers">...</div>) from this page's HTML. Used only
// when scorersHtml() (or the ESPN "leaders" request itself) came back with nothing usable, so the page never
// shows an empty heading or a "will appear here soon" sentence for data that may simply not exist for this
// competition. Matches the exact markup written in saudi-pro-league-live-scores/index.html; a non-greedy
// match stops at the first "</div></div>" pair, which is the (h3 + #kpnewsScorers) column closing twice.
function removeScorersColumn(html) {
  return html.replace(/\s*<div class="kpnews-col" id="kpscorers">[\s\S]*?<\/div>\s*<\/div>/, "\n  </div>");
}
// Small SportsEvent array built from the same ESPN scoreboard data already fetched for matchesHtml(), for the
// page's own JSON-LD block. Returns [] (never throws) when there is nothing to list.
function sportsEventsJson(data) {
  return ((data && data.events) || []).slice(0, 20).map((e) => {
    const c = (e.competitions && e.competitions[0]) || {}, t = c.competitors || [], h = t.find((x) => x.homeAway === "home") || t[0], a = t.find((x) => x.homeAway === "away") || t[1];
    if (!h || !a || !h.team || !a.team) return null;
    const venue = c.venue && c.venue.fullName ? c.venue.fullName : "";
    const obj = { "@type": "SportsEvent", name: h.team.displayName + " vs " + a.team.displayName, startDate: new Date(e.date).toISOString(), homeTeam: { "@type": "SportsTeam", name: h.team.displayName }, awayTeam: { "@type": "SportsTeam", name: a.team.displayName } };
    if (venue) obj.location = { "@type": "Place", name: venue };
    return obj;
  }).filter(Boolean);
}
const swap = (html, tag, body) => body ? html.replace(new RegExp("<!--KP:" + tag + "-->[\\s\\S]*?<!--/KP:" + tag + "-->"), () => body) : html;
const done = (why) => { console.log("KICKPULSE BUILD SUMMARY: " + why + " | pages with live data: " + ok + " | ESPN requests: " + calls + " (reused " + memoHits + ", skipped after time budget " + overBudget + ") | ESPN answers (status: count): " + JSON.stringify(STAT) + " | missing helper files: " + (MISSING.join(", ") || "none") + " | " + Math.round((Date.now() - T0) / 1000) + " s"); };
let ok = 0;
process.on("unhandledRejection", (e) => console.log("ignored error:", e && e.message));
const watchdog = setTimeout(() => { done("time budget reached, finished with what was ready"); process.exit(0); }, BUDGET + 60000);
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const n of fs.readdirSync(R)) { if (SKIP.has(n) || stray(n) || /\.zip$|^README-DEPLOY\.txt$|^CHANGES-KICKPULSE\.txt$|^DOMAIN-MOVE\.txt$/.test(n)) continue; fs.cpSync(path.join(R, n), path.join(OUT, n), { recursive: true }); }
  // Always serve the newest script: the highest-numbered assets/app.e2b39741.vN.min.js is used by every page in the deployed copy (now v7).
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.html$/.test(e.name) ? [path.join(d, e.name)] : []));
  const vs = fs.readdirSync(path.join(OUT, "assets")).map((n) => (n.match(/^app\.e2b39741\.v([0-9]+)\.min\.js$/) || [])[1]).filter(Boolean).map(Number), top = vs.length ? Math.max.apply(null, vs) : 0;
  const lv = fs.readdirSync(path.join(OUT, "assets")).map((n) => (n.match(/^league-table\.b5e8a2e2\.v([0-9]+)\.js$/) || [])[1]).filter(Boolean).map(Number), ltop = lv.length ? Math.max.apply(null, lv) : 0;
  const pv = fs.readdirSync(path.join(OUT, "assets")).map((n) => (n.match(/^pn\.v([0-9]+)\.js$/) || [])[1]).filter(Boolean).map(Number), ptop = pv.length ? Math.max.apply(null, pv) : 0;
  for (const f of walk(OUT)) { const h = fs.readFileSync(f, "utf8"); let n = h; if (top) n = n.replace(/app\.e2b39741\.v[0-9]+\.min\.js/g, "app.e2b39741.v" + top + ".min.js"); if (ltop) n = n.replace(/league-table\.b5e8a2e2\.v[0-9]+\.js/g, "league-table.b5e8a2e2.v" + ltop + ".js"); if (ptop) n = n.replace(/assets\/pn\.v[0-9]+\.js/g, "assets/pn.v" + ptop + ".js"); n = n.replace(/assets\/kp-fixtures\.v[0-9]+\.js/g, "assets/kp-fixtures.v" + VFX + ".js").replace(/assets\/kp-mls\.v[0-9]+\.js/g, "assets/kp-mls.v" + VMLS + ".js").replace(/assets\/kp-standings\.v[0-9]+\.js/g, "assets/kp-standings.v" + VSTD + ".js"); n = oneFont(noLoading(n)); if (Date.now() > Date.parse("2027-02-20T06:00:00Z")) n = n.replace(/<!--KP-OFFSEASON-START-->[\s\S]*?<!--KP-OFFSEASON-END-->/g, ""); if (SITE !== OLD_SITE) n = n.split(OLD_SITE).join(SITE); if (n !== h) fs.writeFileSync(f, n); }
  if (SITE !== OLD_SITE) for (const t of ["sitemap.xml", "sitemap-images.xml", "robots.txt", "llms.txt", "llms-full.txt"]) { try { const p = path.join(OUT, t), s = fs.readFileSync(p, "utf8"); fs.writeFileSync(p, s.split(OLD_SITE).join(SITE)); } catch (e) {} }
  const pages = [path.join(OUT, "index.html")].concat(fs.readdirSync(OUT).map((d) => path.join(OUT, d, "index.html")));
  let blogHtml = "", blogArr = [];
  try { // latest Pitchside Notes articles, written into the HTML so Google sees them
    const bl = await getJson("https://kickpulse-final.vercel.app/articles.json", 6000), arr = (bl.data && bl.data.articles) || [];
    blogArr = arr; blogHtml = arr.slice(0, 3).map((x) => "<li><a href=\"" + esc(x.url) + "\">" + esc(x.title) + "</a><span>" + esc(x.description) + "</span><small>" + esc(String(x.date).slice(5)) + "</small></li>").join("");
  } catch (e) { blogHtml = ""; }
  let homeNext48Html = "", homeNext48LdJson = "[]";
  try {
    // HOME PAGE ONLY (KP:HOMENEXT48 / KP:HOMENEXT48LD markers, index.html): this replaces the old
    // 7-league LG array + kp-centre.js CENTRE.top() block with the home page's own copy of the
    // all-competitions league list, rendered with the exact same "Matchday Radar" card design via
    // assets/kp-next48.v1.js's existing, unmodified, generic html()/ld() functions -- the same
    // functions the Saudi Pro League page's KP:NEXT48 block below already uses. HOME_LG is a
    // separate, home-page-specific copy of the same league list as the Saudi page's own NEXT48_LG
    // below (same codes, same order) -- intentionally duplicated, not shared, so the Saudi page's
    // NEXT48_LG / next48Items code path is not touched by this block in any way. Leagues that share
    // a code with the Saudi list (eng.1, usa.1, ksa.1, ...) reuse the exact same memoised ESPN
    // requests via getJson's MEMO cache, so this adds no duplicate ESPN calls and stays inside BUDGET.
    const ydHome = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
    const HOME_LG = [["usa.1", "MLS"], ["ksa.1", "Saudi Pro League"], ["eng.1", "Premier League"], ["esp.1", "La Liga"], ["uefa.champions", "Champions League"], ["ita.1", "Serie A"], ["ger.1", "Bundesliga"], ["fra.1", "Ligue 1"], ["uefa.europa", "Europa League"], ["uefa.europa.conf", "Conference League"], ["uefa.nations", "Nations League"], ["esp.copa_del_rey", "Copa del Rey"], ["eng.fa", "FA Cup"], ["fifa.world", "World Cup 2026"]];
    const gotHome = await Promise.all(HOME_LG.flatMap((g) => [0, 1, 2].map((d) => getJson("https://site.api.espn.com/apis/site/v2/sports/soccer/" + g[0] + "/scoreboard?dates=" + ydHome(Date.now() + d * 864e5), 6000).then((x) => ((x.data && x.data.events) || []).map(FX.norm).filter((m) => m && !m.bad && m.state !== "post").map((m) => ({ l: g[1], m }))).catch(() => []))));
    const homeNext48Items = [].concat.apply([], gotHome);
    homeNext48Html = NEXT48.html(homeNext48Items, Date.now());
    homeNext48LdJson = JSON.stringify(NEXT48.ld(homeNext48Items, Date.now()));
  } catch (e) { homeNext48Html = ""; homeNext48LdJson = "[]"; }
  let next48Items = [];
  try {
    // Saudi Pro League page only (KP:NEXT48 marker): matches in the next 48 hours across every competition
    // the site has a page for. A separate, Saudi-page-specific league list from the home page's LG above --
    // that array and CENTRE.top() are not touched. Leagues that share a code with the home page's 7 (e.g.
    // eng.1, usa.1) reuse the exact same memoised ESPN requests above via getJson's MEMO cache, so this adds
    // no duplicate ESPN calls for those and stays well inside BUDGET.
    const yd2 = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
    const NEXT48_LG = [["usa.1", "MLS"], ["ksa.1", "Saudi Pro League"], ["eng.1", "Premier League"], ["esp.1", "La Liga"], ["uefa.champions", "Champions League"], ["ita.1", "Serie A"], ["ger.1", "Bundesliga"], ["fra.1", "Ligue 1"], ["uefa.europa", "Europa League"], ["uefa.europa.conf", "Conference League"], ["uefa.nations", "Nations League"], ["esp.copa_del_rey", "Copa del Rey"], ["eng.fa", "FA Cup"], ["fifa.world", "World Cup 2026"]];
    const got2 = await Promise.all(NEXT48_LG.flatMap((g) => [0, 1, 2].map((d) => getJson("https://site.api.espn.com/apis/site/v2/sports/soccer/" + g[0] + "/scoreboard?dates=" + yd2(Date.now() + d * 864e5), 6000).then((x) => ((x.data && x.data.events) || []).map(FX.norm).filter((m) => m && !m.bad && m.state !== "post").map((m) => ({ l: g[1], m }))).catch(() => []))));
    next48Items = [].concat.apply([], got2);
  } catch (e) { next48Items = []; }
  await Promise.all(pages.filter((f) => fs.existsSync(f)).map(async (f) => {
    try {
      let html = fs.readFileSync(f, "utf8");
      if (blogHtml && html.includes("<!--KP:BLOG-->")) { html = swap(html, "BLOG", blogHtml); fs.writeFileSync(f, html); ok++; }
      if (f === path.join(OUT, "index.html")) {
        if (homeNext48Html && html.includes("<!--KP:HOMENEXT48-->")) { html = swap(html, "HOMENEXT48", homeNext48Html); fs.writeFileSync(f, html); ok++; }
        else if (!homeNext48Html) console.log("ignored error: HOMENEXT48 had no matches in the next 48 hours across the covered competitions at build time, kept the fallback sentence");
        if (html.includes("<!--KP:HOMENEXT48LD-->")) { html = swap(html, "HOMENEXT48LD", homeNext48LdJson); fs.writeFileSync(f, html); ok++; }
      }
      const m = html.match(/<body[^>]*data-league="([a-z0-9._-]+)"/);
      if (!m) return;
      const b = "https://site.api.espn.com/apis/";
      const fxm = html.match(/<section class="kpfx" id="kpfx" data-slug="([^"]+)" data-name="([^"]*)" data-team="([^"]*)"/);
      const fxP = fxm ? FX.collect(fxm[1], fxm[3], (u) => gj(u, 6000), { strict: true }).catch(() => null) : Promise.resolve(null);
      const tdm = html.match(/<section class="kptd" id="kptd" data-slug="([^"]+)"/), rsm = html.match(/<section class="kpres" id="kpres" data-slug="([^"]+)"/);
      const tdP = tdm ? FX.collect(tdm[1], "", (u) => gj(u, 6000), { strict: true, nR: 1, nU: 12, maxBack: 3 }).catch(() => null) : Promise.resolve(null);
      const rsP = rsm ? FX.collect(rsm[1], "", (u) => gj(u, 6000), { strict: true, nR: 40, nU: 1, maxBack: 30, maxFwd: 3 }).catch(() => null) : Promise.resolve(null);
      const stm = /<section class="kpst" id="kpst"/.test(html), clm = html.match(/<section class="kpcl" id="kpcl" data-slug="[^"]+" data-team="([^"]*)" data-name="([^"]*)"/);
      // Bug fix: this used to always ask ESPN for MLS (usa.1) standings even on a non-MLS club card
      // (e.g. Real Madrid, Barcelona). m[1] is this page's own league (already used for the big table
      // below), so the club card now gets build-time data for its own competition.
      const stP = (stm || clm) ? getJson("https://site.api.espn.com/apis/v2/sports/soccer/" + m[1] + "/standings", 6000).then((r) => r.data).catch(() => null) : Promise.resolve(null);
      const [sb, st] = await Promise.all([getJson(b + "site/v2/sports/soccer/" + m[1] + "/scoreboard", 6000), getJson(b + "v2/sports/soccer/" + m[1] + "/standings", 6000)]);
      let n = swap(swap(html, "MATCHES", matchesHtml(sb.data)), "TABLE", tableHtml(st.data));
      // If the dated ESPN requests fail at build time, fall back to what the plain scoreboard already returned.
      const L = ((sb.data && sb.data.events) || []).map(FX.norm).filter((x) => x && !x.bad);

      // Saudi Pro League-style additions (filtered Pitchside Notes articles, data insights, BBC Sport
      // headlines, best-effort top scorers, SportsEvent JSON-LD, and now the Saudi-page-only NEXT48 block).
      // Each piece has its own try/catch and logs one clear console.log line on failure -- no silent catches
      // -- matching this file's existing logging style. swap() only touches a page that actually has the
      // matching KP:TAG marker, so pages without these markers (every page except the Saudi Pro League page
      // today) are never touched by any of this.
      try {
        if (n.includes("<!--KP:NEWSARTICLES-->")) {
          const kw = /saudi|al[ -]?hilal|al[ -]?nassr|al[ -]?ittihad|al[ -]?ahli|ronaldo/i;
          const mine = blogArr.filter((x) => kw.test(String(x.title) + " " + String(x.description)));
          // Up to 5 compact rows (was 3 full-width list items), with a thumbnail when articles.json gives
          // one (the "image" field -- the same field scripts/kp-editorial.js already reads for the home
          // page's own "Latest news" kpn-item cards), plus a link to the rest of the Saudi Pro League
          // coverage on the blog.
          const pickArt = (mine.length ? mine : blogArr).slice(0, 5);
          // PHASE 2 (design port): added an honest "no image" placeholder box (class kpnews-ph, styled in
          // assets/kp-news.v1.css) for the real, occurring case where an article has no "image" field --
          // matching the same placeholder treatment the approved mockup used for this case, rather than
          // leaving a blank gap or fabricating a thumbnail. The image/title/description data itself is
          // untouched: still the same x.image / x.title / x.description already read from articles.json.
          const artRow = (x) => "<li class=\"kpnews-item\"><a href=\"" + esc(x.url) + "\">" + (x.image ? "<img src=\"" + esc(x.image) + "\" alt=\"" + esc(x.title) + "\" width=\"84\" height=\"54\" loading=\"lazy\">" : "<span class=\"kpnews-ph\" aria-hidden=\"true\">IMG</span>") + "<span><b>" + esc(x.title) + "</b><small>" + esc(x.description) + "</small></span></a></li>";
          const artHtml = pickArt.length ? "<ul class=\"kpnews-list kpnews-compact\">" + pickArt.map(artRow).join("") + "</ul><a class=\"kpnews-viewall\" href=\"https://kickpulse-final.vercel.app/competition/saudi-pro-league/\">View all Saudi Pro League articles &rarr;</a>" : "";
          if (artHtml) n = swap(n, "NEWSARTICLES", artHtml);
          else console.log("ignored error: NEWSARTICLES had no Pitchside Notes articles to show (blog feed empty or unreachable), kept the fallback sentence");
        }
      } catch (e) { console.log("ignored error: NEWSARTICLES build failed:", e && e.message); }
      try {
        if (n.includes("<!--KP:NEWSINSIGHTS-->")) {
          const ih = INSIGHTS.insightsHtml(st.data, L, (fxm && fxm[2]) || "the league");
          if (ih) n = swap(n, "NEWSINSIGHTS", ih);
          else console.log("ignored error: NEWSINSIGHTS had nothing to say (standings/results not available, or fewer than 3 played matches for every team, at build time), kept the fallback sentence");
        }
      } catch (e) { console.log("ignored error: NEWSINSIGHTS build failed:", e && e.message); }
      try {
        if (n.includes("<!--KP:NEWSHEADLINES-->")) {
          const left = BUDGET - (Date.now() - T0);
          if (left > 4000) {
            const hl = await RSS.headlines(["saudi pro league", "al hilal", "al nassr", "al ittihad", "al ahli", "ronaldo", "saudi arabia football"], Math.min(6000, left), 3);
            const hh = hl && hl.length ? "<ul class=\"kpnews-list kpnews-bbc\">" + hl.map((x) => "<li><a href=\"" + esc(x.link) + "\">" + esc(x.title) + "</a><span>" + esc(x.snippet) + "</span><small>BBC Sport</small></li>").join("") + "</ul>" : "";
            if (hh) n = swap(n, "NEWSHEADLINES", hh);
            else console.log("ignored error: NEWSHEADLINES found no BBC Sport items matching this league's keywords, kept the fallback sentence");
          } else { console.log("ignored error: NEWSHEADLINES skipped, over time budget"); }
        }
      } catch (e) { console.log("ignored error: BBC RSS fetch failed:", e && e.message); }
      try {
        if (n.includes("<!--KP:SCORERS-->")) {
          const ld = await getJson(b + "site/v2/sports/soccer/" + m[1] + "/leaders", 6000);
          const sh = scorersHtml(ld.data);
          if (sh) n = swap(n, "SCORERS", sh);
          else { console.log("ignored error: SCORERS had no ESPN leaders data for this league at build time, removing the top-scorers section (no placeholder sentence)"); n = removeScorersColumn(n); }
        }
      } catch (e) { console.log("ignored error: SCORERS (leaders) fetch failed, removing the top-scorers section:", e && e.message); n = removeScorersColumn(n); }
      try {
        if (n.includes("<!--KP:SPORTSEVENTS-->")) {
          n = swap(n, "SPORTSEVENTS", JSON.stringify(sportsEventsJson(sb.data)));
        }
      } catch (e) { console.log("ignored error: SPORTSEVENTS JSON-LD build failed:", e && e.message); }
      try {
        if (n.includes("<!--KP:NEXT48-->")) {
          const n48 = NEXT48.html(next48Items, Date.now());
          if (n48) n = swap(n, "NEXT48", n48);
          else console.log("ignored error: NEXT48 had no matches in the next 48 hours across the covered competitions at build time, kept the fallback sentence");
        }
        if (n.includes("<!--KP:NEXT48LD-->")) {
          n = swap(n, "NEXT48LD", JSON.stringify(NEXT48.ld(next48Items, Date.now())));
        }
      } catch (e) { console.log("ignored error: NEXT48 build failed:", e && e.message); }

      const lite = (team) => { const t = (team || "").toLowerCase(), A = L.filter((x) => !t || (x.h.n + " " + x.a.n).toLowerCase().indexOf(t) > -1); return { res: A.filter((x) => x.state === "post").sort((x, y) => y.ms - x.ms), up: A.filter((x) => x.state === "pre").sort((x, y) => x.ms - y.ms), live: A.filter((x) => x.state === "in"), all: A.slice().sort((x, y) => x.ms - y.ms) }; };
      const fx = (await fxP) || (fxm ? lite(fxm[3]) : null);
      if (fx && fxm) n = swap(swap(n, "FXRES", fx.res.length ? FX.list(fx.res, "res", fxm[2], FX.fmtUtc) : ""), "FXUP", fx.up.length ? FX.list(fx.up, "up", fxm[2], FX.fmtUtc) : "");
      if (fx && fxm && fxm[3]) { try { const cb = CENTRE.centre(fxm[2], fxm[3], fx, Date.now(), blogArr); if (cb) n = n.replace('<section class="kpfx" id="kpfx"', () => cb + '<section class="kpfx" id="kpfx"'); } catch (e) { /* page stays as it is */ } }
      const td = (await tdP) || (tdm ? lite("") : null), rs = (await rsP) || (rsm ? lite("") : null);
      if (td && tdm && td.all.length) { const v = MLS.today(td, Date.now()); n = swap(swap(n, "TDANS", esc(MLS.ans(v))), "TDTBL", MLS.tbl(v, "")); n = n.replace('id="kptdAns" data-ph="1"', 'id="kptdAns"'); }
      if (rs && rsm && rs.res.length) { n = swap(swap(n, "RESANS", esc(MLS.resAns(rs))), "RESLIST", MLS.resHtml(rs)); n = n.replace('id="kpresAns" data-ph="1"', 'id="kpresAns"'); }
      const sd = await stP;
      if (sd && clm && STD.find(sd, clm[1])) { n = swap(swap(n, "CLANS", esc(STD.clubAns(sd, clm[1], clm[2], m[1]))), "CLCARD", STD.clubCard(sd, clm[1])); n = n.replace('id="kpclAns" data-ph="1"', 'id="kpclAns"'); }
      if (sd && stm && STD.groups(sd).length) { n = swap(swap(n, "STANS", esc(STD.ans(sd))), "STTBL", STD.tbl(sd)); n = n.replace('id="kpstAns" data-ph="1"', 'id="kpstAns"'); }
      if (n !== html && !/"dateModified"/.test(n)) n = n.replace(/\{"@type":"WebPage",/, '{"@type":"WebPage","dateModified":"' + BUILD_ISO + '",');
      if (n !== html) { fs.writeFileSync(f, n); ok++; }
    } catch (e) { /* keep the page as it is */ }
  }));
  try { // pages whose HTML changes every build get today's date in the sitemap
    const smp = path.join(OUT, "sitemap.xml"), today = new Date().toISOString().slice(0, 10);
    if (fs.existsSync(smp)) {
      let sm = fs.readFileSync(smp, "utf8");
      ["", "mls-live-scores/", "mls-matches-today/", "mls-results/", "mls-standings/", "mls-schedule/", "mls-playoffs/", "inter-miami-live-score/", "lafc-live-score/", "la-galaxy-live-score/", "seattle-sounders-live-score/", "columbus-crew-live-score/", "new-york-city-fc-live-score/", "atlanta-united-live-score/"].forEach((u) => {
        const loc = SITE + "/" + u;
        sm = sm.replace(new RegExp("(<loc>" + loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "</loc>\\s*<lastmod>)[^<]*(</lastmod>)"), "$1" + today + "$2");
      });
      fs.writeFileSync(smp, sm);
    }
  } catch (e) { /* sitemap stays as it is */ }
  console.log("ESPN answers during this build (status: count):", JSON.stringify(STAT));
  console.log("prerender done, pages with live data:", ok);
  done("OK");
})().catch((e) => { console.log("prerender stopped early (site still deployed):", e && e.message); done("partial"); })
  .finally(() => { clearTimeout(watchdog); try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {} process.exitCode = 0; });

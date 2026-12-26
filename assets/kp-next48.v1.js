/* KickPulse: pure builder for the Saudi Pro League page's own "next 48 hours" fixture block (marker
   KP:NEXT48) and its matching ItemList JSON-LD (marker KP:NEXT48LD). No network calls here -- the actual
   ESPN fetching for every covered competition happens in scripts/prerender.js (same pattern as the home
   page's existing topHtml/CENTRE.top block), which then calls html()/ld() with the combined, already
   build-time-normalised match list. This file is Saudi-page-only today: prerender.js only calls it when a
   page's HTML contains the KP:NEXT48 marker, which right now is only saudi-pro-league-live-scores/index.html.
   It does not touch, require, or change scripts/kp-centre.js, so the home page's existing 7-league
   "Football matches in the next 48 hours" box (CENTRE.top) and every club page (CENTRE.centre) are
   completely unaffected by this file.

   Time format: reuses the exact UK | ET | PT convention already used by kp-centre.js's own top() function
   (same Intl.DateTimeFormat options, same "weekday day month" prefix stripped off the time string) rather
   than inventing a new one, as asked. The day() label matches kp-centre.js's day() too (Europe/London,
   full weekday + day + month).

   PHASE 2 (design port): the markup below was rewritten to the approved "Matchday Radar" visual design
   (see workspace/artifacts/kickpulse_saudi_mockup/design-preview.html, component 1). Only the HTML output
   changed -- inWindow()/groupByLeague() (the actual data/grouping logic) are byte-for-byte unchanged from
   the pre-phase-2 version, per the instruction to wire the new design to the existing real data rather than
   re-implement any fetching/grouping. Two sub-features shown in the mockup were deliberately NOT ported
   because the real data this file receives cannot honestly support them, rather than fabricating the
   missing parts:
     - The mockup's "Featured match" hero box (with a hand-written "why it matters" sentence per match) is
       omitted entirely. There is no significance/ranking data available here (no standings position, no
       "table impact" computation) to honestly pick a featured match or justify any commentary sentence.
     - The mockup's per-row "why it matters" line is omitted for the same reason.
     - The mockup's league-pill row ("mdr-tabs") is kept, but purely as a decorative, non-interactive
       summary of which leagues have a fixture in this window (cursor:default in the CSS, exactly as the
       mockup itself specified) -- not as a working filter, since wiring real client-side filtering is a
       JS-interactivity feature, not a markup/CSS port, and was not asked for.
   Team crests: the mockup used sample inline-coloured initials (clearly labelled as placeholder/sample
   data in its own comments). The real match objects already carry a real ESPN team logo URL (m.h.l /
   m.a.l, see assets/kp-fixtures.v4.js's norm()), so the real implementation shows the real crest image
   when present and falls back to a plain neutral initials badge (no invented colour) only when a team has
   no logo URL -- more honest than the mockup's own placeholder, not less. */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const at = (ms, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(ms).replace(",", "");
const day = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).format(ms);
const z = (ms, tz, lb) => esc(at(ms, tz).replace(/^\w+ \d+ \w+ /, "")) + " " + lb;
// Short "Sat 27 Dec" date label for the Matchday Radar row's left-hand column (Europe/London, same zone
// convention already used by day()/z() in this file). Purely a date FORMAT helper, not new data.
const shortDate = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }).format(ms);
// Up to 2 initials from a team name, used only as the neutral fallback badge when a team has no real
// ESPN logo URL -- never an invented brand colour, just the site's own --soft/--mut neutral tones (set in
// assets/kp-radar.v1.css), matching the "honest placeholder" treatment used elsewhere in this phase.
const initials = (n) => esc(String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase());
const crest = (side) => (side && side.l) ? ('<img class="crest-sm" src="' + esc(side.l) + '" alt="" width="20" height="20" loading="lazy">') : ('<span class="crest-sm ph">' + initials(side && side.n) + "</span>");

// Window: same -1h/+48h convention as kp-centre.js's top().
function inWindow(items, now) {
  const start = (now || Date.now()) - 36e5, end = (now || Date.now()) + 48 * 36e5;
  return (items || []).filter((x) => x && x.m && x.m.ms >= start && x.m.ms <= end);
}

// De-duplicate (two ESPN date windows can return the same fixture) and group by league, preserving the
// order leagues were first seen in (i.e. the fixed competition order scripts/prerender.js fetches in),
// so the output reads MLS, Saudi Pro League, Premier League... rather than alphabetically.
function groupByLeague(items, now) {
  const L = inWindow(items, now).slice().sort((a, b) => a.m.ms - b.m.ms);
  const seen = {}, order = [], groups = {};
  for (const x of L) {
    const k = x.m.h.n + "|" + x.m.a.n + "|" + x.m.ms;
    if (seen[k]) continue;
    seen[k] = 1;
    if (!groups[x.l]) { groups[x.l] = []; order.push(x.l); }
    groups[x.l].push(x.m);
  }
  return { order, groups };
}

// Builds the crawlable, static HTML in the approved "Matchday Radar" markup: a decorative league-pill
// summary row, then one <details>/<summary> per league that actually has a match in the window (a league
// with nothing in-window is simply not listed -- no padding, no "no matches" row for it), each with
// compact rows (date / teams with real crest or neutral initials / UK+ET+PT time). Everything is in the
// plain HTML; no JS is required to see any of it.
function next48Html(items, now) {
  const { order, groups } = groupByLeague(items, now);
  if (!order.length) return "";
  const tabs = "<div class=\"mdr-tabs\">" + order.map((name) => "<span class=\"mdr-tab\">" + esc(name) + "</span>").join("") + "</div>";
  const rows = (matches) => matches.map((m) => (
    "<li class=\"mdr-row\"><div class=\"mdr-row-date\">" + esc(shortDate(m.ms)) + "</div>"
    + "<div class=\"mdr-row-teams\">" + crest(m.h) + esc(m.h.n) + " <span class=\"vs\">vs</span> " + crest(m.a) + esc(m.a.n) + "</div>"
    + "<div class=\"mdr-row-time\">" + z(m.ms, "Europe/London", "UK") + "<small>" + z(m.ms, "America/New_York", "ET") + " &middot; " + z(m.ms, "America/Los_Angeles", "PT") + "</small></div></li>"
  )).join("");
  const block = (name, matches, i) => (
    "<details class=\"mdr-lg\"" + (i === 0 ? " open" : "") + "><summary>" + esc(name) + " <i>(" + matches.length + ")</i></summary>"
    + "<ul class=\"mdr-list\">" + rows(matches) + "</ul></details>"
  );
  const body = order.map((name, i) => block(name, groups[name], i)).join("");
  const covered = order.join(", ");
  return tabs + "<div class=\"mdr-groups\">" + body + "</div><p class=\"mdr-note\">Leagues with a fixture in this window right now: " + esc(covered) + ". Refreshed whenever the site is rebuilt.</p>";
}

// Separate ItemList JSON-LD (its own <script> tag, not merged into the page's existing JSON-LD blocks),
// one ListItem per fixture actually in the window. Never throws; returns [] when there is nothing to list.
// Unchanged by phase 2 (JSON-LD is data, not visual design).
function next48Ld(items, now) {
  const { order, groups } = groupByLeague(items, now);
  const out = [];
  for (const name of order) {
    for (const m of groups[name]) {
      const ev = { "@type": "SportsEvent", name: m.h.n + " vs " + m.a.n, startDate: new Date(m.ms).toISOString(), sport: "Soccer", homeTeam: { "@type": "SportsTeam", name: m.h.n }, awayTeam: { "@type": "SportsTeam", name: m.a.n }, superEvent: { "@type": "SportsOrganization", name: name } };
      out.push(ev);
    }
  }
  return out.slice(0, 40).map((item, i) => ({ "@type": "ListItem", position: i + 1, item }));
}

module.exports = { html: next48Html, ld: next48Ld, groupByLeague };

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
   full weekday + day + month). */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const at = (ms, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(ms).replace(",", "");
const day = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).format(ms);
const z = (ms, tz, lb) => esc(at(ms, tz).replace(/^\w+ \d+ \w+ /, "")) + " " + lb;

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

// Builds the crawlable, static HTML: one <details>/<summary> per league that actually has a match in the
// window (a league with nothing in-window is simply not listed -- no padding, no "no matches" row for it),
// each with compact time + teams rows. Everything is in the plain HTML; no JS is required to see any of it.
function next48Html(items, now) {
  const { order, groups } = groupByLeague(items, now);
  if (!order.length) return "";
  const rows = (matches) => matches.map((m) => (
    "<li class=\"kpn48-r\"><span class=\"kpn48-t\">" + z(m.ms, "Europe/London", "UK") + " | " + z(m.ms, "America/New_York", "ET") + " | " + z(m.ms, "America/Los_Angeles", "PT") + "</span>"
    + "<span class=\"kpn48-d\">" + esc(day(m.ms)) + "</span>"
    + "<span class=\"kpn48-m\">" + esc(m.h.n) + " vs " + esc(m.a.n) + "</span></li>"
  )).join("");
  const block = (name, matches, i) => (
    "<details class=\"kpn48-lg\"" + (i === 0 ? " open" : "") + "><summary>" + esc(name) + " <i>(" + matches.length + ")</i></summary>"
    + "<ul class=\"kpn48-list\">" + rows(matches) + "</ul></details>"
  );
  const body = order.map((name, i) => block(name, groups[name], i)).join("");
  const covered = order.join(", ");
  return "<div class=\"kpn48-groups\">" + body + "</div><p class=\"kpn48-note\">Leagues with a fixture in this window right now: " + esc(covered) + ". Refreshed whenever the site is rebuilt.</p>";
}

// Separate ItemList JSON-LD (its own <script> tag, not merged into the page's existing JSON-LD blocks),
// one ListItem per fixture actually in the window. Never throws; returns [] when there is nothing to list.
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

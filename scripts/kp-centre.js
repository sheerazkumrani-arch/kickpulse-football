// Builds the "match centre" box for a club page at build time: is the club playing in the next 24 hours,
// kick-off times for the next match in six time zones, recent form, and the club's latest blog articles.
// Pure function: no network, never throws to the caller (the build wraps it in try/catch as well).
const ZONES = [["New York and Toronto (ET)", "America/New_York"], ["Chicago (CT)", "America/Chicago"], ["Los Angeles and Vancouver (PT)", "America/Los_Angeles"], ["London (UK)", "Europe/London"], ["Paris and Madrid (CET)", "Europe/Paris"], ["Pakistan (PKT)", "Asia/Karachi"]];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const at = (ms, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(ms).replace(",", "");
const day = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).format(ms);
function centre(name, team, fx, now, articles) {
  const t = String(team || "").toLowerCase();
  if (!t || !fx) return "";
  const up = (fx.up || []).filter((m) => m.ms > now - 36e5), live = fx.live || [], res = (fx.res || []).slice(0, 5);
  if (!up.length && !live.length) return "";
  const side = (m) => ((m.h.n || "").toLowerCase().indexOf(t) > -1 ? { me: m.h, op: m.a, home: true } : { me: m.a, op: m.h, home: false });
  const vs = (m) => m.h.n + " vs " + m.a.n;
  let ans, next = up[0];
  if (live.length) { const m = live[0]; ans = "Yes. " + name + " are playing right now: " + m.h.n + " " + m.h.s + " - " + m.a.s + " " + m.a.n + "."; }
  else if (next && next.ms - now <= 24 * 36e5) ans = "Yes. " + name + " play in the next 24 hours: " + vs(next) + ", on " + day(next.ms) + ".";
  else ans = "No match in the next 24 hours. The next " + name + " match is " + vs(next) + " on " + day(next.ms) + ".";
  let h = '<section class="wrap seo kpcentre" aria-label="' + esc(name) + ' match centre"><h2>' + esc(name) + " match centre</h2><p><strong>Is " + esc(name) + " playing today?</strong> " + esc(ans) + "</p>";
  if (next) h += "<h3>Next match: " + esc(vs(next)) + "</h3><p>Kick-off time around the world:</p><ul>" + ZONES.map((z) => "<li><strong>" + esc(z[0]) + ":</strong> " + esc(at(next.ms, z[1])) + "</li>").join("") + "</ul>";
  const done = res.filter((m) => /^\d+$/.test(m.h.s) && /^\d+$/.test(m.a.s));
  if (done.length) {
    let gf = 0, ga = 0;
    const letters = done.slice().reverse().map((m) => { const s = side(m), f = Number(s.me.s), a = Number(s.op.s); gf += f; ga += a; return f > a ? "W" : f < a ? "L" : "D"; });
    const last = done[0];
    h += "<h3>" + esc(name) + " form</h3><p>Last " + done.length + " results, oldest to latest: <strong>" + letters.join(" ") + "</strong>. " + esc(name) + " scored " + gf + " and conceded " + ga + " in these matches. Latest result: " + esc(last.h.n + " " + last.h.s + " - " + last.a.s + " " + last.a.n) + " (" + esc(day(last.ms)) + ").</p>";
  }
  const mine = (articles || []).filter((x) => (String(x.title) + " " + String(x.description)).toLowerCase().indexOf(t) > -1).slice(0, 3);
  if (mine.length) h += "<h3>Latest " + esc(name) + " articles</h3><ul>" + mine.map((x) => '<li><a href="' + esc(x.url) + '">' + esc(x.title) + "</a></li>").join("") + "</ul>";
  return h + "<p><small>Times are converted automatically and refreshed whenever the site is rebuilt.</small></p></section>\n";
}
module.exports = { centre };

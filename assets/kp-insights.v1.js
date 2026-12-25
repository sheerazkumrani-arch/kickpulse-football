/* KickPulse: builds short, plain-language data insight sentences (table leader, unbeaten run, recent form)
   from the ESPN standings and scoreboard data that scripts/prerender.js has already fetched for this page.
   Pure function, no network calls: safe to call from the build and still wrapped in the caller's own try/catch. */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function stat(e, n) {
  const a = (e && e.stats) || [];
  for (let i = 0; i < a.length; i++) if (a[i].name === n || a[i].type === n) return a[i].displayValue != null && a[i].displayValue !== "" ? a[i].displayValue : a[i].value;
  return "";
}
function teamName(e) { return (e && e.team && (e.team.displayName || e.team.name)) || ""; }

function firstGroupRows(standingsData) {
  const g = ((standingsData && standingsData.children) || [])[0];
  return (g && g.standings && g.standings.entries) || [];
}

// Who is top of the table right now.
function tableLeader(standingsData) {
  const rows = firstGroupRows(standingsData);
  if (!rows.length) return null;
  const sorted = rows.slice().sort((a, b) => (Number(stat(a, "rank")) || 999) - (Number(stat(b, "rank")) || 999));
  const top = sorted[0];
  return top ? { name: teamName(top), pts: stat(top, "points"), played: stat(top, "gamesPlayed") } : null;
}

// Last up to 5 finished matches for one team, oldest to latest, as W/D/L letters, from the normalised match list
// (the same shape scripts/prerender.js already builds via kp-fixtures.vN.js's norm(): {ms, state, bad, h:{n,s}, a:{n,s}}).
function formFor(team, matches) {
  const t = (team || "").toLowerCase();
  const done = (matches || []).filter((m) => m && m.state === "post" && !m.bad && m.h && m.a
    && (m.h.n + " " + m.a.n).toLowerCase().indexOf(t) > -1 && /^\d+$/.test(m.h.s) && /^\d+$/.test(m.a.s))
    .sort((a, b) => b.ms - a.ms).slice(0, 5);
  if (!done.length) return null;
  const letters = done.slice().reverse().map((m) => {
    const home = (m.h.n || "").toLowerCase().indexOf(t) > -1;
    const gf = Number(home ? m.h.s : m.a.s), ga = Number(home ? m.a.s : m.h.s);
    return gf > ga ? "W" : gf < ga ? "L" : "D";
  });
  let unbeaten = 0;
  for (let i = letters.length - 1; i >= 0; i--) { if (letters[i] === "L") break; unbeaten++; }
  return { team, letters, unbeaten };
}

// Builds the small <ul> of insight sentences. Returns "" (never "Loading...") when there is not enough
// data to say anything useful, so the caller's existing noLoading()/PH fallback can take over.
function insightsHtml(standingsData, matches, leagueName) {
  const name = leagueName || "the league";
  const sentences = [];
  const leader = tableLeader(standingsData);
  if (leader && leader.name) sentences.push(esc(leader.name) + " lead " + esc(name) + " on " + esc(leader.pts) + " points after " + esc(leader.played) + " games.");
  const rows = firstGroupRows(standingsData);
  const names = rows.map(teamName).filter(Boolean).slice(0, 10);
  const forms = names.map((n) => formFor(n, matches)).filter(Boolean);
  const unbeatenRun = forms.filter((f) => f.unbeaten >= 3).sort((a, b) => b.unbeaten - a.unbeaten)[0];
  if (unbeatenRun) sentences.push(esc(unbeatenRun.team) + " are unbeaten in their last " + unbeatenRun.unbeaten + " " + esc(name) + " matches (" + esc(unbeatenRun.letters.join("")) + ").");
  const score = (f) => f.letters.reduce((s, l) => s + (l === "W" ? 3 : l === "D" ? 1 : 0), 0);
  const bestForm = forms.slice().sort((a, b) => score(b) - score(a))[0];
  if (bestForm && (!unbeatenRun || bestForm.team !== unbeatenRun.team)) sentences.push(esc(bestForm.team) + "'s last " + bestForm.letters.length + " " + esc(name) + " results: " + esc(bestForm.letters.join("")) + ".");
  if (!sentences.length) return "";
  return "<ul class=\"kpnews-insights\">" + sentences.map((s) => "<li>" + s + "</li>").join("") + "</ul>";
}

module.exports = { insightsHtml, tableLeader, formFor };

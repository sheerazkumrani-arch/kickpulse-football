/* KickPulse: builds short, plain-language data insight sentences (table leader + points gap, best attack,
   best defence, unbeaten run, recent form) from the ESPN standings and scoreboard data that
   scripts/prerender.js has already fetched for this page. Pure function, no network calls: safe to call
   from the build and still wrapped in the caller's own try/catch.

   v2 fix: the old version produced sentences like "Al Hilal's last 1 Saudi Pro League results: W." whenever
   a team had played only one match. It now requires at least 3 real played matches before saying anything
   about form, requires a real 3+ game unbeaten run (not "last 1"), always writes letters space-separated
   ("W W D L W"), and states its own chronology ("oldest to latest") instead of leaving it ambiguous. It also
   adds best-attack, best-defence and points-gap-to-2nd sentences when the standings data genuinely supports
   them, and caps the whole list at 5 lines. */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// names: an array of ESPN stat names/types to try in order (ESPN spells the same stat differently across
// competitions/feeds -- e.g. pointsFor vs goalsFor). Returns "" when none of them are present.
function stat(e, names) {
  const a = (e && e.stats) || [];
  for (const want of names) {
    for (let i = 0; i < a.length; i++) {
      if (a[i].name === want || a[i].type === want) {
        const v = a[i].displayValue != null && a[i].displayValue !== "" ? a[i].displayValue : a[i].value;
        if (v != null && v !== "") return v;
      }
    }
  }
  return "";
}
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function teamName(e) { return (e && e.team && (e.team.displayName || e.team.name)) || ""; }

function firstGroupRows(standingsData) {
  const g = ((standingsData && standingsData.children) || [])[0];
  return (g && g.standings && g.standings.entries) || [];
}

// Table rows sorted by ESPN's own rank stat (falls back to the order ESPN already returned if a rank is missing).
function ranked(standingsData) {
  const rows = firstGroupRows(standingsData);
  return rows.slice().sort((a, b) => (num(stat(a, ["rank"])) || 999) - (num(stat(b, ["rank"])) || 999));
}

// Who is top of the table right now, plus the points gap to 2nd when both teams have a usable points figure.
function tableLeader(standingsData) {
  const rows = ranked(standingsData);
  if (!rows.length) return null;
  const top = rows[0], second = rows[1];
  const name = teamName(top), pts = num(stat(top, ["points"]));
  if (!name || pts == null) return null;
  const out = { name, pts, played: stat(top, ["gamesPlayed"]) };
  const name2 = second ? teamName(second) : "", pts2 = second ? num(stat(second, ["points"])) : null;
  if (name2 && pts2 != null) { out.gap = pts - pts2; out.secondName = name2; }
  return out;
}

// Most goals scored in the competition so far (best attack). ESPN's soccer standings stats are sometimes
// named pointsFor/pointsAgainst and sometimes goalsFor/goalsAgainst depending on the feed; both are tried.
// Returns null (never a fabricated number) when neither stat is present for any team.
function bestAttack(standingsData) {
  const rows = ranked(standingsData)
    .map((e) => ({ name: teamName(e), gf: num(stat(e, ["pointsFor", "goalsFor"])) }))
    .filter((x) => x.name && x.gf != null);
  if (!rows.length) return null;
  return rows.sort((a, b) => b.gf - a.gf)[0];
}
// Fewest goals conceded so far (best defence), only among teams that have actually played a game.
function bestDefence(standingsData) {
  const rows = ranked(standingsData)
    .map((e) => ({ name: teamName(e), ga: num(stat(e, ["pointsAgainst", "goalsAgainst"])), played: num(stat(e, ["gamesPlayed"])) }))
    .filter((x) => x.name && x.ga != null && x.played > 0);
  if (!rows.length) return null;
  return rows.sort((a, b) => a.ga - b.ga)[0];
}

// Last up to 5 finished matches for one team, from the normalised match list scripts/prerender.js already
// builds via kp-fixtures.vN.js's norm() ({ms, state, bad, h:{n,s}, a:{n,s}}). Returns null unless at least 3
// matches were genuinely played -- this is the fix for "last 1 ... results: W.". letters are oldest-to-latest.
function formFor(team, matches) {
  const t = (team || "").toLowerCase();
  const done = (matches || []).filter((m) => m && m.state === "post" && !m.bad && m.h && m.a
    && (m.h.n + " " + m.a.n).toLowerCase().indexOf(t) > -1 && /^\d+$/.test(m.h.s) && /^\d+$/.test(m.a.s))
    .sort((a, b) => b.ms - a.ms).slice(0, 5);
  if (done.length < 3) return null;
  const letters = done.slice().reverse().map((m) => {
    const home = (m.h.n || "").toLowerCase().indexOf(t) > -1;
    const gf = Number(home ? m.h.s : m.a.s), ga = Number(home ? m.a.s : m.h.s);
    return gf > ga ? "W" : gf < ga ? "L" : "D";
  });
  let unbeaten = 0;
  for (let i = letters.length - 1; i >= 0; i--) { if (letters[i] === "L") break; unbeaten++; }
  return { team, letters, unbeaten, sample: letters.length };
}

// Builds the small <ul> of insight sentences. Returns "" (never "Loading...") when there is not enough
// data to say anything useful, so the caller's existing noLoading()/PH fallback can take over. Capped at
// 5 sentences; every sentence only appears when the underlying ESPN data genuinely supports it.
function insightsHtml(standingsData, matches, leagueName) {
  const name = leagueName || "the league";
  const sentences = [];

  // 1) Table leader, folding in the points gap to 2nd as part of the same sentence when it is available.
  const leader = tableLeader(standingsData);
  if (leader) {
    let s = esc(leader.name) + " lead " + esc(name) + " on " + esc(leader.pts) + " points after " + esc(leader.played) + " games";
    if (leader.gap != null && leader.gap >= 0 && leader.secondName) {
      s += leader.gap === 0
        ? (", level on points with " + esc(leader.secondName) + " in 2nd.")
        : (", " + leader.gap + " point" + (leader.gap === 1 ? "" : "s") + " clear of " + esc(leader.secondName) + " in 2nd.");
    } else { s += "."; }
    sentences.push(s);
  }

  // 2) Best attack.
  const attack = bestAttack(standingsData);
  if (attack && attack.gf > 0) sentences.push(esc(attack.name) + " have scored more " + esc(name) + " goals than any other side this season (" + attack.gf + ").");

  // 3) Best defence.
  const defence = bestDefence(standingsData);
  if (defence) sentences.push(esc(defence.name) + " have the tightest " + esc(name) + " defence so far, conceding just " + defence.ga + " in " + defence.played + " games.");

  // 4) Unbeaten run: requires a real run of at least 3 games, never "last 1".
  const rows = firstGroupRows(standingsData);
  const names = rows.map(teamName).filter(Boolean).slice(0, 10);
  const forms = names.map((n) => formFor(n, matches)).filter(Boolean);
  const unbeatenRun = forms.filter((f) => f.unbeaten >= 3).sort((a, b) => b.unbeaten - a.unbeaten)[0];
  if (unbeatenRun) {
    // The sample only looks at the last 5 played matches, so if every one of them is unbeaten the real run
    // could be longer than we can see -- say "at least" rather than implying it is exactly that long.
    const qualifier = unbeatenRun.unbeaten >= unbeatenRun.sample ? "at least " : "";
    const n = unbeatenRun.unbeaten;
    sentences.push(esc(unbeatenRun.team) + " are unbeaten in " + qualifier + "their last " + n + " " + esc(name) + " match" + (n === 1 ? "" : "es") + " (" + esc(unbeatenRun.letters.join(" ")) + ").");
  }

  // 5) Current form for a different team (only if it says something the unbeaten-run sentence has not already said).
  const score = (f) => f.letters.reduce((s, l) => s + (l === "W" ? 3 : l === "D" ? 1 : 0), 0);
  const bestForm = forms.slice().sort((a, b) => score(b) - score(a))[0];
  if (bestForm && (!unbeatenRun || bestForm.team !== unbeatenRun.team)) {
    sentences.push(esc(bestForm.team) + "'s form in their last " + bestForm.sample + " " + esc(name) + " matches (oldest to latest): " + esc(bestForm.letters.join(" ")) + ".");
  }

  const out = sentences.slice(0, 5);
  if (!out.length) return "";
  return "<ul class=\"kpnews-insights\">" + out.map((s) => "<li>" + s + "</li>").join("") + "</ul>";
}

module.exports = { insightsHtml, tableLeader, formFor, bestAttack, bestDefence };

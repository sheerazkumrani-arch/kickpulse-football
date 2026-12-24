// Runs after prerender.js. Adds the new style to every page, and news, Shorts and latest articles to the home page.
// To undo everything: remove "node scripts/kp-editorial.js" from buildCommand in vercel.json.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "dist"), BLOG = "https://kickpulse-final.vercel.app";
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const HEAD = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Source+Sans+3:wght@400;600;700&display=swap"><link rel="stylesheet" href="/assets/kp-editorial.v5.css">';
const item = (a) => `<a class="kpn-item" href="${esc(a.url)}">${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy">` : ""}<span><b>${esc(a.title)}</b><small>${esc(String(a.date).slice(0, 10))}</small></span></a>`;
const box = (title, body, cls) => body ? `<section class="kpn-box ${cls || ""}"><h2>${title}</h2>${body}</section>` : "";
// Home page: drop the blog promo box, add a club and competition finder, fold the long text (it stays in the page for Google).
function tidyHome(h, blogLinks) {
  const cut = (re) => { h = h.replace(re, ""); };
  cut(/<section class="wrap pnbox"[\s\S]*?<\/section>/); cut(/<div class="pnbar">[\s\S]*?<\/a><\/div>\s*<\/div>/);
  const has = (d) => fs.existsSync(path.join(OUT, d, "index.html"));
  const nice = (d) => d.split("-").map((w) => ({ fc: "FC", sc: "SC", la: "LA", lafc: "LAFC", psg: "PSG", ac: "AC", mls: "MLS", fa: "FA" }[w] || w[0].toUpperCase() + w.slice(1))).join(" ");
  const dirs = fs.readdirSync(OUT).filter(has).sort();
  const clubs = dirs.filter((d) => d.endsWith("-live-score")).map((d) => `<li><a href="/${d}/">${nice(d.replace("-live-score", ""))}</a></li>`).join("");
  const comps = dirs.filter((d) => d.endsWith("-live-scores") && d !== "soccer-live-scores").map((d) => {
    const k = d.replace("-live-scores", ""), more = ["schedule", "standings", "results", "matches-today", "on-tv", "playoffs"].filter((x) => has(k + "-" + x)).map((x) => `<a href="/${k}-${x}/">${x.replace(/-/g, " ")}</a>`).join("");
    return `<li><a href="/${d}/">${nice(k)}</a><br><small>${more}</small></li>`;
  }).join("");
  const find = `<section class="wrap kpn-box kpn-find"><h2>Find a club or competition</h2><input type="search" placeholder="Type a club or league" aria-label="Find a club or competition" oninput="var q=this.value.toLowerCase().trim(),s=this.parentNode,n=0;s.querySelectorAll('li').forEach(function(l){l.hidden=l.textContent.toLowerCase().indexOf(q)<0;if(!l.hidden)n++});s.querySelectorAll('ul').forEach(function(u){u.hidden=u.previousElementSibling.hidden=!u.querySelector('li:not([hidden])')});s.querySelector('p').hidden=n>0"><p hidden>No page or article found for this search.</p><h3>Clubs</h3><ul>${clubs}</ul><h3>Competitions</h3><ul>${comps}</ul>${blogLinks ? `<h3>Articles and cup coverage</h3><ul>${blogLinks}</ul>` : ""}</section>`;
  cut(/<section class="wrap seo kpmore"[\s\S]*?<\/section>/);
  const i = h.indexOf('<section class="wrap seo" aria-label="About KickPulse">'), j = i < 0 ? -1 : h.indexOf("</section>", i) + 10;
  if (i < 0 || j < 10) return h;
  return h.slice(0, i) + find + '<details class="wrap kpn-about"><summary>About KickPulse and common questions</summary>' + h.slice(i, j) + "</details>" + h.slice(j);
}
(async () => {
  let d = {};
  try { d = process.env.KP_FEED ? JSON.parse(fs.readFileSync(process.env.KP_FEED)) : await (await fetch(BLOG + "/articles.json", { signal: AbortSignal.timeout(8000) })).json(); }
  catch (e) { console.log("kp-editorial: blog feed not read:", e.message); }
  // The blog is not changed: its Shorts list is read from its public GitHub repository.
  if (!d.shorts) try { d.shorts = (await (await fetch("https://raw.githubusercontent.com/sheerazkumrani-arch/kickpulse-final/main/static/shorts.json", { signal: AbortSignal.timeout(8000) })).json()).shorts; }
  catch (e) { console.log("kp-editorial: Shorts list not read:", e.message); }
  const all = d.articles || [], S = d.sections || {};
  // Latest managers, players and weekly articles, read from pages the blog already publishes.
  const get = async (p) => process.env.KP_BLOGDIR ? fs.readFileSync(path.join(process.env.KP_BLOGDIR, p.endsWith("/") ? p + "index.html" : p), "utf8") : (await fetch(BLOG + p, { signal: AbortSignal.timeout(8000) })).text();
  const plain = (t) => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const k of ["managers", "players"]) if (!S[k]) try {
    const found = (await get("/category/" + k + "/")).split('<article class="c"').slice(1).map((c) => {
      const l = c.match(/<h3><a href="([^"]+)">([\s\S]*?)<\/a>/), img = c.match(/<img src="([^"]+)"/), t = c.match(/datetime="([^"]+)"/);
      return l && t && { url: BLOG + l[1], title: plain(l[2]), date: t[1], image: img ? BLOG + img[1] : "" };
    }).filter(Boolean);
    if (found.length) S[k] = found.sort((x, y) => y.date.localeCompare(x.date));
  } catch (e) { console.log("kp-editorial:", k, "page not read:", e.message); }
  if (!S.weekly) try {
    const found = (await get("/rss.xml")).split("<item>").slice(1).map((c) => {
      const g = (n) => (c.match(new RegExp("<" + n + ">([\\s\\S]*?)</" + n + ">")) || [])[1] || "";
      return { url: g("link"), title: plain(g("title")), date: new Date(g("pubDate") || 0).toISOString() };
    }).filter((x) => /weekly/.test(x.url));
    if (found.length) S.weekly = found;
  } catch (e) { console.log("kp-editorial: weekly list not read:", e.message); }
  const pick = (key, re) => (S[key] || all.filter((a) => re.test(a.category + " " + a.url))).slice(0, 3).map(item).join("");
  for (const w of (S.weekly || []).slice(0, 3)) if (!w.image) try {
    w.image = ((await get(w.url.replace(BLOG, ""))).match(/og:image" content="([^"]+)"/) || [])[1] || "";
  } catch (e) { console.log("kp-editorial: weekly picture not read:", e.message); }
  let blogLinks = "";
  try {
    const cups = [...(await get("/sitemap.xml")).matchAll(/<loc>([^<]*\/competition\/([a-z0-9-]+)\/)<\/loc>/g)].map((m) => ({ url: m[1], title: m[2].split("-").map((x) => x[0].toUpperCase() + x.slice(1)).join(" ") + " articles" }));
    const posts = (await get("/rss.xml")).split("<item>").slice(1).map((c) => ({ url: (c.match(/<link>([^<]*)/) || [])[1], title: plain((c.match(/<title>([^<]*)/) || [])[1] || "") }));
    blogLinks = cups.concat(posts).filter((x) => x.url && x.title).map((x) => `<li><a href="${esc(x.url)}">${esc(x.title)}</a></li>`).join("");
  } catch (e) { console.log("kp-editorial: blog links not read:", e.message); }
  const cols = box("Weekly roundup", pick("weekly", /weekly/i)) + box("Managers", pick("managers", /manager/i)) + box("Players", pick("players", /player/i));
  const shorts = (d.shorts || []).slice(0, 6).map((s) => `<a class="kpn-short" href="https://www.youtube.com/shorts/${esc(s.id)}"><img src="https://i.ytimg.com/vi/${esc(s.id)}/hqdefault.jpg" alt="" loading="lazy"><b>${esc(s.title)}</b></a>`).join("");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".html") ? [path.join(dir, e.name)] : []);
  // League icons: logo addresses come from the same ESPN feed as the scores. If one is missing, the old badge stays.
  const LG = { "MLS": "usa.1", "Saudi Pro League": "ksa.1", "Premier League": "eng.1", "La Liga": "esp.1", "Champions League": "uefa.champions", "Serie A": "ita.1", "Bundesliga": "ger.1", "Ligue 1": "fra.1", "Europa League": "uefa.europa", "Conference League": "uefa.europa.conf", "Nations League": "uefa.nations", "FA Cup": "eng.fa", "Copa del Rey": "esp.copa_del_rey", "World Cup": "fifa.world" };
  const logos = {};
  await Promise.all(Object.entries(LG).map(async ([name, slug]) => { try {
    const j = await (await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/" + slug + "/scoreboard", { signal: AbortSignal.timeout(8000) })).json();
    const u = j.leagues[0].logos[0].href; if (/^https:\/\/a\.espncdn\.com\//.test(u)) logos[name] = u;
  } catch (e) {} }));
  console.log("kp-editorial: league icons:", Object.keys(logos).length);
  const icons = `<script>(function(L){function run(){document.querySelectorAll(".kps a,#side button,#list .gh").forEach(function(el){if(el.querySelector(".kpn-li"))return;var t=el.textContent.toLowerCase();for(var n in L)if(t.indexOf(n.toLowerCase())>-1){var i=new Image();i.className="kpn-li";i.alt="";i.src=L[n];el.insertBefore(i,el.firstChild);break}})}run();new MutationObserver(run).observe(document.body,{childList:true,subtree:true})})(${JSON.stringify(logos)})</script>`;
  for (const f of walk(OUT)) {
    let h = fs.readFileSync(f, "utf8");
    if (!h.includes("</head>") || h.includes("kp-editorial")) continue;
    h = h.replace("</head>", () => HEAD + "</head>");
    if (f === path.join(OUT, "index.html")) {
      const a = h.indexOf('<section class="controls">'), b = h.indexOf("</main>");
      if (a > 0 && b > a) {
        const news = box("Latest news", all.slice(0, 6).map(item).join(""));
        h = h.slice(0, a) + '<div class="kpn-grid"><div>' + h.slice(a, b) + "</div><aside>" + news + "</aside></div>" + box("Shorts", shorts && `<div class="kpn-row">${shorts}</div>`) + (cols ? `<div class="kpn-row" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">${cols}</div>` : "") + h.slice(b);
        h = h.replace(/<body([^>]*)>/, (m, x) => /class="/.test(x) ? "<body" + x.replace('class="', 'class="kpn-home ') + ">" : "<body" + x + ' class="kpn-home">');
      }
    }
    if (f === path.join(OUT, "index.html")) h = tidyHome(h, blogLinks);
    if (!h.includes("kpn-cdr")) h = h.replace(/<a[^>]*href="\/fa-cup-live-scores\/"[^>]*>/, (m) => '<a class="kpn-cdr" href="/copa-del-rey-live-scores/">Copa del Rey</a>' + m);
    h = h.replace("</body>", () => icons + "</body>");
    fs.writeFileSync(f, h);
  }
  console.log("kp-editorial done, articles:", all.length, "weekly/managers/players:", ["weekly", "managers", "players"].map((k) => (S[k] || []).slice(0, 3).length).join("/"), "shorts:", (d.shorts || []).length);
})();

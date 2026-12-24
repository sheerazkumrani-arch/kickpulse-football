// Runs after prerender.js. Adds the new style to every page, and news, Shorts and latest articles to the home page.
// To undo everything: remove "node scripts/kp-editorial.js" from buildCommand in vercel.json.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "dist"), BLOG = "https://kickpulse-final.vercel.app";
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const HEAD = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Source+Sans+3:wght@400;600;700&display=swap"><link rel="stylesheet" href="/assets/kp-editorial.v2.css">';
const item = (a) => `<a class="kpn-item" href="${esc(a.url)}">${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy">` : ""}<span><b>${esc(a.title)}</b><small>${esc(String(a.date).slice(0, 10))}</small></span></a>`;
const box = (title, body, cls) => body ? `<section class="kpn-box ${cls || ""}"><h2>${title}</h2>${body}</section>` : "";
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
  const cols = box("Weekly roundup", pick("weekly", /weekly/i)) + box("Managers", pick("managers", /manager/i)) + box("Players", pick("players", /player/i));
  const shorts = (d.shorts || []).slice(0, 6).map((s) => `<a class="kpn-short" href="https://www.youtube.com/shorts/${esc(s.id)}"><img src="https://i.ytimg.com/vi/${esc(s.id)}/hqdefault.jpg" alt="" loading="lazy"><b>${esc(s.title)}</b></a>`).join("");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".html") ? [path.join(dir, e.name)] : []);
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
    fs.writeFileSync(f, h);
  }
  console.log("kp-editorial done, articles:", all.length, "weekly/managers/players:", ["weekly", "managers", "players"].map((k) => (S[k] || []).slice(0, 3).length).join("/"), "shorts:", (d.shorts || []).length);
})();

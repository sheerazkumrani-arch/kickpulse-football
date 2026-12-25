/* KickPulse: fetches BBC Sport's public football RSS feed and filters the items by keyword, for build-time use
   only (scripts/prerender.js). Uses Node's built-in https module -- no new dependency. Never throws silently:
   a network failure rejects the returned promise so the caller's own try/catch can log a clear message and the
   existing PH fallback sentence can take over; it never swallows the error itself. */
const https = require("https");

function fetchText(url, ms) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err, val) => { if (settled) return; settled = true; err ? reject(err) : resolve(val); };
    const req = https.get(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; KickPulseBuild/1.0)", accept: "application/rss+xml, text/xml, */*" } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return done(new Error("HTTP " + res.statusCode + " from " + url)); }
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { data += c; });
      res.on("end", () => done(null, data));
      res.on("error", (e) => done(e));
    });
    req.on("error", (e) => done(e));
    req.setTimeout(ms || 6000, () => { req.destroy(new Error("BBC RSS request timed out after " + (ms || 6000) + "ms")); });
  });
}

// Minimal, dependency-free RSS <item> parser: good enough for BBC's feed, never throws on odd input.
function decode(s) {
  return String(s == null ? "" : s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseItems(xml) {
  const items = [];
  const blocks = String(xml || "").split("<item>").slice(1);
  for (const b of blocks) {
    const end = b.indexOf("</item>");
    const chunk = end > -1 ? b.slice(0, end) : b;
    const g = (tag) => { const m = chunk.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">")); return m ? decode(m[1]) : ""; };
    const title = g("title"), link = g("link"), desc = g("description");
    if (title && link) items.push({ title, link, desc });
  }
  return items;
}

// keywords: array of lowercase strings to match (OR'd) against each item's title + description.
// ms: time budget for the HTTPS request (the caller already knows how much of its own global budget is left).
// max: maximum number of matching headlines to return.
async function headlines(keywords, ms, max) {
  const url = "https://feeds.bbci.co.uk/sport/football/rss.xml";
  const xml = await fetchText(url, ms || 6000);
  const items = parseItems(xml);
  const kw = (keywords || []).map((k) => String(k).toLowerCase());
  const matches = items.filter((it) => {
    const hay = (it.title + " " + it.desc).toLowerCase();
    return kw.some((k) => hay.indexOf(k) > -1);
  });
  return matches.slice(0, max || 3).map((it) => ({
    title: it.title,
    link: it.link,
    snippet: it.desc.length > 160 ? it.desc.slice(0, 157).trim() + "..." : it.desc
  }));
}

module.exports = { headlines, parseItems, decode };

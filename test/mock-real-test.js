// Mock IINA environment backed by real network fetch.
// Exercises: subscription load -> concurrent search -> detail -> play.
const handlers = {};
const posts = [];
const opened = [];
const playlistAdded = [];

global.iina = {
  console,
  core: {
    open: (u) => opened.push(u),
    osd: (m) => console.log("OSD:", m),
    status: {},
  },
  http: {
    get: async (url, opts) => {
      const res = await fetch(url, { headers: (opts && opts.headers) || {} });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) {}
      return { data, text, statusCode: res.status };
    },
  },
  playlist: { add: (urls) => playlistAdded.push(urls) },
  preferences: {
    get: (k) => ({ subscription_url: "", adult_filter: true })[k],
  },
  sidebar: {
    onMessage: (n, f) => (handlers[n] = f),
    postMessage: (n, d) => posts.push([n, d]),
  },
};

require("../dist/iina-libretv/main.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  handlers["libretv-ready"]();
  const t0 = Date.now();
  await handlers["libretv-search"]({ query: "庆余年" });
  const searchMs = Date.now() - t0;
  const final = posts.filter(([n]) => n === "libretv-results").pop()[1];
  console.log("SEARCH:", final.message, "| items:", final.items.length, "|", searchMs + "ms");
  console.log("TOP5:", final.items.slice(0, 5).map((i) => i.name + " [" + i.meta + "]"));

  if (!final.items.length) { console.log("FAIL: no results"); process.exit(1); }

  // Try detail on first few results until one yields episodes.
  let detail = null;
  for (let i = 0; i < Math.min(5, final.items.length); i++) {
    posts.length = 0;
    await handlers["libretv-detail"]({ id: i });
    const d = posts.filter(([n]) => n === "libretv-detail-result").pop()[1];
    console.log("DETAIL try", i, final.items[i].name, "->",
      d.groups ? d.groups.map((g) => g.name + ":" + g.episodes.length + "集").join(", ") : d.message);
    if (d.groups && d.groups[0].episodes.length) { detail = d; break; }
  }
  if (!detail) { console.log("FAIL: no detail with episodes"); process.exit(1); }

  handlers["libretv-play"]({ group: 0, episode: 0 });
  await sleep(2300);
  console.log("OPENED:", opened);
  console.log("PLAYLIST ADDED:", playlistAdded.length ? playlistAdded[0].length + " urls" : "none");
  if (!opened.length || !/\.m3u8/.test(opened[0])) {
    console.log("FAIL: opened URL is not m3u8");
    process.exit(1);
  }
  console.log("PASS"); process.exit(0);
})();

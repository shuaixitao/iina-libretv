// LibreTV for IINA — plugin entry.
// Core parsing logic is ported from LibreTV src/lib (AGPL-3.0, see NOTICE);
// this file is the IINA adapter: source subscription loading, concurrent
// search orchestration, detail/episode selection and playback hand-off.
import {
  cmsRequestHeaders,
  parseSearchList,
  parseDetail,
  parseDetailPageHtml,
  filterAdultResults,
  filterRelevantResults,
  normalizeTitle,
} from "../lib/cms-parser.js";
import { parseSourceListPayload } from "../lib/source-list.js";
import { parseM3u } from "../lib/m3u-parser.js";

const { console, core, http, playlist, preferences, sidebar } = iina;

const DEFAULT_SUBSCRIPTION =
  "https://raw.githubusercontent.com/erxuw196/libretv-sources/main/libretv-sources.json";
const SOURCE_TIMEOUT_MS = 8000;
const CONCURRENCY = 12;
const MAX_RESULTS = 300;

let sourceCache = null; // {url, at, sources, liveSources}
let lastResults = [];
let lastDetail = null; // {item, groups:[{name, episodes:[{name,url}]}]}

function subscriptionUrl() {
  return (preferences.get("subscription_url") || DEFAULT_SUBSCRIPTION).trim();
}
function adultFilterOn() {
  return preferences.get("adult_filter") !== false;
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(label + " 超时")), ms)
    ),
  ]);
}

async function httpGetJson(url, headers) {
  const res = await http.get(url, { headers: headers || {} });
  let body = res.data;
  if (typeof body === "string" || body == null) {
    body = JSON.parse(res.text || body || "{}");
  }
  return body;
}

async function loadSources() {
  const url = subscriptionUrl();
  if (sourceCache && sourceCache.url === url && Date.now() - sourceCache.at < 10 * 60 * 1000) {
    return sourceCache;
  }
  const json = await withTimeout(httpGetJson(url), 15000, "订阅源");
  const payload = parseSourceListPayload(json);
  sourceCache = {
    url,
    at: Date.now(),
    sources: payload.sources.map((s, i) => ({ ...s, key: "src" + i })),
    liveSources: payload.liveSources,
  };
  console.log(
    "LibreTV sources loaded: " + sourceCache.sources.length +
      " VOD, " + sourceCache.liveSources.length + " live"
  );
  return sourceCache;
}

async function searchSource(source, wd) {
  const base = source.url.replace(/\/+$/, "");
  const api = base + "?ac=videolist&wd=" + encodeURIComponent(wd) + "&pg=1";
  const data = await withTimeout(
    httpGetJson(api, cmsRequestHeaders()),
    SOURCE_TIMEOUT_MS,
    source.name
  );
  let items = parseSearchList(data, source);
  items = filterRelevantResults(items, wd);
  items = filterAdultResults(items, adultFilterOn());
  return items;
}

function dedupeAndSort(items, wd) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = it.sourceUrl + "|" + it.vodId;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  const nwd = normalizeTitle(wd);
  out.sort((a, b) => {
    const ea = normalizeTitle(a.name) === nwd ? 0 : 1;
    const eb = normalizeTitle(b.name) === nwd ? 0 : 1;
    return ea - eb;
  });
  return out.slice(0, MAX_RESULTS);
}

function postResults(items, done, stats) {
  sidebar.postMessage("libretv-results", {
    done,
    message: done
      ? "找到 " + items.length + " 条（" + stats.ok + "/" + stats.total + " 个源有响应），点一条选集播放："
      : "正在搜索…已查 " + stats.done + "/" + stats.total + " 个源，找到 " + items.length + " 条",
    items: items.map((it, i) => ({
      id: i,
      name: it.name,
      meta: [it.year, it.typeName, it.remarks, it.sourceName].filter(Boolean).join(" · "),
    })),
  });
}

async function doSearch(wd) {
  let sources;
  try {
    sources = (await loadSources()).sources;
  } catch (e) {
    sidebar.postMessage("libretv-results", {
      done: true, items: [],
      message: "订阅源加载失败：" + (e && e.message ? e.message : e) + "（检查偏好设置里的订阅地址）",
    });
    return;
  }
  const stats = { total: sources.length, done: 0, ok: 0 };
  let collected = [];
  let cursor = 0;
  let lastPost = 0;
  async function worker() {
    while (cursor < sources.length) {
      const source = sources[cursor++];
      try {
        const items = await searchSource(source, wd);
        stats.ok++;
        collected = collected.concat(items);
      } catch (e) {
        console.log("LibreTV source failed: " + source.name + " " + (e && e.message ? e.message : e));
      }
      stats.done++;
      if (Date.now() - lastPost > 600) {
        lastPost = Date.now();
        lastResults = dedupeAndSort(collected, wd);
        postResults(lastResults, false, stats);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, sources.length) }, worker)
  );
  lastResults = dedupeAndSort(collected, wd);
  postResults(lastResults, true, stats);
}

// Split vod_play_from / vod_play_url into selectable lines (线路),
// keeping episode names. Upstream extractEpisodesFromPlayUrl picks one
// line automatically; here every line stays selectable in the sidebar.
function parsePlayGroups(vod) {
  const froms = String(vod.vod_play_from || "").split("$$$");
  const groups = String(vod.vod_play_url || "")
    .split("$$$")
    .map((group, gi) => ({
      name: (froms[gi] || "").trim() || "线路" + (gi + 1),
      episodes: group
        .split("#")
        .map((ep) => {
          const idx = ep.indexOf("$");
          if (idx < 0) return null;
          const name = ep.slice(0, idx).trim();
          const url = ep.slice(idx + 1).trim();
          if (!/^https?:\/\//.test(url)) return null;
          return { name: name || "播放", url };
        })
        .filter(Boolean),
    }))
    .filter((g) => g.episodes.length > 0);
  // Lines with direct m3u8 first (same preference as upstream parser).
  groups.sort((a, b) => {
    const am = a.episodes.some((e) => e.url.includes(".m3u8")) ? 0 : 1;
    const bm = b.episodes.some((e) => e.url.includes(".m3u8")) ? 0 : 1;
    return am - bm;
  });
  return groups;
}

async function fetchDetail(item) {
  const source = { key: item.sourceKey, name: item.sourceName, url: item.sourceUrl };
  const api = item.sourceUrl.replace(/\/+$/, "") +
    "?ac=videolist&ids=" + encodeURIComponent(item.vodId);
  try {
    const data = await withTimeout(httpGetJson(api, cmsRequestHeaders()), 10000, item.sourceName);
    const detail = parseDetail(data, source); // validates shape, upstream logic
    const vod = data.list[0];
    let groups = parsePlayGroups(vod);
    if (groups.length === 0 && detail.episodes.length > 0) {
      groups = [{
        name: "默认线路",
        episodes: detail.episodes.map((url, i) => ({ name: "第" + (i + 1) + "集", url })),
      }];
    }
    if (groups.length > 0) return { info: detail.videoInfo, groups };
  } catch (e) {
    console.log("LibreTV detail API failed, trying HTML: " + (e && e.message ? e.message : e));
  }
  // Fallback: scrape the CMS detail page HTML (upstream parseDetailPageHtml).
  const root = new URL(item.sourceUrl).origin;
  const pageUrl = root + "/index.php/vod/detail/id/" + encodeURIComponent(item.vodId) + ".html";
  const res = await withTimeout(http.get(pageUrl, { headers: cmsRequestHeaders() }), 10000, item.sourceName);
  const html = res.text || (typeof res.data === "string" ? res.data : "");
  const detail = parseDetailPageHtml(html, source);
  if (detail.episodes.length === 0) throw new Error("该源未返回可播放地址");
  return {
    info: detail.videoInfo,
    groups: [{
      name: "默认线路",
      episodes: detail.episodes.map((url, i) => ({ name: "第" + (i + 1) + "集", url })),
    }],
  };
}

sidebar.onMessage("libretv-ready", () => {
  sidebar.postMessage("libretv-state", { subscription: subscriptionUrl() });
});

sidebar.onMessage("libretv-search", async (data) => {
  const wd = ((data && data.query) || "").trim();
  if (!wd) {
    sidebar.postMessage("libretv-results", { done: true, items: [], message: "输入片名再搜。" });
    return;
  }
  lastResults = [];
  await doSearch(wd);
});

sidebar.onMessage("libretv-detail", async (data) => {
  const item = lastResults[data && data.id];
  if (!item) {
    sidebar.postMessage("libretv-detail-result", { message: "这条结果已失效，请重新搜索。" });
    return;
  }
  try {
    const { info, groups } = await fetchDetail(item);
    lastDetail = { item, groups };
    sidebar.postMessage("libretv-detail-result", {
      title: (info && info.title) || item.name,
      meta: [info && info.year, info && info.typeName, info && info.remarks, item.sourceName]
        .filter(Boolean).join(" · "),
      groups: groups.map((g, gi) => ({
        id: gi,
        name: g.name,
        episodes: g.episodes.map((e, ei) => ({ id: ei, name: e.name })),
      })),
    });
  } catch (e) {
    sidebar.postMessage("libretv-detail-result", {
      message: "获取详情失败：" + (e && e.message ? e.message : e) + "，换个源的结果试试。",
    });
  }
});

sidebar.onMessage("libretv-play", (data) => {
  if (!lastDetail) return;
  const group = lastDetail.groups[data && data.group];
  const ep = group && group.episodes[data && data.episode];
  if (!ep) return;
  core.open(ep.url);
  core.osd("LibreTV: " + lastDetail.item.name + " " + ep.name);
  // Queue the following episodes for continuous playback. playlist.add
  // requires an active playback session, so wait for core.open to land.
  const rest = group.episodes.slice(data.episode + 1).map((e) => e.url);
  if (rest.length > 0) {
    setTimeout(() => {
      try {
        playlist.add(rest);
      } catch (e) {
        console.log("LibreTV playlist.add failed: " + e);
      }
    }, 2000);
  }
  sidebar.postMessage("libretv-playing", {
    message: "正在播放：" + lastDetail.item.name + " " + ep.name +
      (rest.length ? "（后续 " + rest.length + " 集已加入播放列表）" : ""),
  });
});

// Live channels from the first live source in the subscription.
sidebar.onMessage("libretv-live", async () => {
  try {
    const { liveSources } = await loadSources();
    if (!liveSources.length) {
      sidebar.postMessage("libretv-live-result", { items: [], message: "订阅里没有直播源。" });
      return;
    }
    const src = liveSources[0];
    const res = await withTimeout(http.get(src.url, {}), 15000, src.name);
    const text = res.text || (typeof res.data === "string" ? res.data : "");
    const channels = parseM3u(text, src.url);
    lastDetail = {
      item: { name: src.name },
      groups: [{
        name: src.name,
        episodes: channels.map((c) => ({ name: c.name, url: c.url })),
      }],
    };
    sidebar.postMessage("libretv-live-result", {
      message: src.name + "：共 " + channels.length + " 个频道，点一个播放：",
      items: channels.slice(0, 500).map((c, i) => ({
        id: i, name: c.name, meta: c.group || "",
      })),
    });
  } catch (e) {
    sidebar.postMessage("libretv-live-result", {
      items: [], message: "直播源加载失败：" + (e && e.message ? e.message : e),
    });
  }
});

sidebar.onMessage("libretv-live-play", (data) => {
  if (!lastDetail || !lastDetail.groups[0]) return;
  const ep = lastDetail.groups[0].episodes[data && data.id];
  if (!ep) return;
  core.open(ep.url);
  core.osd("LibreTV 直播: " + ep.name);
});

console.log("LibreTV plugin registered");

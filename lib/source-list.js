// Ported from LibreTV (https://github.com/LibreSpark/LibreTV) src/lib/source-list.ts
// Copyright the LibreTV contributors. Licensed under AGPL-3.0; see LICENSE and NOTICE.
// TypeScript type annotations stripped for the IINA JavaScript plugin runtime; logic unchanged.
const MAX_VOD_SOURCES = 100;
const MAX_LIVE_SOURCES = 50;
function normalizeSubscriptionUrl(raw) {
  return raw.trim().replace(/[?#]+$/, "").replace(/\/+$/, "");
}
function normalizeUrl(raw, trimTrailingSlash) {
  if (typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  if (!trimmed) return void 0;
  if (!/^https?:\/\//i.test(trimmed)) return void 0;
  const withoutEmptyTail = trimmed.replace(/[?#]+$/, "");
  try {
    new URL(withoutEmptyTail);
  } catch {
    return void 0;
  }
  return trimTrailingSlash ? withoutEmptyTail.replace(/\/+$/, "") : withoutEmptyTail;
}
function optionalString(raw) {
  return typeof raw === "string" && raw.trim() ? raw.trim() : void 0;
}
function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
function parseSourceListPayload(json) {
  const asArray = Array.isArray(json) ? json : null;
  const asObject = asArray ? null : json;
  const rawVod = asArray ? asArray : Array.isArray(asObject?.sources) ? asObject?.sources : [];
  const rawLive = Array.isArray(asObject?.liveSources) ? asObject?.liveSources : [];
  if (rawVod.length === 0 && rawLive.length === 0) {
    throw new Error("\u8BA2\u9605\u5185\u5BB9\u683C\u5F0F\u4E0D\u6B63\u786E\uFF08\u7F3A\u5C11 sources / liveSources \u6570\u7EC4\uFF09");
  }
  const seenVod = /* @__PURE__ */ new Set();
  const sources = [];
  for (const s of rawVod) {
    if (sources.length >= MAX_VOD_SOURCES) break;
    const url = normalizeUrl(s?.url, true);
    if (!url || seenVod.has(url)) continue;
    seenVod.add(url);
    sources.push({
      name: optionalString(s?.name) || hostnameOf(url),
      url,
      detail: optionalString(s?.detail),
      isAdult: s?.isAdult === true
    });
  }
  const seenLive = /* @__PURE__ */ new Set();
  const liveSources = [];
  for (const s of rawLive) {
    if (liveSources.length >= MAX_LIVE_SOURCES) break;
    const url = normalizeUrl(s?.url, false);
    if (!url || seenLive.has(url)) continue;
    seenLive.add(url);
    const epg = normalizeUrl(s?.epg, false);
    liveSources.push({
      name: optionalString(s?.name) || hostnameOf(url),
      url,
      epg
    });
  }
  const name = asObject ? optionalString(asObject.name) : void 0;
  return { name, sources, liveSources };
}
export {
  MAX_LIVE_SOURCES,
  MAX_VOD_SOURCES,
  hostnameOf,
  normalizeSubscriptionUrl,
  normalizeUrl,
  optionalString,
  parseSourceListPayload
};

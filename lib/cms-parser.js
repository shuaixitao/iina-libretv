// Ported from LibreTV (https://github.com/LibreSpark/LibreTV) src/lib/cms-parser.ts
// Copyright the LibreTV contributors. Licensed under AGPL-3.0; see LICENSE and NOTICE.
// TypeScript type annotations stripped for the IINA JavaScript plugin runtime; logic unchanged.
const M3U8_QUERY_CHAR = String.raw`(?:[A-Za-z0-9\-._~!&*+,;=:@/?%#\[\]()]|\$(?!https?:\/\/))`;
const M3U8_QUERY = String.raw`(?:[?#]${M3U8_QUERY_CHAR}+)?`;
const M3U8_PATTERN = new RegExp(String.raw`\$https?:\/\/[^"'\s]+?\.m3u8${M3U8_QUERY}`, "g");
const UA_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "application/json"
};
function cmsRequestHeaders() {
  return { ...UA_HEADERS };
}
function parseSearchList(data, source) {
  if (!data || typeof data !== "object") throw new Error("API\u8FD4\u56DE\u7684\u6570\u636E\u683C\u5F0F\u65E0\u6548");
  const list = data.list;
  if (list !== null && list !== void 0 && !Array.isArray(list)) {
    throw new Error("API\u8FD4\u56DE\u7684\u6570\u636E\u683C\u5F0F\u65E0\u6548");
  }
  return (Array.isArray(list) ? list : []).map((item) => {
    const vod = item;
    return {
      sourceKey: source.key,
      sourceName: source.name,
      vodId: String(vod.vod_id ?? ""),
      name: String(vod.vod_name ?? ""),
      pic: typeof vod.vod_pic === "string" ? vod.vod_pic : void 0,
      typeName: typeof vod.type_name === "string" ? vod.type_name : void 0,
      year: typeof vod.vod_year === "string" ? vod.vod_year : void 0,
      area: typeof vod.vod_area === "string" ? vod.vod_area : void 0,
      remarks: typeof vod.vod_remarks === "string" ? vod.vod_remarks : void 0,
      sourceUrl: source.url,
      isAdult: source.isAdult
    };
  });
}
function extractEpisodesFromPlayUrl(playUrl) {
  if (!playUrl) return [];
  const groups = playUrl.split("$$$").map(
    (group) => group.split("#").map((ep) => {
      const parts = ep.split("$");
      return parts.length > 1 ? parts[1] : "";
    }).filter((url) => url.startsWith("http://") || url.startsWith("https://"))
  ).filter((eps) => eps.length > 0);
  if (groups.length === 0) return [];
  return groups.find((eps) => eps.some((url) => url.includes(".m3u8"))) ?? groups[0];
}
function extractM3u8FromText(text) {
  if (!text) return [];
  const matches = text.match(M3U8_PATTERN) || [];
  return matches.map((link) => link.replace(/^\$/, "").replace(/[?#]+$/, ""));
}
function parseDetail(data, source) {
  const d = data;
  if (!d || !Array.isArray(d.list) || d.list.length === 0) {
    throw new Error("\u83B7\u53D6\u5230\u7684\u8BE6\u60C5\u5185\u5BB9\u65E0\u6548");
  }
  const vod = d.list[0];
  let episodes = extractEpisodesFromPlayUrl(String(vod.vod_play_url ?? ""));
  if (episodes.length === 0) {
    episodes = extractM3u8FromText(String(vod.vod_content ?? ""));
  }
  return {
    episodes,
    videoInfo: {
      title: str(vod.vod_name),
      cover: str(vod.vod_pic),
      desc: str(vod.vod_content),
      typeName: str(vod.type_name),
      year: str(vod.vod_year),
      area: str(vod.vod_area),
      director: str(vod.vod_director),
      actor: str(vod.vod_actor),
      remarks: str(vod.vod_remarks),
      sourceKey: source.key,
      sourceName: source.name,
      sourceUrl: source.url
    }
  };
}
function str(v) {
  const s = typeof v === "string" ? v.trim() : "";
  return s || void 0;
}
function parseDetailPageHtml(html, source) {
  let matches = html.match(new RegExp(String.raw`\$(https?:\/\/[^"'\s]+?\.m3u8${M3U8_QUERY})`, "g")) || [];
  if (matches.length === 0) {
    matches = html.match(/\$(https?:\/\/[^"'\s]+?\/\d{8}\/\d+_[a-f0-9]+\/index\.m3u8)/g) || [];
  }
  const episodes = [...new Set(matches)].map((link) => {
    let u = link.substring(1);
    const parenIndex = u.indexOf("(");
    if (parenIndex > 0) u = u.substring(0, parenIndex);
    return u.replace(/[?#]+$/, "");
  });
  const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/);
  const descMatch = html.match(/<div[^>]*class=["']sketch["'][^>]*>([\s\S]*?)<\/div>/);
  return {
    episodes,
    videoInfo: {
      title: titleMatch ? titleMatch[1].trim() : void 0,
      desc: descMatch ? descMatch[1].replace(/<[^>]+>/g, " ").trim() : void 0,
      sourceKey: source.key,
      sourceName: source.name,
      sourceUrl: source.url
    }
  };
}
const ADULT_KEYWORDS = [
  "\u4F26\u7406\u7247",
  "\u798F\u5229",
  "\u502B\u7406\u7247",
  "\u798F\u5229\u7247",
  "\u65E5\u672C\u4F26\u7406",
  "\u65E5\u672C\u798F\u5229",
  "\u65E5\u672C\u798F\u5229\u7247",
  "\u65E5\u672C\u4F26\u7406\u7247",
  "\u64E6\u8FB9\u77ED\u5267",
  "\u64E6\u8FB9",
  "\u97E9\u56FD\u4F26\u7406",
  "\u91CC\u756A\u52A8\u6F2B",
  "\u95E8\u4E8B\u4EF6",
  "\u841D\u8389\u5C11\u5973",
  "\u5236\u670D\u8BF1\u60D1",
  "\u56FD\u4EA7\u4F20\u5A92",
  "cosplay",
  "\u9ED1\u4E1D\u8BF1\u60D1",
  "\u65E0\u7801",
  "\u65E5\u672C\u65E0\u7801",
  "\u6709\u7801",
  "\u65E5\u672C\u6709\u7801",
  "SWAG",
  "\u7F51\u7EA2\u4E3B\u64AD",
  "\u8272\u60C5\u7247",
  "\u540C\u6027\u7247",
  "\u798F\u5229\u89C6\u9891",
  "\u65E0\u7801\u9AD8\u6E05",
  "\u6709\u7801\u9AD8\u6E05",
  "91\u89C6\u9891",
  "\u81EA\u62CD\u5077\u62CD",
  "mini\u4F20\u5A92",
  "\u798F\u5229\u7247"
];
function isAdultContent(typeName) {
  if (!typeName) return false;
  return ADULT_KEYWORDS.some((k) => typeName.includes(k));
}
function filterAdultResults(items, enabled) {
  if (!enabled) return items;
  return items.filter((item) => !isAdultContent(item.typeName));
}
function normalizeTitle(s) {
  return s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}
function parseSeasonSuffix(title, allowAnnotations = false, bareNeedsSpace = true) {
  const explicitPattern = allowAnnotations ? /^(.*?)\s*第\s*([1-9]\d?|[一二两三四五六七八九十]{1,3})\s*季.*$/u : /^(.*?)\s*第\s*([1-9]\d?|[一二两三四五六七八九十]{1,3})\s*季$/u;
  const explicit = title.trim().match(explicitPattern);
  const bare = title.trim().match(bareNeedsSpace ? /^(.*?)\s+([1-9]\d?)$/u : /^(.*?)\s*([1-9]\d?)$/u);
  const match = explicit ?? bare;
  if (!match || !normalizeTitle(match[1])) return void 0;
  const value = match[2];
  const digits = "\u96F6\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D";
  let season = Number(value);
  if (!Number.isFinite(season)) {
    const chinese = value.replace("\u4E24", "\u4E8C");
    if (/^[一二三四五六七八九]$/u.test(chinese)) {
      season = digits.indexOf(chinese);
    } else if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/u.test(chinese)) {
      const [tens, units] = chinese.split("\u5341");
      season = (tens ? digits.indexOf(tens) : 1) * 10 + (units ? digits.indexOf(units) : 0);
    }
  }
  if (!Number.isFinite(season)) return void 0;
  return { base: match[1], season, explicit: Boolean(explicit) };
}
function includesKeyword(title, keyword) {
  if (!title || !keyword) return false;
  let index = title.indexOf(keyword);
  while (index >= 0) {
    const before = title[index - 1] ?? "";
    const after = title[index + keyword.length] ?? "";
    if ((!/^\d/u.test(keyword) || !/\d/u.test(before)) && (!/\d$/u.test(keyword) || !/\d/u.test(after))) return true;
    index = title.indexOf(keyword, index + 1);
  }
  return false;
}
function prepareQuery(wd) {
  const normalized = normalizeTitle(wd);
  if (!normalized) return void 0;
  return {
    normalized,
    // 查询侧允许「庆余年2」这种无空格写法
    season: parseSeasonSuffix(wd, false, false),
    tokens: wd.trim().split(/\s+/).map(normalizeTitle).filter(Boolean)
  };
}
function matchesPrepared(nName, query) {
  if (includesKeyword(nName, query.normalized)) return true;
  return query.tokens.length > 1 && query.tokens.every((token) => includesKeyword(nName, token));
}
function isRelevantPrepared(name, query) {
  const nName = normalizeTitle(name);
  if (!nName) return false;
  const titleSeason = parseSeasonSuffix(name, true);
  if (query.season && titleSeason) {
    if (query.season.season !== titleSeason.season) return false;
    if (query.season.explicit || titleSeason.explicit) {
      const baseQuery = prepareQuery(query.season.base);
      if (baseQuery) return matchesPrepared(normalizeTitle(titleSeason.base), baseQuery);
    }
  }
  return matchesPrepared(nName, query);
}
function isRelevant(name, wd) {
  const query = prepareQuery(wd);
  if (!query) return true;
  return isRelevantPrepared(name, query);
}
function filterRelevantResults(items, wd) {
  const query = prepareQuery(wd);
  if (!query) return items;
  return items.filter((item) => isRelevantPrepared(item.name || "", query));
}
export {
  cmsRequestHeaders,
  extractEpisodesFromPlayUrl,
  extractM3u8FromText,
  filterAdultResults,
  filterRelevantResults,
  isAdultContent,
  isRelevant,
  normalizeTitle,
  parseDetail,
  parseDetailPageHtml,
  parseSearchList
};

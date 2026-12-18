// Ported from LibreTV (https://github.com/LibreSpark/LibreTV) src/lib/m3u-parser.ts
// Copyright the LibreTV contributors. Licensed under AGPL-3.0; see LICENSE and NOTICE.
// TypeScript type annotations stripped for the IINA JavaScript plugin runtime; logic unchanged.
const ATTR_RE = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
const ATTR_STRIP_RE = /[a-zA-Z0-9_-]+="[^"]*"/g;
function stableId(input) {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = (h << 5) + h + input.charCodeAt(i) >>> 0;
  return h.toString(36);
}
function normalizeStreamUrl(raw, baseUrl) {
  const trimmed = raw.trim();
  if (!trimmed) return void 0;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return void 0;
    return resolved.href;
  } catch {
    return void 0;
  }
}
function nameFromUrl(url) {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop();
    if (last) {
      const decoded = decodeURIComponent(last).replace(/\.(m3u8?|flv|ts|mp4)$/i, "");
      if (decoded) return decoded;
    }
    return u.hostname;
  } catch {
    return "\u672A\u547D\u540D\u9891\u9053";
  }
}
function parseM3u(content, baseUrl) {
  const channels = [];
  if (!content) return channels;
  const seen = /* @__PURE__ */ new Set();
  let ctx = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.toUpperCase().startsWith("#EXTINF")) {
      const attrs2 = {};
      ATTR_RE.lastIndex = 0;
      let m;
      while (m = ATTR_RE.exec(line)) attrs2[m[1].toLowerCase()] = m[2].trim();
      const stripped = line.replace(ATTR_STRIP_RE, "").replace(/^#EXTINF\s*:\s*/i, "");
      const commaIdx = stripped.indexOf(",");
      const title = (commaIdx >= 0 ? stripped.slice(commaIdx + 1) : stripped).trim().replace(/^"+|"+$/g, "");
      ctx = { attrs: attrs2, title, extGroup: "" };
      continue;
    }
    if (line.toUpperCase().startsWith("#EXTGRP:")) {
      const g = line.slice("#EXTGRP:".length).trim();
      if (ctx && g && !ctx.attrs["group-title"]) ctx.extGroup = g;
      continue;
    }
    if (line.startsWith("#")) continue;
    const url = normalizeStreamUrl(line, baseUrl);
    const cur = ctx;
    ctx = null;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const attrs = cur?.attrs ?? {};
    const tvgId = attrs["tvg-id"] || void 0;
    const logo = attrs["tvg-logo"] ? normalizeStreamUrl(attrs["tvg-logo"], baseUrl) : void 0;
    const name = cur?.title || nameFromUrl(url);
    channels.push({
      id: tvgId || stableId(url),
      name,
      url,
      logo,
      group: attrs["group-title"] || cur?.extGroup || void 0,
      tvgId,
      rawName: attrs["tvg-name"] || void 0
    });
  }
  return channels;
}
export {
  normalizeStreamUrl,
  parseM3u
};

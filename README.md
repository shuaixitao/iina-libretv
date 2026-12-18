# LibreTV for IINA

把 [LibreTV](https://github.com/LibreSpark/LibreTV) 的底层核心逻辑集成进
[IINA](https://iina.io) 的插件：在 IINA 侧边栏里聚合搜索订阅源中的全部
点播采集站，选线路、选集后直接用 IINA（mpv）播放，并把后续剧集加入
播放列表连播；也支持订阅里的直播源频道列表。

不依赖任何自建服务器：搜索与解析都在本机插件内完成，数据源来自可配置的
LibreTV-SourceList 订阅 JSON（默认 erxuw196/libretv-sources，每日更新）。

## 安装

下载 `iina-libretv-1.0.0.iinaplgz`，用 IINA 打开（或 设置 › 插件 ›
从本地包安装），重启 IINA。播放时侧边栏插件页切到「LibreTV」即可搜索。

安装时 IINA 会提示该插件可访问所有域名（`allowedDomains: ["*"]`）——
采集站域名众多且经常更换，这是聚合搜索必需的。

## 功能（v1）

- 关键词聚合搜索：并发查全部点播源，单源 8 秒超时，结果渐进汇总、去重，
  精确片名优先；成人分类过滤默认开（偏好设置可关）
- 详情选线路选集：多线路全部列出，m3u8 直链线路优先；详情接口拿不到
  播放地址时降级爬详情页 HTML（与 LibreTV 上游逻辑一致）
- 点集播放 + 后续剧集自动加入播放列表
- 直播：读取订阅第一个直播源的 m3u 频道列表，点选播放
- 偏好设置：订阅源地址、成人过滤开关

## 已知上限

- 个别源站有防盗链（Referer/UA 校验），其 m3u8 在 mpv 里可能播不了，
  换一个源的结果即可
- 搜索只查每个源的第一页
- 直播只读第一个直播源，无 EPG 节目单
- 尚未在 Mac 实机验证（开发环境无 macOS），请以实测为准反馈问题

## 构建

```sh
./build.sh   # 需要 node + npx esbuild，产物 iina-libretv-1.0.0.iinaplgz
```

## 许可与出处

AGPL-3.0。`lib/` 下三个解析模块移植自 LibreTV 的 `src/lib/`
（cms-parser / source-list / m3u-parser），详见 NOTICE 与 LICENSE。
本项目与 LibreTV、IINA 官方无关；视频内容来自用户订阅的第三方源站，
本项目不托管任何内容。

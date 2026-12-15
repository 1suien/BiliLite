# 把 WebView 播放内核换成原生 ExoPlayer（方案）

## 结论

**可以换，而且对「起播慢 / 跳转卡 / 暂停后恢复」这几个老问题是最彻底的解法**。
代价是要在 Android 侧加一层原生播放器视图，并做「原生画面 + 网页界面」的叠加与通信；工作量与风险都比改 JS 播放器大一档。

## 为什么换了会好

| 问题 | 现在（WebView + MSE） | 换 ExoPlayer 后 |
| --- | --- | --- |
| 起播 | JS 拼 m4s、找 sidx、自造 MSE，首帧 1~16 秒 | 原生解封装 + 硬解，B 站 DASH（video+audio 两路）直接喂，首帧通常 <1 秒 |
| 跳转 | 自己算字节偏移（sidx/segment_base），有的视频没索引就退化 | ExoPlayer 的 Range 请求天然支持任意 seek，**不再需要「不支持定位」那套兜底** |
| 暂停/继续 | WebView 会被系统回收解码器，恢复要重新拉流 | 原生播放器暂停就是解码器暂停，恢复 0.1 秒，后台还能继续播 |
| 倍速/软硬解/字幕 | 受 WebView 限制 | 原生全支持（字幕轨、Flac、杜比等） |
| 稳定性 | 受 WebView MSE 与 Android 版本差异影响 | 由 ExoPlayer 统一处理 |

## 三个可选做法

### 方案 1：原生全屏播放页（推荐先做）
点击播放 → 打开一个原生 Activity（ExoPlayer + 自绘控制条：进度/倍速/清晰度/分P/字幕/PiP）；
退出返回网页播放页，位置同步。

- 改动：新增 `PlayerActivity`（约 500~700 行）+ 桥接方法 `openPlayer(urls, at, qn...)` + 网页入口切换；
- 风险：低（独立 Activity，不与 WebView 叠层）；
- 代价：播放时看不到网页里的「笔记条/评论/学习面板」；全屏本来就是「专注看视频」，可接受；
- 工期：1.5~2 天。

### 方案 2：原生画面嵌进网页（最接近 B 站体验）
WebView 背景透明，原生 `SurfaceView` 精确盖在网页播放区域的矩形上；触摸事件透传给 WebView，
网页的控制条/进度/笔记条/评论全部保留，只把「解码播放」交给 ExoPlayer。

- 改动：`PlayerPlugin`（create/load/play/pause/seek/rate/volume/setRect/destroy，约 700~900 行）+
  网页侧 `player.native` 适配层 + 滚动/旋转/主题变化时同步 rect + 事件回传（timeupdate/duration/buffered/error）；
- 风险：中高（叠层位置同步、触摸穿透、z-index、PiP、弹层遮挡）；
- 工期：3~4 天，且需要真机反复调。

### 方案 3：两套内核并存，设置里切换（灰度）
保留现在的 MSE 内核，设置里加「播放内核：自动 / 原生 / 网页」；原生不可用时自动回落。
先做方案 1 的 Activity 作为「原生」通道，稳定后再考虑方案 2。

- 优点：可回退、风险可控；
- 工期：方案 1 + 设置开关，2 天左右。

## 技术要点（三种做法共用）

1. **取流**：沿用现在 `playurl` 拿到的 DASH 视频/音频 URL（我们已经有），
   原生侧用两个 `ProgressiveMediaSource` + `MergingMediaSource` 合成播放；
   请求头带 `Referer: https://www.bilibili.com`、桌面 Chrome UA（B 站防盗链）。
2. **清晰度/分P**：切换时重新取 playurl 再 `load()`，位置从当前 `currentTime` 续；
   或先合成一份本地 MPD 走 `DashMediaSource`（能拿到原生 ABR 与更顺的切档，但要多写一层 MPD 生成）。
3. **进度/事件回传**：`timeupdate` 250ms 节流回 JS，驱动网页进度条、笔记时间、调试行、学习记录打点。
4. **后台/PiP**：原生播放器可配 `MediaSession`，后台音频与 PiP 都顺带解决。
5. **回退**：浏览器预览（mock）仍走 MSE；原生调用失败自动回落，保证预览环境能用。

## 建议

- 先做**方案 1（原生全屏播放页）+ 方案 3 的开关**：一周内能把「起播/跳转/暂停」三个痛点验证掉；
- 如果体验 OK、又想要「网页里的笔记条/评论边看边用」，再投方案 2 的叠层。

## 需要你确认

1. 播放时**能不能接受进入原生全屏页**（网页内容暂时不可见）？
2. 要做就按**方案 1 + 设置开关**先落地，还是直接上方案 2？
3. 清晰度/分P 切换保留在原生控制条里（推荐），还是仍从网页触发？

## 预期产物

- 新增：`app/android/app/src/main/java/com/bililite/app/PlayerActivity.java`、`PlayerPlugin.java`、`res/layout/activity_player.xml`；
- 改动：`MainActivity`（注册插件）、`src/bridge/*`（player 接口）、`views/VideoView.vue`（原生入口 + 状态同步）、`stores/settings.ts`（播放内核开关）；
- 依赖：`androidx.media3:media3-exoplayer:1.4.1`、`media3-ui`、`media3-exoplayer-dash`（版本号与 B 站 0.6.25 用的 Media3 1.4.1 对齐）。

## 后续（0.4.111）

已落地为**方案 1 + 3 的组合（不嵌入）**：0.4.72 的原生全屏页 `PlayerActivity` 升级为默认播放内核——进播放页自动弹出原生全屏页（从上次位置续播、带备份线路 fallback、失败回传网页），返回后网页停在返回位置、点 ▶ 用网页播放器接管；设置 → 播放 → 「播放内核」可切「仅网页播放器」。方案 2（原生画面嵌回网页）仍未做，详见 [141-原生ExoPlayer默认播放内核.md](141-原生ExoPlayer默认播放内核.md)。


## 后续（0.4.112）

用户反馈 0.4.111「不行跟他的不一样」后，改为**嵌入式原生 ExoPlayer**：WebView 透明 + 原生 TextureView 垫在网页播放区下，网页控制条/字幕/笔记/分P/简介保留、不再自动弹全屏页；设置 → 播放 → 「播放内核」可切「仅网页播放器」；原生失败自动回退网页播放器。详见 [142-嵌入式原生ExoPlayer.md](142-嵌入式原生ExoPlayer.md)。

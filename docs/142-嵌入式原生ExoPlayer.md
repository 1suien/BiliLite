# 142 嵌入式原生 ExoPlayer（本机构建 0.4.112）

> 2026-12-15，本机构建。用户反馈 0.4.111「**不行跟他的不一样**」：0.4.111 进播放页会**自动跳到全屏原生播放页**，而「别人家的软件」是**视频嵌在页面里播**（网页控制条、右侧简介/分P、下面的笔记条都在）。这一版把原生 ExoPlayer 画面**嵌进网页播放区**（不再跳全屏页），保留网页控制条 / 字幕 / 笔记 / 分P / 简介；原生加载失败自动回退网页播放器。

## 一、用户选择

| 问题 | 选项 | 用户选择 |
|---|---|---|
| 「不一样」指哪块 | ①视频要嵌在页面里播，不要跳全屏原生页（推荐） ②别的功能不一样 | **①嵌在页面里播** |
| 0.4.112 做法 | ①直接做嵌入式原生播放器（推荐） ②先退回 0.4.110 网页播放器 | **①直接做嵌入式原生播放器** |

## 二、方案：WebView 透明 + 原生 TextureView 垫在播放区下面

- 原生侧不再用 `Activity` 全屏页，而是在 **WebView 的父布局（`CoordinatorLayout`）里、WebView 之下**加入一个 `PlayerView`（`surface_type=texture_view`），位置/大小由网页按播放区 `getBoundingClientRect()` × `density` 同步。
- 网页把 `<html>` 加 `native-video-on` 类：`html / body / .player-wrap / .player-stage` 背景透明（`player-stage video` 隐藏），WebView 透明区域就露出下面的原生画面；原生容器背景用页面 `body` 的 `--bg` 颜色（`bg` 参数）顶替。
- 网页控制条（播放/暂停/进度条/倍速/清晰度/分P/全屏/小窗）、字幕、笔记条、简介、相关推荐、续播提示全部保留在 Web 层，通过 `embedPlay/embedPause/embedSeek/embedSetRate/embedSetVolume/embedSetMuted/embedGetState` 控制原生 ExoPlayer。
- 什么时候用原生：「设置 → 播放 → 播放内核」= `自动（原生优先）`（默认，安卓生效）/ `仅网页播放器`；浏览器（mock）没有该插件时自动走网页播放器。
- 原生 `embedStart` 失败 / `embedGetState` 报错（排除所有线路后）→ 网页 `fallbackNativeToWeb`：toast「原生播放失败，改用网页播放：原因」+ 从当前进度回落网页播放器。
- 0.4.111 的手动「原生播放」按钮保留（仍可全屏打开 `PlayerActivity`，方便需要全屏时用）；全屏页带线路列表、出错自动换下一条的逻辑不变。

## 三、改动清单

### 原生 `app/android/app/src/main/java/com/bililite/app/PlayerPlugin.java`

新增 `@PluginMethod`：`embedStart`、`embedSetRect`、`embedPlay`、`embedPause`、`embedSeek`、`embedSetRate`、`embedSetVolume`、`embedSetMuted`、`embedGetState`、`embedStop`。

- 字段：`embedPlayer`、`embedView`、`embedParent`、`embedParentBg`、`embedHttp`（带 `Referer: https://www.bilibili.com/` + 桌面 Chrome 126 UA）、`embedVideos/embedAudios`、`embedVi/embedAi`、`embedError`、`embedRate/embedVolume/embedMuted`。
- `makeEmbedState()` → `{ ok, position, duration, buffered, isPlaying, playWhenReady, ended, error }`（毫秒转秒）。
- `applyEmbedRect(rect)`：`x/y/w/h`（CSS px）× `density` → `LayoutParams.width/height` + `setX/setY`。
- `applyEmbedSource(at)`：`ProgressiveMediaSource.Factory(embedHttp)` 建视频（+ `MergingMediaSource` 合并音频）→ `setMediaSource` → 倍速 → 音量 → `seekTo(at*1000)` → `setPlayWhenReady(true)` → `prepare()`。
- `embedOnError()`：先换下一条视频线路，再换音频线路，都失败记 `embedError` 交给网页回落。
- `embedStart` 里：先 `embedStopInternal()`；把 `getBridge().getWebView()` 的父 `ViewGroup` 记下、设底色为 `bg`、WebView 设透明；`LayoutInflater` 充 `R.layout.view_native_stage` 得 TextureView 版 `PlayerView`（`use_controller=false`、`resize_mode=fit`、`shutter_background_color=transparent`）；`embedParent.addView(pv, 0, …)`（**WebView 之下**）；建 `ExoPlayer` + 监听。
- `embedPlay` 遇到 `STATE_ENDED` 先从 0 播；`embedStopInternal` 释放并移除 View、恢复 WebView/父布局原背景；`handleOnDestroy` 调 `embedStopInternal`。
- 注意（编译踩坑）：`JSObject.getDouble` 不存在 → 用 `optDouble("x", 0d)`；`PlayerView.SURFACE_TYPE_TEXTURE_VIEW` 与 `setSurfaceType` **不是公开 API** → TextureView 只能用 XML 属性。

### 新布局 `app/android/app/src/main/res/layout/view_native_stage.xml`

`androidx.media3.ui.PlayerView`，`app:use_controller="false"`、`app:resize_mode="fit"`、`app:shutter_background_color="@android:color/transparent"`、`app:surface_type="texture_view"`、`android:background="@android:color/transparent"`。

### Web `app/src/plugins/nativePlayer.ts`

- 新增 `NativeEmbedRect { x, y, w, h }`、`NativeEmbedStartOptions`、`NativeEmbedState`；
- `NativePlayerApi` = `open()` + 可选 `embedStart / embedSetRect / embedPlay / embedPause / embedSeek / embedSetRate / embedSetVolume / embedSetMuted / embedGetState / embedStop`；
- `nativePlayer()` 检测 mock 的 `open` **或** `embedStart`（Playwright 可注入 `window.__mockNativePlayer`）。

### 新适配器 `app/src/plugins/nativeStagePlayer.ts`

实现 `DashPlayer` 接口（所以 `VideoView` 里绝大多数逻辑不用分叉）：

- `pickNativeSources(playurl)`：选 AVC 优先、按当前/默认 qn 匹配的视频轨 + 带宽最高音频轨，主线路 + `backup/backupUrl` 备份列表；没有 `videos` 时回退 `url`（直链）。
- `load()` → `embedStart({ videoUrl, videoUrls, audioUrl, audioUrls, at, rate, volume, muted, autoplay, rect, bg })`；
- 每 250ms 轮询 `embedGetState()` → `onTime / onDuration / onBuffer / onState('playing'|'waiting'|'paused') / onEnded / onError`；
- `play / pause / seek / requestSeek / setVolume / setMuted / setRate` → 对应 `embed*`；`destroy()` → 清定时器/监听 + `embedStop()`；`pausedNow` getter 给 `mediaPaused()` 用；
- 位置同步：`scroll`（捕获）/ `resize` / `ResizeObserver(stage)` → rAF 节流 `embedSetRect(rect)`。

### `app/src/views/VideoView.vue`

- 删掉 0.4.111 的 `nativeAutoDone / openNativeAuto / applyNativeReturn` 自动全屏逻辑；新增 `nativeActive`、`nativeEmbedFailed`、`fallbackNativeToWeb()`、`startNativeEmbedded(start)`、`playerHooks()`（原内联 hooks 抽出，供 web 与原生适配器共用）。
- `loadPlayurl`：`const start = startTime()` 之后 → 若 `!manual && nativeAvailable && playerEngine !== 'web' && !nativeEmbedFailed` → `startNativeEmbedded(start)`；成功就 return（不再建 web `createDashPlayer`），失败置 `nativeEmbedFailed=true` 继续原 web 流程。
- `togglePlay / seekBy / selectQuality / requestSeekTo / restartFromTop / applyRate / startTimers / saveProgressNow / updateBuffered / playAt / mediaPaused / mediaPlaying` 全部按 `nativeActive` 分流：原生模式下走适配器（`player.play()/pause()/requestSeek()/load()`），时间/进度/续播/落库继续走同一套逻辑。
- 离开播放页 `destroyPlayer()` 调适配器 `destroy()` → `embedStop()`，并移除 `native-video-on`；切后台/关闭页的 `saveProgressNow()` 照旧落库（用 `playAt()`）。
- 清晰度 chip 在原生模式下也生效：`selectQuality` → `player.load(data)` → 适配器用新 qn 重新 `embedStart(at≈当前位置)`。
- 「原生播放」按钮保留（手动全屏 `PlayerActivity`）。

### `app/src/styles/global.css`

```css
html.native-video-on, html.native-video-on body { background: transparent; }
html.native-video-on .player-wrap, html.native-video-on .player-stage { background: transparent; border-color: transparent; }
html.native-video-on .player-stage video { visibility: hidden; }
```

### `app/src/views/SettingsView.vue`

「播放内核」的 hint 改成 0.4.112 说明（自动=把原生 ExoPlayer 嵌进播放区，网页提供控制条/字幕/笔记/分P/简介；失败自动回退网页播放器；选「仅网页播放器」不用原生内核；「原生播放」按钮仍可全屏）。

## 四、验收

### 新脚本 `tools/browser/check-embedded112.mjs`（端口 4248，**27/27 通过**）

用 `addInitScript` 注入 `window.__mockNativePlayer`（`embedStart/embedSetRect/embedPlay/embedPause/embedSeek/embedSetRate/embedSetVolume/embedSetMuted/embedGetState/embedStop/open`，模拟位置推进 + 记录每次调用），事件驱动验证：

- 设置「播放内核」两 chip 默认自动、说明含「嵌进播放区」；
- 进视频页：`embedStart` 调 1 次、**不调全屏 `open`**、参数含主线路+线路列表+`at=0`+播放区矩形（970×546）+`bg`；`html.native-video-on` 生效、`.player-stage` 背景透明、网页 `<video>` 隐藏且未装载；
- 时间显示随原生播放前进（2s → 4s）；点暂停 → `embedPause` 且时间停住；点播放 → `embedPlay` 且继续走；
- 拖动进度条 60% → `embedSeek(≈196.2)`，时间跟随；切 2 倍速 → `embedSetRate(2)` 且按钮显示 2x；
- 滚动后 `embedSetRect` 更新（y 跟随播放区）；切清晰度 → 重新 `embedStart`（at≈当前进度）；
- 离开 → `embedStop` + 去掉 `native-video-on` + 进度落库（198.25s）；从「继续学习」回来 → `embedStart(at≈198.25)` + 续播提示「已从上次看到 3:18 继续播放」；
- 设置切「仅网页播放器」→ 不调 `embed*`、网页播放器正常播；原生 `embedStart` 抛错 → toast「原生播放失败，改用网页播放：模拟失败」+ 回落网页播放器播放；无真实 console 错误。

截图：`reference/screenshots/嵌入式原生播放-页面内.png`、`嵌入式原生播放-续播提示.png`、`嵌入式原生播放-失败回落网页.png`、`设置-播放内核-嵌入版.png`。

### 回归（全部通过）

check-play99 8/8、check-resume107 17/17、check-learn108 23/23、check-learn109 21/21、check-nohome 10/10、check-local19 13/13、check-notesfold 19/19、check-notespage 24/24、check-countup 35/35、check-sidepomo 19/19、check-update 17/17、check-login98 15/15、check-noach 13/13、check-backup 55/55。（`check-native111.mjs` 属 0.4.111 全屏方案，已删除。）

## 五、产物

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.112-debug.apk` |
| 大小 | 7,653,084 B |
| sha256 | `f762bab0f55b98136a4f344fcb085629b248da674350ae5ac0f34250e42c6322` |
| 包名 / 版本 | `com.bililite.app` / versionCode **116** / versionName **0.4.112** |
| 构建 | `clean assembleDebug` 1m09s；二次 clean 30s，**同一 sha256** |
| 签名 | debug（v1 + v2）；`zipalign -c -p 4` 通过 |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.112-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |
| Release | `https://github.com/1suien/BiliLite/releases/tag/v0.4.112-restore` |

包内校验：版本串只有 `0.4.112`；`SettingsView-*.js` 含「播放内核」；`VideoView-*.js` 含「native-video-on」「原生播放失败，改用网页播放」；`classes4.dex` 含 `embedStart`×2、`embedGetState`×2、`NativePlayer`×1、`view_native_stage` 布局。

## 六、升级 / 使用

- 直接覆盖安装 0.4.4–0.4.111 的构建（数据保留）；安卓上进任意视频页即用原生 ExoPlayer 在播放区里播（画面在原生层，控制条/笔记/分P/简介照旧）。
- 想完全回到老网页播放器：设置 → 播放 → 播放内核 → `仅网页播放器`。
- 需要全屏原生页时仍可点操作行里的「原生播放」按钮（或在网页播放器里点全屏按钮）。

## 七、限制

- **真机未验证**：透明 WebView + TextureView 叠层的对齐/滚动同步/打孔、原生解码起播、页面切后台等只能在真机上确认；无设备/无模拟器环境下只做了编译 + mock 验证。若真机上出现黑屏/错位：先切回「仅网页播放器」；把现象告我。
- 原生模式下 `videoEl` 是隐藏的，0.4.99/100 的「卡顿自动降档」依赖 `videoEl` 事件，**在原生播放时不生效**；可在页面清晰度 chip 手动切（`selectQuality` 会重开原生流）。
- 原生模式下「小窗」仍会从 `current` 取进度并接着用网页播放器播（原生层会先 `embedStop`）。
- 备份线路 fallback 逻辑（`embedOnError`）未真机验证；全失败会回退网页播放器并 toast 原因。
- 原生层画面内不显示网页字幕层；字幕在网页播放器里有，原生模式下暂不显示。
- 其它历史限制见各 docs（登录态/本地视频文件本体不在备份里等）。

## 八、复现命令

```bash
cd app && npx vue-tsc --noEmit && npm run build
NODE_OPTIONS="--require /tmp/patch-userinfo.cjs" npx cap sync android   # 在 app/ 目录下跑
node tools/browser/check-embedded112.mjs                                 # 27/27
# 打包（见 docs/09，aapt2 用 /opt/toolchain/aapt2-bin/aapt2）
cd app/android && JAVA_HOME=/opt/toolchain/jdk17 PATH=/opt/toolchain/jdk17/bin:/opt/toolchain/usr/bin:$PATH \
  GRADLE_USER_HOME=/tmp/gradle-home ./gradlew clean assembleDebug \
  -Pandroid.aapt2FromMavenOverride=/opt/toolchain/aapt2-bin/aapt2 \
  -Dorg.gradle.jvmargs="-Xmx1000m -XX:MaxMetaspaceSize=320m" --max-workers=2 --offline
```


## 九、后续（0.4.113）

用户反馈「背景是黑的」：`native-video-on` 让 body 透明之后，`pageBg()` 读到的是 `rgba(0, 0, 0, 0)` 被解析成 `#000000` 传给原生容器，页面四周（侧栏外、右边缘、顶部）露出黑底。0.4.113 把底色改成主题变量 `--bg`（深色 `#0a0a0b` / 浅色 `#f6f6f7`），并在加透明类之前先量好传进适配器；`check-embedded112` 扩到 30/30（新增深色/浅色底色断言）。详见 [143-修复嵌入式播放背景变黑.md](143-修复嵌入式播放背景变黑.md)。

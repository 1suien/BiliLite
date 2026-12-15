# 141 原生 ExoPlayer 作为默认播放内核（本机构建 0.4.111）

## 用户要求与选择

- 用户 m08631：「别人的播放视频读取视频很快退出视频再次观看进度会继续，为什么我的从B站拿视频很难。先方案」。
- 我对比了用户给的 `base.apk`（别人的软件 = `com.bililite.app` 0.6.31，原生 Kotlin + Jetpack Compose + Media3/ExoPlayer 1.4.1：原生播放器 + 原生 HTTP 头 + durl 渐进流回退 + 离线缓存 + 历史续播），说明我们的慢在「WebView + 自研 JS DASH/MSE 播放器」。
- 用户 m08783「可以用别人的的方式吗」→ 给出两档：A 不换播放器只做加速包；B 完全照它的方式换原生 ExoPlayer 播放器。**用户选：直接上原生 ExoPlayer**（「完全照它的方式换播放内核，最像它但工期长、需重做播放器交互」）。
- 因此 0.4.111 把**安卓原生 ExoPlayer（Media3）作为默认播放内核**。

## 架构决定：不嵌入，用「原生全屏页自动打开」

`docs/96-换原生ExoPlayer方案.md` 里方案 2 是「原生画面嵌进网页（WebView 透明 + SurfaceView 盖在播放区域 + 触摸透传）」，风险中高（叠层位置/透明/滚动同步/弹层遮挡，而且我们**没有真机/模拟器可以反复调**：`/dev/kvm` 不存在、SDK 里没有 emulator，一旦黑屏用户没法用）。

所以采用**方案 1 + 3 的组合**：
- 复用 0.4.72 就有的原生全屏页 `PlayerActivity`（ExoPlayer + 自绘返回/标题/播放暂停/进度条/倍速）作为「原生内核」；
- 进播放页拿到 `playurl` 后**自动打开原生全屏页**（从上次位置续播），原生页就是纯 ExoPlayer 原生播放，起播快、拖动准、不经过 MSE 探针；
- 退出原生页回到网页播放页：停在返回位置，「点 ▶ 继续播放」才装载网页播放器（从返回位置继续），笔记本 / 分P / 简介 / 相关推荐 / 字幕都在网页里；
- 设置 → 播放 → 新增「播放内核」：`自动（原生优先）`（默认）/ `仅网页播放器`（不自动弹原生页，保留小窗、字幕、页面内切清晰度等全部网页功能）；操作行原来的「原生播放」按钮保留（手动打开原生页）；原生页出错/打不开时自动回落到网页播放器并弹出错误原因。

## 改动清单

### 原生侧（`app/android/app/src/main/java/com/bililite/app/`）

- `PlayerActivity.java`
  - 新增 extras：`EXTRA_VIDEO_LIST = "videoUrls"`、`EXTRA_AUDIO_LIST = "audioUrls"`、`EXTRA_ERROR = "error"`；
  - 线路列表：主线路 + 备份线路（`videoUrls` / `audioUrls` 两个 `ArrayList<String>`，都为空时退回旧的单个 `videoUrl` / `audioUrl`）；`buildSource()` 按当前 `vi` / `ai` 的地址建 `ProgressiveMediaSource` / `MergingMediaSource`；`applySource(at)` 换源并从 `at` 秒继续；
  - **失败自动换线路**：`onPlayerError` 先试下一条视频线路（`vi++`）、再试下一条音频线路（`ai++`）；全部失败才 toast「播放出错：…」并在 0.9s 后 `finishWithPosition()`；
  - `finishWithPosition()` 除 `RESULT_POSITION` 外回传 `EXTRA_ERROR`（播放失败原因）。
- `PlayerPlugin.java`
  - `open()` 把 JS 传的 `videoUrls` / `audioUrls` 数组写进 intent（`putStringArrayListExtra`，空时回退 `videoUrl` / `audioUrl`）；
  - `openResult()` 返回 `{ position, error }`（`error` 空串 = 正常退出/播放过）。

### Web 侧

- `app/src/plugins/nativePlayer.ts`
  - `OpenNativePlayerOptions` 加 `videoUrls?: string[]`、`audioUrls?: string[]`；`OpenNativePlayerResult` 加 `error?: string`；
  - `nativePlayer()` 除 `Capacitor.isNativePlatform()` 外，浏览器测试可注入 `window.__mockNativePlayer` 模拟原生插件（`check-native111.mjs` 用）。
- `app/src/views/VideoView.vue`
  - `nativeSourceAll()`：从 `playurl.videos/audios` 挑 AVC 优先、按 `trackQuality || quality` 选视频轨 + 最高带宽音频轨，返回主线路 + `backup/backupUrl` 的线路列表；`nativeSource()` 复用它；
  - `nativeAutoDone` + `playAt()`（网页在播读 `<video>`、原生返回后读 `current`）、`applyNativeReturn(pos, error, wasPlaying)`（错误 → toast 并返回 false；位置 > 0.5s → `resumeOverride = pos`、`current = pos`、`lastSavedAt = pos`、进度落库 `learn.save(...seconds: pos...)`、状态「已从原生播放返回（m:ss），点 ▶ 继续播放」）；
  - `openNativeAuto(start)`：`document.hidden` 时不弹；调 `nat.open({ videoUrl, videoUrls, audioUrl, audioUrls, title, at: start, rate })`，成功返回 true（跳过网页播放器装载），失败/异常返回 false（继续走网页播放）；
  - `loadPlayurl()`：`nextTick` 后 `const start = startTime()`，`if (!manual && nativeAvailable && (playerEngine || 'auto') !== 'web' && !nativeAutoDone)` 先试 `openNativeAuto(start)`；
  - `openNativePlayer()`（手动「原生播放」按钮）：传线路列表、处理 `res.error`、返回后同步 `resumeOverride/current/进度`，网页在播时 `requestSeekTo(pos)`；
  - `togglePlay()`：原生返回后网页还没有播放器时，点 ▶ 触发 `loadPlayurl(true)` 装载网页播放器（从返回位置继续，不再自动弹原生）；
  - `requestSeekTo()` / `seekBy()` / 画面手势 / 双击快进 / `saveNote()` 改用 `playAt()`；`selectQuality()` 在原生返回后（无网页播放器）提示「原生播放器用默认清晰度（设置 → 播放里改），点 ▶ 用网页播放器后可在这里切」；`restartFromTop()` 清 `resumeOverride`；
  - 原生返回提示用 `player-msg-soft`（`.player-msg` 变体：无转圈、背景透明、**`pointer-events: none`**，不挡控制条点击）——之前 `.player-msg` 铺满舞台会挡住播放按钮，测试里直接暴露了这个问题；
  - `app/src/styles/global.css`：加 `.player-msg-soft`。
- 设置
  - `app/src/types.ts` Settings 加 `playerEngine?: 'auto' | 'web'`；`app/src/stores/settings.ts` 默认 `playerEngine: 'auto'`（默认值也保证老用户升级后直接走原生）；
  - `app/src/views/SettingsView.vue` 播放区新增「播放内核」（`data-player-engine` 两个 chip：自动（原生优先）/ 仅网页播放器）+ 说明；`resetSettings` 也重置为 `auto`。

## 验收

- 新验收脚本 `tools/browser/check-native111.mjs`（端口 4248，`CHECK_NATIVE111_OUT`）**21/21 通过**（用 `addInitScript` 注入 `window.__mockNativePlayer` 模拟安卓原生插件 + 20s webm 顶替 mock:// 播放地址）：
  1. 设置 → 播放有「播放内核」两项，默认选中「自动（原生优先）」；
  2. 进播放页自动调用一次原生播放器，参数含主线路、线路列表、`at=0`、标题、`rate=1`；
  3. 原生返回后提示「已从原生播放返回（0:03），点 ▶ 继续播放」，且此期间网页 `<video>` 未装载（无 src、暂停）；
  4. 返回位置（3.00s）写进本地数据库；
  5. 点 ▶ 后网页播放器接管并从返回位置继续播（3.71s 起），不再弹原生；
  6. 离开播放页时进度落库（7.18s / 离开 7.05s）；
  7. 从「继续学习」再进同一视频：原生以 `at=7.28` 自动打开，返回提示「已从原生播放返回（0:10），点 ▶ 继续播放」；
  8. 设置切「仅网页播放器」后：进播放页不调用原生，网页播放器正常播；
  9. 操作行「原生播放」按钮（先点开折叠的标题栏）手动调原生：传入当前位置 12.27s，返回后网页位置同步到 15.27s；
  10. 原生返回 `error`（模拟失败）：弹出「原生播放失败，改用网页播放：模拟失败」，自动回落网页播放器并正常播放；
  11. 无真实 console 错误。
- 回归（本版改动涉及播放链路）：check-play99 8/8、check-resume107 17/17、check-learn108 23/23、check-learn109 21/21、check-nohome 10/10、check-local19 13/13、check-notesfold 19/19、check-notespage 24/24、check-countup 35/35、check-sidepomo 19/19、check-update 17/17、check-login98 15/15、check-noach 13/13、check-backup 55/55 → 见构建记录（本文件“产物”一节）。
- 原生侧只能编译验证（本沙箱没有真机/模拟器/`/dev/kvm`）：`clean assembleDebug` 通过（302 tasks），`classes*.dex` 里有 `NativePlayer` 与 `videoUrls`；`PlayerActivity` / `PlayerPlugin` 的新增逻辑靠代码评审 + APK 反查字符串确认。

## 产物

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.111-debug.apk` |
| 大小 | 7,643,686 B |
| sha256 | `ad49a4dc2b9f64e7ac16e16190cc122049de356f7b0177cc07eee9db735a7077` |
| 包名 / 版本 | `com.bililite.app` / versionCode **115** / versionName **0.4.111** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 45s；二次 clean 40s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.111-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |
| Release | `https://github.com/1suien/BiliLite/releases/tag/v0.4.111-restore` |

## 升级 / 使用

- 直接覆盖安装 0.4.4–0.4.110 的构建，数据保留；安装后进任意视频页即走原生 ExoPlayer 全屏播放，退出（返回键）回到网页播放页，点 ▶ 继续用网页播放器接着看。
- 想完全保留网页播放器（小窗、字幕、页面内切清晰度）：设置 → 播放 → 播放内核 → `仅网页播放器`。
- 老用户升级后默认 `auto`，不需要手动打开。

## 限制

- 原生全屏页只有：返回、播放/暂停、进度条拖动、倍速（1 → 1.25 → 1.5 → 2 → 0.75 循环）；**清晰度 / 分P / 字幕 / 弹幕 / 小窗 / 笔记** 都在网页播放器里——离开原生页后用网页播放器才有这些；原生页清晰度跟随「设置 → 播放 → 默认清晰度」。
- 原生页返回后网页停在返回位置（不会自动续播，要点 ▶ 才装载网页播放器）；手机系统返回键直接退出原生页。
- 网页播放器里手动点「原生播放」时：返回后网页停在原生返回位置并保持暂停（点 ▶ 继续）。
- 备份线路 fallback 的逻辑（`PlayerActivity`）无真机验证，只能保证编译通过 + 错误回传路径逻辑；用户如遇到某些 CDN 线路 403，原生页应自动换下一条，都失败会回落到网页播放器并提示「原生播放失败，改用网页播放：…」。
- 真机没有自动化测试，只能请用户实测：自动弹原生页、原生播放流畅度/起播速度、返回位置、关闭原生回网页播放、切「仅网页播放器」。
- 中文/日文等字幕仍只在网页播放器里显示；原生 ExoPlayer 不显示网页字幕层。


## 后续（0.4.112）

用户反馈 **「不行跟他的不一样」**：0.4.111 的「自动跳全屏原生页」与别人家软件（页面内原生播放）不同。0.4.112 改为**嵌入式原生 ExoPlayer**：WebView 透明 + 原生 TextureView `PlayerView` 垫在网页播放区下面，网页控制条/字幕/笔记/分P/简介保留；不再自动跳全屏页。本 0.4.111 的全屏 `PlayerActivity` 与「原生播放」按钮保留（手动全屏用），线路 fallback/错误回传逻辑继续复用。详见 [142-嵌入式原生ExoPlayer.md](142-嵌入式原生ExoPlayer.md)。

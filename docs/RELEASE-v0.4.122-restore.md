# BiliLite 0.4.122（本机构建）—— 还原工程 + 可安装 APK

> 基于官方 **BiliLite 0.4.4** Android APK 的逐函数重写工程（Vue 3 + TypeScript + Capacitor），原生层保持官方 Gradle 工程结构。本仓库里的 APK 由本机工具链实际构建、与源码一一对应。

## 这一版：修复「播完/切下一分P 跳到上一分P 位置」

**用户反馈**（录屏 + 原话）：视频播放完，下一个视频会跳到上一个视频的时长/位置。

**根因**：换分P 时 `selectPage()` 先把 `pageIndex` 改成新 P，再 `router.replace`（`App.vue` 的 `:key` 是 `route.fullPath`，换 query 会整页重建）。旧实例随后卸载 → `onBeforeUnmount → flushProgress → saveProgressNow`，此时 `cid` 已是**新 P 的**，而 `currentTime/duration` 还是**旧 P 的** → 把「新 P 记录 = 上一 P 位置/上一 P 时长」写进数据库；新实例 `startTime()` 读到这条脏记录 → 下一 P 从上一 P 的位置起播并弹「已从上次看到 … 继续播放」。旧实例还会继续跑 `loadPlayurl/loadNotes`（视频元素已销毁），继续写垃圾记录。

**0.4.122 的修法（web 层一处）**：

1. `selectPage` 只保留「把上一P 进度记到上一P 自己头上」→ 改 `pageIndex` → `router.replace`；不再在旧实例里 `await loadPlayurl()/loadNotes()`（新 P 的加载由重建后的新实例负责，本来就是它在加载）。
2. 新增 `loadedCid`（本实例实际加载的分P cid）：`loadAll()` 确定分P 后赋值；`saveProgressNow()` 仅在 `loadedCid === 当前 cid` 时才落库——cid 变了宁可不写也不写错。
3. **旧脏记录自愈**：`startTime()` 读到 `saved.seconds` 超过本 P 时长 5 秒以上（且 > 时长 90%）时视为脏记录 → 从 0 起播、不弹续播提示；`loadAll()` 末尾的元数据保存把 `duration` 修回本 P 时长，`saveProgressNow()` 把 `seconds` 写回真实位置。
4. `saveProgressNow()` 的 `completed` 按 `total = duration.value || 本P 时长` 判断，避免 0 时长把「已完成」误清。

## 之前版本的定制（最近几版）

| 版本 | 内容 |
| --- | --- |
| 0.4.121 | 侧栏番茄钟只留卡片一个按钮：开始专注 ↔ 结束专注（结束需确认）/ 跳过休息，删掉展开面板重复按钮 |
| 0.4.120 | 侧栏番茄钟卡片按钮「开始」→「开始专注」 |
| 0.4.119 | 更新提示从底部条改成居中弹窗（版本/大小/更新内容/下载并安装/稍后/忽略此版本 + 进度条 + 失败提示） |
| 0.4.118 | 修复 WPS「用其他应用打开」选 BiliLite 没反应（先复制再判断 + 放宽 intent + onResume 补通知 + 失败提示） |
| 0.4.117 | 「继续学习」同一合集只留最近一次有进度的分P |
| 0.4.116 | 修复「继续学习」记录莫名消失（不再按 bvid 去重丢弃、不再截 6 条） |
| 0.4.115 | 彻底删除视频页评论区；名句 111 → 5000 句（原 111 句保留，新增来自 m-ric MIT 数据集、机器翻译） |
| 0.4.114 | 删除学习页「继续学习」后的说明文字与侧栏番茄钟展开面板底部小字 |
| 0.4.113 | 修复嵌入式原生播放背景变黑（取主题 `--bg` 而非被透明覆盖后的 body 背景） |
| 0.4.112 | 嵌入式原生 ExoPlayer（默认内嵌播放、失败回落网页、设置可切仅网页） |
| 0.4.111 | 原生 ExoPlayer 全屏播放内核 + 备份线路自动切换 + 设置「播放内核」 |
| 0.4.110 | 修复「点继续播放一直加载」（MSE 续播 seek 夹进缓冲区间 + segmentBase 快路径 + 卡住兜底） |
| 0.4.109 | 学习页专注目标与专注记录并排两栏 |
| 0.4.108 | 继续学习卡片加删除按钮 + 学习页精简 |
| 0.4.107 | 退出续播：进度更勤落库、再次进入自动续播并提示「已从上次看到 … 继续播放 / 从头播放」、学习页「继续学习」横排、设置「退出播放页缩成小圆」 |
| 0.4.5–0.4.106 | 笔记按分P独立、备份导入、小窗圆形气泡、离开自动暂停、删首页、删自带专注目标、多提醒/打卡心得、系统通知、本地导入、WPS 分享兜底、BV 下载、侧栏番茄钟、正计时、删成就、删课表、更新、扫码登录、播放卡顿系列、分P 折叠、全部数据备份等 |

更早的发布记录见 [docs/09](../docs/09-生成可安装APK.md)。

## 资产

| 文件 | 大小 | sha256 | versionCode |
| --- | --- | --- | --- |
| `BiliLite-0.4.122-debug.apk` | 8,179,242 B | `cf99504ad6cb4ecd076fe19924a1cbdaa331df5b71a66455e587d95345994062` | 126 / 0.4.122 |

- debug 签名（v1 + v2），minSdk 22 / targetSdk 34 / compileSdk 34，包名 `com.bililite.app`；
- 两次 `clean assembleDebug`（1m33s / 47s）同 sha；`aapt2 dump badging` versionCode 126 / versionName 0.4.122；`apksigner` v1/v2 true；`zipalign -c -p 4` 通过；
- 本工程历次 APK 同一 debug 签名，可直接覆盖安装；若之前装的是官方或别的签名包，需先卸载（会清数据，建议先「设置 → 数据」导出 JSON 备份）。

## 安装与升级

1. 已在 0.4.115–0.4.121 上：应用内更新弹窗会提示新版本（下载并安装），或设置 → 关于 → 软件更新 →「检查更新」；
2. 也可在浏览器打开 `http://127.0.0.1:3080/dl/BiliLite-latest.apk`（或本站点下的 `BiliLite-0.4.122-debug.apk`），用系统浏览器下载后点安装；
3. Release 页：`https://github.com/1suien/BiliLite/releases/tag/v0.4.122-restore`（资产 `BiliLite-0.4.122-debug.apk`，sha256 与本地一致）；
4. `adb install -r BiliLite-0.4.122-debug.apk`；`INSTALL_FAILED_UPDATE_INCOMPATIBLE` 时先 `adb uninstall com.bililite.app`（会清数据，先导出备份）。

## 校验

```bash
sha256sum BiliLite-0.4.122-debug.apk
# cf99504ad6cb4ecd076fe19924a1cbdaa331df5b71a66455e587d95345994062
aapt2 dump badging BiliLite-0.4.122-debug.apk | head -1
# package: name='com.bililite.app' versionCode='126' versionName='0.4.122' ...
```

## 验证

- `check-nextpart.mjs` **17/17**（手动换 P2 从 0 起播/无续播提示/P1 进度保留/P2 没被写脏；自动下一 P 同理 + P2 记已完成；旧脏记录自愈；无 console error）
- 回归：check-play99 8/8、check-resume107 17/17、check-continue 21/21、check-learn108 23/23、check-learn109 21/21、check-embedded112 30/30、check-nohome 10/10、check-local19 13/13、check-notesfold 19/19、check-notespage 24/24、check-countup 36/36、check-sidepomo 24/24、check-update 32/32、check-login98 15/15、check-noach 13/13、check-backup 55/55、check-quote 19/19、check-nocomment 14/14、check-share 14/14、test-quotes 19/19、test-update-parse 31/31
- `npx vue-tsc --noEmit` 0 错、`npm run build` ✓

## 已知限制

- 换分P 仍沿用「同路由换 query → 整页重建 → 新实例加载」的既有机制，切分P 时会有页面骨架短暂重现（不是这次引入的）。
- 旧脏记录自愈仅针对「seconds 超过本P 时长 5 秒以上且 > 时长 90%」的记录；**分P 时长差异大于 5 秒且脏位置仍落在本P 合法范围内**的极端情况不会被识别（按正常进度处理）。
- 原生全屏/嵌入式 ExoPlayer 播放器路径共用同一套进度逻辑，修复一并生效；真机仍建议实际验证「播完自动进下一P 从 0 开始」「分P 列表切换后无续播提示」。
- 本版仅 web 层 `VideoView.vue` 改动，原生侧一行未改。

## 免责声明

本软件仅供个人学习用途，不提供任何下载、破解或绕过大会员能力；所有视频、音频均直接来自 B 站官方接口，版权归原作者所有。登录凭证（Cookie）用系统 DPAPI 加密后保存在本机，不会上传到任何第三方服务器。

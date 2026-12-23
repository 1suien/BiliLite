# BiliLite 0.4.118（本机构建）· Release 说明

> 仓库：`1suien/BiliLite` 分支 `restore/android-0.4.3`
> 上一版：`v0.4.117-restore`（继续学习一个合集只留最近一次）

## 这一版修什么

**修复「WPS 网盘视频 → 用其他应用打开 → 选 BiliLite → 没反应」**：

- 分享导入改成 **先复制再判断**：WPS 云盘给的文件常取不到 mime、没有扩展名，旧逻辑会直接跳过；现在先复制到 App 私有目录（临时 `.part`），再按 URI mime → 扩展名 → intent mime → 文件头依次判断是否音视频，并**自动补全扩展名**（如 `.mp4`），所以播放器能认出来。
- 收分享判断放宽：`MainActivity.captureSharedIntent` 不再只认 `ACTION_SEND/SEND_MULTIPLE/VIEW`——带 `data` / `clipData` / `EXTRA_STREAM` 且不是 `ACTION_MAIN` 就收。
- 小窗/分屏兜底：`onResume` 若有未取走的分享 intent 会再通知一次页面 `localShare`（窗口一直「可见」时 `visibilitychange` 不触发）。
- **不再静默失败**：没导入成功时页面会弹提示——
  - `收到分享但读不出来：L011 练习.mp4：读不到文件（App 没有把文件读取权限给 BiliLite）`
  - `收到分享的文件不是视频/音频：课程表.xlsx`
  - 成功+部分跳过：`已收到 1 个，另有 1 个没导入（不是视频或读不出来）`
- 本地页右上角版本号：不再写死 `v0.4.27`，改为显示真实安装包版本（之前录屏里显示 `v0.4.27` 差点被当成旧版）。

## 资产

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.118-debug.apk` |
| 大小 | 8,178,476 B |
| sha256 | `29bd4549acaa4eb0c5b9d770b96acaf20fd484ca80747b262a58f5a2e3deb331` |
| 包名 / 版本 | `com.bililite.app` / versionCode **122** / versionName **0.4.118** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m29s；二次 clean 44s，**同一 sha256** |

下载：`http://127.0.0.1:3080/dl/BiliLite-0.4.118-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`）

## 安装 / 升级

- 同 debug 签名，直接覆盖安装即可（数据保留）：应用内「设置 → 检查更新」、浏览器下 latest 或 Release 资产都可以。
- 有旧版 0.4.117 的话会提示有新版本（update.json 已更新为 0.4.118）。

## 校验

```bash
sha256sum BiliLite-0.4.118-debug.apk
# 29bd4549acaa4eb0c5b9d770b96acaf20fd484ca80747b262a58f5a2e3deb331  BiliLite-0.4.118-debug.apk
```

- `aapt2 dump badging`：`com.bililite.app` versionCode 122 / versionName 0.4.118
- `apksigner verify --verbose`：v1 true / v2 true
- 包内：版本串只有 0.4.118；`LocalView-*.js` 含 `data-local-version`；`index-*.js` 含「收到分享但读不出来」；`classes*.dex` 里 `importSharedUri|sniffMime|sharedPending` 3 处

## 验证

- 新增 `tools/browser/check-share.mjs`：**14/14**（成功导入并播放、全部失败提示、只有跳过提示、成功+部分跳过提示、原因空提示、无分享不动、`localShare` 事件导入、版本号 `v0.4.118`、无 console error）
- 回归 19 个脚本全过：check-local19 13/13、check-learn108 23/23、check-learn109 21/21、check-play99 8/8、check-resume107 17/17、check-embedded112 30/30、check-nohome 10/10、check-notesfold 19/19、check-notespage 24/24、check-countup 35/35、check-sidepomo 19/19、check-update 17/17、check-login98 15/15、check-noach 13/13、check-backup 55/55、check-quote 19/19、check-nocomment 14/14、test-quotes 19/19、check-continue 21/21
- 原生侧本轮无法真机实测（沙箱无设备）：编译通过 + 包内检查 + mock 验收

## 0.4.5 – 0.4.118 本机定制一览（简）

0.4.5 笔记按分P独立；0.4.6 备份打开/导入；0.4.7 圆形小窗气泡 + 笔记行重排；0.4.8 离开自动暂停小窗；0.4.9 删首页；0.4.10 删自带专注目标；0.4.11 续播修复；0.4.12 多提醒/打卡心得/周课表；0.4.13 系统通知+备份修复+学习页瘦身；0.4.14 课表精简+通知默认音；0.4.15 WPS 分享接收+本地私有目录；0.4.16–0.4.19 本地打开/扫描/只留本地导入；0.4.20 提醒 10 个+BV 下载；0.4.21 每日名句；0.4.22–0.4.31 本地导入/播放/续播/笔记等；0.4.33 备份与恢复；0.4.36 评论区（已在 0.4.115 删除）；0.4.72 原生播放器方案 1；0.4.82 成就/等级（已在 0.4.96 删除）；0.4.86 每日名句（5000 句见 0.4.115）；0.4.87 课表三条规则（课表已在 0.4.94 删除）；0.4.93 手机端适配；0.4.94 删课表；0.4.95 重写笔记页；0.4.96 删成就；0.4.97 应用内更新源改 GitHub Releases；0.4.98 扫码登录超时修复；0.4.99–0.4.100 播放卡顿自动降档；0.4.101 视频笔记按分P折叠；0.4.102 侧栏番茄钟；0.4.103 正计时；0.4.104–0.4.106 全部数据备份/取消自动/导出修复；0.4.107 退出续播+继续学习+设置开关；0.4.108–0.4.109 学习页精简与并排；0.4.110 修续播一直加载；0.4.111 原生 ExoPlayer 默认内核；0.4.112 嵌入式原生播放；0.4.113 深色/浅色底色修复；0.4.114 删提示文字；0.4.115 删评论区 + 名句 5000；0.4.116 修继续学习记录消失；0.4.117 合集只留最近一次；0.4.118 修 WPS 分享导入。

## 已知限制

- **WPS 的分享行为无法在沙箱复现**：若 WPS 在部分版本里只给链接（不给文件）仍不可用；若 WPS 没把临时文件读取权限授予 BiliLite，会提示「读不到文件…」，此时请用 WPS「下载」到平板 → 本地页「本地导入」。
- 原生 ExoPlayer 播放限制照旧（0.4.112–0.4.114 的限制）：网页字幕层不显示、原生播放时网页自动降档不生效、清晰度需点 chip 切（网页内核）或设置改默认清晰度。
- 其余 0.4.5–0.4.117 的限制照旧。

## 免责声明

本仓库仅为个人学习用途的界面/交互复刻与本地实验，不提供任何下载、破解或绕过大会员能力；所有视频/音频均来自 B 站官方接口，版权归原作者所有。登录凭据（Cookie）用系统 DPAPI/加密存储在本机，不会上传到任何第三方服务器。

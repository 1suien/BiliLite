# BiliLite 0.4.101（本机构建）—— 还原工程 + 可安装 APK

> 基于官方 **BiliLite 0.4.4** Android APK 的逐函数重写工程（Vue 3 + TypeScript + Capacitor），原生层保持官方 Gradle 工程结构。本仓库 APK 由本机工具链实际构建、与源码一一对应。

## 这一版：视频笔记按分P折叠 + 分P全称

**用户反馈**：笔记页 →「视频笔记」里，每个分P只显示「P28 / P30」这种编号，看不到分P名字（如 `L010 单词`），且笔记全部平铺、没有折叠。

**0.4.101 改动**（`app/src/views/NotesView.vue`、`app/src/views/VideoView.vue`、`app/src/db/index.ts`）：

- 每个分P一行可点标题：**`P36 · L010 单词`** + `N 条`，默认**全部收起**（只显示分P标题 + 条数）；
- 点分P标题展开/收起这个分P的笔记；顶部「全部展开 / 全部收起」；
- 展开状态记在本机（`study-bili-note-expanded`），下次打开保持；
- 分P全称来自播放页分P列表的同一个接口（`bili.video.pages(bvid)`），按视频缓存（`study-bili-note-parts`），旧笔记没有记分P名也能补全，离线退化 `P{n}`；
- 播放页新记的笔记顺带保存分P名（`notes.part`）；
- 视频组头显示「`N 条 · M 个分P`」；时间徽标仍可点击跳回播放页对应分P + 时间点。

## 之前版本（最近几版）

| 版本 | 内容 |
| --- | --- |
| 0.4.100 | 播放卡顿优化加强：缓冲超 2.5 秒算卡顿，90 秒内 2 次自动降档，高清直接降到 720P |
| 0.4.99 | 播放卡顿优化：连续缓冲自动降档、GET 超时自动重试、起播 192KB 小分片 |
| 0.4.98 | 修复扫码登录「二维码不可用 / 请求已取消」：超时重试 + 网络检测 + 原生优先 IPv4 |
| 0.4.97 | 应用内更新修复：默认源改 GitHub Releases + 网页下载兜底 |
| 0.4.96 | 彻底删除成就系统 |
| 0.4.95 | 修复「笔记无法使用」（重写三栏笔记页） |
| 0.4.94 | 彻底删除课表 |
| 0.4.5–0.4.20 | 笔记按分P独立、备份导入、小窗气泡、离开自动暂停、删首页、续播修复、提醒/打卡心得、系统通知、本地导入、WPS 分享兜底、本地 BV 下载等 |

更早记录见 [docs/09](../docs/09-生成可安装APK.md)。

## 资产

| 文件 | 大小 | sha256 | versionCode |
| --- | --- | --- | --- |
| `BiliLite-0.4.101-debug.apk` | 7,627,013 B | `5ee0533590dc5defd498309aaa7bf7d7c4247055a673fa1d5e1b53bb2c490300` | 105 / 0.4.101 |

- debug 签名（v1 + v2），minSdk 22 / target 34 / compile 34，包名 `com.bililite.app`；
- 与本工程历次 APK 同签名，可直接覆盖安装；若之前装的是官方/异签名包需先卸载（会清数据，建议先导出 JSON 备份）。

## 安装与升级

1. 已在 0.4.97 及以上：设置 → 关于 → 软件更新 →「检查更新」→ 立即更新；
2. 手工：下载 APK → 允许「安装未知应用」→ 覆盖安装；
3. 装完「设置 → 关于」应显示 **v0.4.101**。

## 校验

```
sha256sum BiliLite-0.4.101-debug.apk
# 5ee0533590dc5defd498309aaa7bf7d7c4247055a673fa1d5e1b53bb2c490300

aapt2 dump badging ...      → versionCode 105 / versionName 0.4.101 / minSdk 22 / target 34
apksigner verify --verbose  → v1 true, v2 true
zipalign -c -p 4            → 通过
```

两次 `clean assembleDebug`（1m37s / 48s）产物 sha256 相同，可复现。

## 验证

- `tools/browser/check-notesfold.mjs`：**19/19**（默认收起、分P全称 `P1 · 正片` / `P2 · 花絮 1`、条数、aria-expanded、点开/收起、全部展开/收起、刷新记住展开、组头条数、无溢出、无 console 错误）；
- `tools/browser/check-notespage.mjs`：24/24（适配折叠后的断言）；
- 回归：check-nohome 10/10、check-local19 13/13、check-update 17/17、check-play99 8/8。

## 已知限制

- 分P全称依赖打开笔记页时能访问分P列表接口；完全离线且无缓存时只显示 `P{n}`；
- 折叠状态按本机记，不按视频分别记；换设备不同步；
- 真机未单独验证，逻辑由浏览器脚本覆盖。

## 免责声明

本仓库仅用于个人学习与技术研究：APK 由本仓库源码构建，界面与交互参考开源项目 biliuwp-lite / BiliLite 的「学习专注」思路重新实现；不提供任何下载、破解或绕过大会员能力，所有视频/音频均来自 B 站官方接口，版权归原作者所有。登录凭证只保存在本机。

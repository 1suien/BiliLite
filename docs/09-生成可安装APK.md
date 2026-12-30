# 09 生成可安装 APK（2026-10-25 实测通过）

本工程的源码**已经真正构建出可安装的 debug APK**。当前产物是 0.4.124（2026-12-30 为「修复横滑无法调进度」第五十二次出包），0.4.122 / 0.4.121 / 0.4.120 / 0.4.119 / 0.4.118 / 0.4.117 / 0.4.116 / 0.4.114 / 0.4.113 / 0.4.112 / 0.4.111 / 0.4.110 / 0.4.109 / 0.4.108 / 0.4.107 / 0.4.106 / 0.4.105 / 0.4.103 / 0.4.100 / 0.4.99 / 0.4.98 / 0.4.97 / 0.4.96 / 0.4.95 / 0.4.94 / 0.4.20 / 0.4.19 / 0.4.18 / 0.4.17 / 0.4.16 / 0.4.15 / 0.4.14 / 0.4.13 / 0.4.12 / 0.4.11 / 0.4.10 / 0.4.9 / 0.4.8 / 0.4.7 / 0.4.6 / 0.4.5 / 0.4.4 / 0.4.3 的历史出包记录保留在下面。

> 0.4.124 已发 Release：[v0.4.124-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.124-restore)（资产 `BiliLite-0.4.124-debug.apk`，8,179,757 B，sha256 `9a925c24…`）。

> 0.4.123 已发 Release：[v0.4.123-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.123-restore)（资产 `BiliLite-0.4.123-debug.apk`，8,179,236 B，sha256 `8c682e4d…`）。

> 0.4.122 已发 Release：[v0.4.122-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.122-restore)（资产 `BiliLite-0.4.122-debug.apk`，8,179,242 B，sha256 `cf99504a…`）。

> 0.4.121 已发 Release：[v0.4.121-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.121-restore)（资产 `BiliLite-0.4.121-debug.apk`，8,179,243 B，sha256 `44d54f12…`）。

> 0.4.120 已发 Release：[v0.4.120-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.120-restore)（资产 `BiliLite-0.4.120-debug.apk`，8,179,282 B，sha256 `1c9bdf35…`）。

> 0.4.119 已发 Release：[v0.4.119-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.119-restore)（资产 `BiliLite-0.4.119-debug.apk`，8,179,278 B，sha256 `f1f46257…`）。

> 0.4.118 已发 Release：[v0.4.118-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.118-restore)（资产 `BiliLite-0.4.118-debug.apk`，8,178,476 B，sha256 `29bd4549…`）。

> 0.4.117 已发 Release：[v0.4.117-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.117-restore)（资产 `BiliLite-0.4.117-debug.apk`，8,175,435 B，sha256 `cc702ca0…`）。0.4.116 已发 Release：[v0.4.116-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.116-restore)（资产 `BiliLite-0.4.116-debug.apk`，8,175,296 B，sha256 `79050492…`）。0.4.115 已发 Release：[v0.4.115-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.115-restore)（资产 `BiliLite-0.4.115-debug.apk`，8,175,276 B，sha256 `ddae167e…`）。0.4.114 已发 Release：[v0.4.114-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.114-restore)（资产 `BiliLite-0.4.114-debug.apk`，7,653,039 B，sha256 `7b39996f…`）。0.4.113 已发 Release：[v0.4.113-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.113-restore)（资产 `BiliLite-0.4.113-debug.apk`，7,653,185 B，sha256 `ad6eba04…`）。0.4.112 已发 Release：[v0.4.112-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.112-restore)（资产 `BiliLite-0.4.112-debug.apk`，7,653,084 B，sha256 `f762bab0…`）。0.4.111 已发 Release：[v0.4.111-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.111-restore)（资产 `BiliLite-0.4.111-debug.apk`，7,643,686 B，sha256 `ad49a4dc…`）。0.4.110 已发 Release：[v0.4.110-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.110-restore)（资产 `BiliLite-0.4.110-debug.apk`，7,641,042 B，sha256 `95f4455f…`）。0.4.109 已发 Release：[v0.4.109-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.109-restore)（资产 `BiliLite-0.4.109-debug.apk`，7,640,353 B，sha256 `ca863e6c…`）。0.4.108 已发 Release：[v0.4.108-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.108-restore)（资产 `BiliLite-0.4.108-debug.apk`，7,640,207 B，sha256 `9acfc820…`）。0.4.107 已发 Release：[v0.4.107-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.107-restore)（资产 `BiliLite-0.4.107-debug.apk`，7,642,478 B，sha256 `2403e86a…`）。0.4.94 已发 Release：[v0.4.94-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.94-restore)（资产 `BiliLite-0.4.94-debug.apk`，7,646,577 B，sha256 `9424d84e…`）。0.4.95 也已发 Release：[v0.4.95-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.95-restore)（资产 `BiliLite-0.4.95-debug.apk`，7,634,036 B，sha256 `9308c64c…`）。0.4.99 已发 Release：[v0.4.99-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.99-restore)（资产 `BiliLite-0.4.99-debug.apk`，7,625,822 B，sha256 `e0f44971…`）。0.4.100 已发 Release：[v0.4.100-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.100-restore)（资产 `BiliLite-0.4.100-debug.apk`，7,625,948 B，sha256 `3166c351…`）。0.4.101 已发 Release：[v0.4.101-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.101-restore)（资产 `BiliLite-0.4.101-debug.apk`，7,627,013 B，sha256 `5ee05335…`）。0.4.102 已发 Release：[v0.4.102-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.102-restore)（资产 `BiliLite-0.4.102-debug.apk`，7,628,462 B，sha256 `0b1c23ba…`）。0.4.103 已发 Release：[v0.4.103-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.103-restore)（资产 `BiliLite-0.4.103-debug.apk`，7,631,545 B，sha256 `2a46e176…`）。0.4.104 已发 Release：[v0.4.104-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.104-restore)（资产 `BiliLite-0.4.104-debug.apk`，7,640,484 B，sha256 `a464f1c8…`）。0.4.105 也已发 Release：[v0.4.105-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.105-restore)（资产 `BiliLite-0.4.105-debug.apk`，7,640,156 B，sha256 `88d7ca71…`）。0.4.106 已发 Release：[v0.4.106-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.106-restore)（资产 `BiliLite-0.4.106-debug.apk`，7,641,184 B，sha256 `e81c8ec2…`）。 0.4.98 已发 Release：[v0.4.97-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.97-restore)（资产 `BiliLite-0.4.97-debug.apk`，7,623,258 B，sha256 `00a575c6…`）。** 0.4.96 目前只在本地出包，还没发 Release。0.4.92 / 0.4.20 / 0.4.19 / 0.4.18 / 0.4.17 / 0.4.16 / 0.4.15 / 0.4.14 / 0.4.13 / 0.4.12 目前只在本地出包，**还没发 GitHub Release**。上一个已发布版本：[v0.4.11-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.11-restore)（资产 `BiliLite-0.4.11-debug.apk`，4,105,236 B，sha256 `36210b14…`）。上一版 [v0.4.10-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.10-restore)（4,105,161 B，sha256 `ff69103d…`）、[v0.4.9-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.9-restore)（4,105,445 B，sha256 `37e15de5…`）、[v0.4.8-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.8-restore)（4,108,755 B，sha256 `bb61006c…`）保留。

## 当前产物：`BiliLite-0.4.124-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.124-debug.apk` |
| 大小 | 8,179,757 B |
| sha256 | `9a925c242c0a8fb2c65433a3228b81e97d558617768a65429b430f9de882636a` |
| 包名 / 版本 | `com.bililite.app` / versionCode **128** / versionName **0.4.124** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m36s；二次 clean 50s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.124-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：修复「画面左右滑动调不了进度」——起手带斜向分量不再被一锤定音成竖向滑动（那会让整次手势失效、松手还误触点按把视频暂停）；已判竖向但后面横向拖明显会翻盘；加 touch 事件兜底；网页直链（durl）模式横滑 seek 不再走 `openDash` 抛错把播放重置回 0。详见 [docs/155-修复横滑无法调进度.md](155-修复横滑无法调进度.md)。

## 上一版产物：`BiliLite-0.4.123-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.123-debug.apk` |
| 大小 | 8,179,236 B |
| sha256 | `8c682e4d8c5e52270bdd5b9a5f2991eb0b854c4b161d26fd5adb13ae554b997c` |
| 包名 / 版本 | `com.bililite.app` / versionCode **127** / versionName **0.4.123** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m27s；二次 clean 44s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.123-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：分P 列表弹层改为在「共 NP · 当前 Pxx」按钮**正上方**展开（底边贴按钮上方 8px、右边缘与按钮对齐、向上生长，不再盖住视频区中部和触发按钮）。纯 CSS 改动（`app/src/styles/global.css` 的 `.parts-pop`），交互逻辑不变；窄屏（≤720px）仍为底部弹层。详见 [154-分P列表改为在按钮上方展开.md](154-分P列表改为在按钮上方展开.md)。

## 更早产物：`BiliLite-0.4.122-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.122-debug.apk` |
| 大小 | 8,179,242 B |
| sha256 | `cf99504ad6cb4ecd076fe19924a1cbdaa331df5b71a66455e587d95345994062` |
| 包名 / 版本 | `com.bililite.app` / versionCode **126** / versionName **0.4.122** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m33s；二次 clean 47s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.122-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：修复「播完/切下一分P 跳到上一分P 位置」——换分P 不再把上一P 的位置/时长写进下一P 的进度（旧实例卸载时不再写错 cid、`saveProgressNow` 校验 `loadedCid`），下一P 从 0 起播；旧的脏进度在起播时自动归零并修正时长。详见 [153-修复换分P跳到上一P位置.md](153-修复换分P跳到上一P位置.md)。

## 更早产物：`BiliLite-0.4.121-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.121-debug.apk` |
| 大小 | 8,179,243 B |
| sha256 | `44d54f12dc7c5c85dadcabe730bdeffcc2aa90e67c4bd9525c6262ccd87cb094` |
| 包名 / 版本 | `com.bililite.app` / versionCode **125** / versionName **0.4.121** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 32s；二次 clean 33s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.121-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：侧栏番茄钟只保留卡片上一个按钮——空闲显示「开始专注」，进行中变「结束专注」（点它确认后结束并记入专注记录），休息时「跳过休息」；展开面板里重复的「开始专注」按钮删掉，只留「全屏」。

## 更早产物：`BiliLite-0.4.120-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.120-debug.apk` |
| 大小 | 8,179,282 B |
| sha256 | `1c9bdf35f285809ddbfc6834d1fa6ff0e9344597259701a47bb02b5199d83497` |
| 包名 / 版本 | `com.bililite.app` / versionCode **124** / versionName **0.4.120** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m30s；二次 clean 42s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.120-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**侧栏番茄钟卡片按钮「开始」→「开始专注」**（未开始时不再带 ▶ 图标，4 个字不换行；运行中仍「⏸ 暂停」）。详见 [151-侧栏番茄钟按钮开始专注.md](151-侧栏番茄钟按钮开始专注.md)。Release：[v0.4.120-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.120-restore)。

## 上一版产物：`BiliLite-0.4.119-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.119-debug.apk` |
| 大小 | 8,179,278 B |
| sha256 | `f1f462570327e8b02c32c82a93625a06a6d6d4ec4dd5092023967ff0fb5461fb` |
| 包名 / 版本 | `com.bililite.app` / versionCode **123** / versionName **0.4.119** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m40s；二次 clean 48s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.119-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**更新提示改成居中弹窗**——发现新版本 / 当前版本与安装包大小 / 更新内容要点 / 下载并安装（进度条+百分比）/ 稍后 / 忽略此版本 / 浏览器下载兜底；更新说明优先取 Release 正文列表项（最多 6 条）。详见 [150-更新改成弹窗.md](150-更新改成弹窗.md)。Release：[v0.4.119-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.119-restore)。

## 更早产物：`BiliLite-0.4.118-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.118-debug.apk` |
| 大小 | 8,178,476 B |
| sha256 | `29bd4549acaa4eb0c5b9d770b96acaf20fd484ca80747b262a58f5a2e3deb331` |
| 包名 / 版本 | `com.bililite.app` / versionCode **122** / versionName **0.4.118** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m29s；二次 clean 44s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.118-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**修复 WPS 网盘「用其他应用打开」选 BiliLite 后没反应**——分享导入改为「先复制再判断」（没扩展名/取不到 mime 的视频也能导入并自动补扩展名）、放宽 intent 识别、小窗/分屏用 `onResume` 再通知一次、失败/跳过都会明确提示；本地页右上角改为显示真实安装版本号（不再写死 v0.4.27）。详见 [149-修复WPS用其他应用打开无法导入.md](149-修复WPS用其他应用打开无法导入.md)。Release：[v0.4.118-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.118-restore)。

## 更早产物：`BiliLite-0.4.117-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.117-debug.apk` |
| 大小 | 8,175,435 B |
| sha256 | `cc702ca0ed51d331bc61199e0a8acd50ec9329dd03d2aca372fcff9bfe5614b1` |
| 包名 / 版本 | `com.bililite.app` / versionCode **121** / versionName **0.4.117** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m25s；二次 clean 38s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.117-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**继续学习一个合集（同一 bvid 的多分P）只保留最近一次有进度的分P**（先过滤已看完/≤3 秒，再按 bvid 去重）；仍不截 6 条；1 秒分P不顶掉有进度的分P。详见 [148-继续学习一个合集只留最近一次.md](148-继续学习一个合集只留最近一次.md)。Release：[v0.4.117-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.117-restore)。

## 更早产物：`BiliLite-0.4.116-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.116-debug.apk` |
| 大小 | 8,175,296 B |
| sha256 | `790504921e7215a4d013514b58b1419042b89f00338e19c126843f0777b56486` |
| 包名 / 版本 | `com.bililite.app` / versionCode **120** / versionName **0.4.116** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m24s；二次 clean 49s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.116-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**修复「继续学习」记录消失**——不再按视频去重（同一视频多个有进度的分P各一张卡）、去掉 6 条上限、`loadAll()` 不再为刚点开的分P 新建 0 秒记录。详见 [147-修复继续学习记录消失.md](147-修复继续学习记录消失.md)。Release：[v0.4.116-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.116-restore)。

## 更早产物：`BiliLite-0.4.115-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.115-debug.apk` |
| 大小 | 8,175,276 B |
| sha256 | `ddae167eb9dabf38f0d8afb28c2ca8fc58846adc54aa60cef5ab21e5f7b6feaf` |
| 包名 / 版本 | `com.bililite.app` / versionCode **119** / versionName **0.4.115** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m08s；二次 clean 34s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.115-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**删除视频页「评论」tab（彻底移除前端/接口/mock/样式）**；**名句从 111 句扩到 5000 句**（原 111 句保留 + 4889 句新数据，中文为机器翻译）。详见 [145-删除评论区.md](145-删除评论区.md)、[146-名句扩充到5000句.md](146-名句扩充到5000句.md)。Release：[v0.4.115-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.115-restore)。

## 更早产物：`BiliLite-0.4.114-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.114-debug.apk` |
| 大小 | 7,653,039 B |
| sha256 | `7b39996fd0d9d58ebcf1a22ac9c6e4c9aeb499d7da897aba70751e1237a49520` |
| 包名 / 版本 | `com.bililite.app` / versionCode **118** / versionName **0.4.114** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m18s；二次 clean 40s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.114-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**删除被圈出的两处提示文字** —— 学习页「继续学习」标题后的说明文字、左侧栏番茄钟展开面板底部的小字提示（功能不变，卡片右上角删除按钮照旧）。详见 [144-删除界面提示文字.md](144-删除界面提示文字.md)。Release：[v0.4.114-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.114-restore)。

## 更早产物：`BiliLite-0.4.113-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.113-debug.apk` |
| 大小 | 7,653,185 B |
| sha256 | `ad6eba0470c7813337708f1b1c3328eeb8a48ee4ce47aafaa915b47770b2ca5f` |
| 包名 / 版本 | `com.bililite.app` / versionCode **117** / versionName **0.4.113** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 39s；二次 clean 36s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.113-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**修复嵌入式播放「背景是黑的」** —— 0.4.112 让 body 背景透明后，传给原生容器的页面底色读到了 `rgba(0,0,0,0)` 被解析成 `#000000`，页面四周露出黑底；现在底色跟主题变量 `--bg`（深色 `#0a0a0b` / 浅色 `#f6f6f7`），且在加透明类之前先量好。详见 [143-修复嵌入式播放背景变黑.md](143-修复嵌入式播放背景变黑.md)。Release：[v0.4.113-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.113-restore)。

## 更早产物：`BiliLite-0.4.112-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.112-debug.apk` |
| 大小 | 7,653,084 B |
| sha256 | `f762bab0f55b98136a4f344fcb085629b248da674350ae5ac0f34250e42c6322` |
| 包名 / 版本 | `com.bililite.app` / versionCode **116** / versionName **0.4.112** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m09s；二次 clean 30s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.112-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**嵌入式原生 ExoPlayer** —— 按用户反馈「不行跟他的不一样」，把原生 ExoPlayer 画面嵌进网页播放区（WebView 透明 + 原生 TextureView 垫在播放区下，不再跳全屏页），网页控制条/字幕/笔记/分P/简介全保留；原生失败自动回退网页播放器；设置 → 播放 → 「播放内核」可切「仅网页播放器」。详见 [142-嵌入式原生ExoPlayer.md](142-嵌入式原生ExoPlayer.md)。Release：[v0.4.112-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.112-restore)。

## 更早产物：`BiliLite-0.4.111-debug.apk`（本机构建，已发 Release）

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

> 本版：**原生 ExoPlayer 作为默认播放内核** —— 进播放页自动弹出原生全屏播放页（从上次位置续播），返回网页停在返回位置、点 ▶ 用网页播放器接管；原生页带线路列表出错自动换线路，全失败/打不开回落到网页播放器并提示原因；设置 → 播放新增「播放内核」（自动/仅网页播放器）。详见 [141-原生ExoPlayer默认播放内核.md](141-原生ExoPlayer默认播放内核.md)。Release：[v0.4.111-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.111-restore)。

## 更早产物：`BiliLite-0.4.110-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.110-debug.apk` |
| 大小 | 7,641,042 B |
| sha256 | `95f4455ff6a44321fe5f59c34e04a714b9dfd98b5cd0dc86c64056cdecb2619a` |
| 包名 / 版本 | `com.bililite.app` / versionCode **114** / versionName **0.4.110** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 40s；二次 clean 39s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.110-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：**修复「点继续播放一直加载」** —— 续播点夹进 MSE 实际缓冲区间（`clampSeekToBuffered`）+ `resumeWatch` 看门狗 + `normTrack` 恢复 `segment_base` 快路径；真实 B 站 DASH 续播（100s/150s）验证可正常播放。详见 [140-修复续播一直加载.md](140-修复续播一直加载.md)。Release：[v0.4.110-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.110-restore)。

## 更早产物：`BiliLite-0.4.109-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.109-debug.apk` |
| 大小 | 7,640,353 B |
| sha256 | `ca863e6c99bfb0581a096bf2382d02753008236011aa737f2c1a426769f1c352` |
| 包名 / 版本 | `com.bililite.app` / versionCode **113** / versionName **0.4.109** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 39s；二次 clean 42s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.109-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：学习页「专注目标」与「专注记录」并排同一行（左 1.6 : 右 1、等高、记录区自己滚动）；今日统计 4 张数字卡保持整行全宽在最上面；窄屏（≤900px）自动上下堆叠。详见 [139-专注目标与专注记录并排.md](139-专注目标与专注记录并排.md)。Release：[v0.4.109-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.109-restore)。

## 更早产物：`BiliLite-0.4.108-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.108-debug.apk` |
| 大小 | 7,640,207 B |
| sha256 | `9acfc8203ae499e889c6a824a8b5415006b910cbe7087d06654ce33a2b2b56e5` |
| 包名 / 版本 | `com.bililite.app` / versionCode **112** / versionName **0.4.108** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 36s；二次 clean 37s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.108-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：学习页精简（删掉「专注目标」右侧计时区与「学习进度/学习清单」区块，计时统一走侧栏番茄钟/全屏；学习进度改看顶部继续学习横排）+ 继续学习卡片右上角删除按钮（确认后清掉该视频进度并消失）。详见 [138-学习页精简与继续学习删除.md](138-学习页精简与继续学习删除.md)。Release：[v0.4.108-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.108-restore)。

## 上一版产物：`BiliLite-0.4.107-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.107-debug.apk` |
| 大小 | 7,642,478 B |
| sha256 | `2403e86a469041c8487a8b61aca5e33101a632bf9f5d0baf254ca3f2d2c0348e` |
| 包名 / 版本 | `com.bililite.app` / versionCode **111** / versionName **0.4.107** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 32s；二次 clean 54s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.107-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：退出续播 + 学习页「继续学习」横排 + 「退出播放页缩成小圆」开关 —— 离开播放页/切后台/关页都立即落库；再次打开自动跳到上次位置并在播放器左上角提示「已从上次看到 m:ss 继续播放」+「从头播放」；学习页顶部横排显示最近 6 条未看完的视频（封面/百分比/看到 mm:ss/进度条），点一下接着看；设置 → 播放里可关掉缩成小圆。详见 [137-退出续播与继续学习.md](137-退出续播与继续学习.md)。Release：[v0.4.107-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.107-restore)。

## 上一版产物：`BiliLite-0.4.106-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.106-debug.apk` |
| 大小 | 7,641,184 B |
| sha256 | `e81c8ec2ef38b090616662a377e3ed3f10372fac34313f5b5ddb57695a1e60d2` |
| 包名 / 版本 | `com.bililite.app` / versionCode **110** / versionName **0.4.106** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 47s；二次 clean 42s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.106-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：修复「无法导出备份」—— 导出全链路加超时（下载目录 8s / 原生写文件 / 分享面板不再阻塞 / 回退 9s），失败或超时弹红色「导出失败（阶段）：原因」并恢复按钮可点；修正「备份位置」旧文案。详见 [136-修复无法导出备份.md](136-修复无法导出备份.md)。Release：[v0.4.106-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.106-restore)。

## 上一版产物：`BiliLite-0.4.105-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.105-debug.apk` |
| 大小 | 7,640,156 B |
| sha256 | `88d7ca71db661388cbbd7ff078cae46d0da804af2e0f2e755f592764b39591d3` |
| 包名 / 版本 | `com.bililite.app` / versionCode **109** / versionName **0.4.105** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 1m40s；二次 clean 59s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.105-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：取消全部自动备份 —— 不再每天自动拍快照、不再自动写「下载/BiliLite」副本、导入/恢复前不再自动拍快照；只保留手动「立即备份（留 7 份）/ 导出全部数据（安卓写下载目录）/ 从已有快照恢复 / 合并·覆盖导入」。详见 [135-取消自动备份.md](135-取消自动备份.md)。Release：[v0.4.105-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.105-restore)。

## 上一版产物：`BiliLite-0.4.104-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.104-debug.apk` |
| 大小 | 7,640,484 B |
| sha256 | `a464f1c8b117cd364c25b879fe7d44f0ef9f9d267bc692b48c1e3d0e7fec1ac7` |
| 包名 / 版本 | `com.bililite.app` / versionCode **108** / versionName **0.4.104** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme）；`zipalign -c -p 4` 通过 |
| 构建 | `clean assembleDebug` 31s；二次 clean 30s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.104-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：全部数据备份 —— ①**本机自动快照**（每天首次打开 / 手动 / 导入前 / 恢复前自动拍，保留 7 份，可一键恢复）；②**修好导出导入**（补上笔记文件夹/独立笔记/名句收藏 3 张表，schema 3，导入可选「合并 / 覆盖」，覆盖会把空表也清掉、设置与番茄整体替换）；③**自动写「下载/BiliLite」可见副本**（MediaStore，保留 14 份，原生插件 `BackupStore`）。详见 [134-全部数据备份.md](134-全部数据备份.md)。Release：[v0.4.104-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.104-restore)。

## 上一版产物：`BiliLite-0.4.103-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.103-debug.apk` |
| 大小 | 7,631,545 B |
| sha256 | `2a46e1768ca4a5c1bfe60074d22750e48eeee7cacecbff33ce2ad37a116019a9` |
| 包名 / 版本 | `com.bililite.app` / versionCode **107** / versionName **0.4.103** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme） |
| 构建 | `clean assembleDebug` 1m10s；二次 clean 1m5s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.103-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：番茄钟新增「正计时」模式（从 0 往上走，手动结束记一条已完成记录、不进休息）；侧栏番茄钟卡片可展开成完整控制区（模式 / 目标 / 时长 / 开始结束 / 重置 / 全屏）。详见 [133-番茄钟正计时与侧栏全功能.md](133-番茄钟正计时与侧栏全功能.md)。Release：[v0.4.103-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.103-restore)。

## 上一版产物：`BiliLite-0.4.102-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.102-debug.apk` |
| 大小 | 7,628,462 B |
| sha256 | `0b1c23ba52402a3168798714b12de22954d3f25fcc97d603b61a4665a714d90a` |
| 包名 / 版本 | `com.bililite.app` / versionCode **106** / versionName **0.4.102** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme） |
| 构建 | `clean assembleDebug` 2m13s；二次 clean 1m55s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.102-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版：左侧栏底部新增简易番茄钟（与学习页「专注目标」共用同一计时；开始/暂停/重置 + 进度圆环；点卡片回学习页；换页面计时不停）。详见 [132-侧栏简易番茄钟.md](132-侧栏简易番茄钟.md)。Release：[v0.4.102-restore](https://github.com/1suien/BiliLite/releases/tag/v0.4.102-restore)。

## 上一版产物：`BiliLite-0.4.101-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.101-debug.apk` |
| 大小 | 7,627,013 B |
| sha256 | `5ee0533590dc5defd498309aaa7bf7d7c4247055a673fa1d5e1b53bb2c490300` |
| 包名 / 版本 | `com.bililite.app` / versionCode **105** / versionName **0.4.101** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme） |
| 构建 | `clean assembleDebug` 1m37s；二次 clean 48s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.101-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 0.4.101：视频笔记页按分P折叠展示（默认收起，标题「P36 · L010 单词 · N 条」，全部展开/收起，展开状态记住）；播放页保存笔记顺带记分P名。详见 [131-视频笔记按分P折叠.md](131-视频笔记按分P折叠.md)。

## 上一版产物：`BiliLite-0.4.100-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.100-debug.apk` |
| 大小 | 7,625,948 B |
| sha256 | `3166c3510c931abed66e235c7398209902e102b5c67f511c47d11cbfe77adfcb` |
| 包名 / 版本 | `com.bililite.app` / versionCode **104** / versionName **0.4.100** |
| 系统要求 | minSdk 22（Android 5.1+），targetSdk / compileSdk 34 |
| 签名 | debug（v1 JAR + v2 APK Signature Scheme） |
| 构建 | `clean assembleDebug` 1m37s；二次 clean 45s，**同一 sha256**（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.100-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

> 本版相对 0.4.99：卡顿判定从「45 秒内 3 次缓冲」改成「单次缓冲持续 >2.5 秒算一次，90 秒内 2 次就降档」；当前高于 720P 时直接一步降到 720P；降档后写入默认清晰度，后续新视频沿用。详见 [130-播放卡顿优化2](130-播放卡顿优化2.md)。

## 上一版产物：`BiliLite-0.4.99-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.99-debug.apk` |
| 大小 | 7,625,822 B |
| SHA-256 | `e0f4497144212c0df009c7991f8ffd8dea486863cb317acecbedb8ba51952590` |
| versionCode / versionName | `103` / `0.4.99` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 1m43s（302 tasks / 251 executed）；再次 clean sha256 相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.99-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = versionCode 103 / versionName 0.4.99 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致 |
| 包内抽查 | 版本串只有 0.4.99；`VideoView` chunk 含「自动降到」与「网络较慢」文案 |

> **0.4.99 播放卡顿优化**：连续 3 次缓冲（45s 窗口）自动降一档清晰度并从当前进度续播（每页最多降 2 次，手动切档会重置）；`request()` 默认超时 15s→20s、GET 超时/网络错误自动重试 1 次；DASH 起播阶段（<4MB）分片 512KB→192KB 以加快首帧（详见 [129-播放卡顿优化.md](129-播放卡顿优化.md)）。

## 上一版产物：`BiliLite-0.4.98-debug.apk`（本机构建，已发 Release）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.98-debug.apk` |
| 大小 | 7,625,187 B |
| SHA-256 | `370a3b566ed10f4eae5ea498db809df073b64c6ccddfa57ecae93437b4db709f` |
| versionCode / versionName | `102` / `0.4.98` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 57s（302 tasks / 252 executed）；再次 clean sha256 相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.98-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = versionCode 102 / versionName 0.4.98 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致 |
| 包内抽查 | 版本串只有 0.4.98；`classes4.dex` 含 `preferIPv4Stack`；`index`/`android` chunk 含 `passport.bilibili.com` 与「网络超时」文案 |

> **0.4.98 修「扫码登录：二维码不可用 / 请求已取消」**：根因是 passport 域名在部分网络下先连不通的 IPv6，原生 connectTimeout 15s 正好等于渲染层总超时 → 请求被 abort、显示「请求已取消」且没有重试。修法：connectTimeout 8s、二维码请求 30s + 12/20/30s 三次重试、buvid 预取最多等 6s、失败明细 + 「检测网络」自查（api / passport 两行）、原生优先 IPv4（详见 [128-修复扫码登录.md](128-修复扫码登录.md)）。

## 上一版产物：`BiliLite-0.4.97-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.97-debug.apk` |
| 大小 | 7,623,258 B |
| SHA-256 | `00a575c6a445c86c9cfcbfd10988b2de462d9bba19cbf1f2d468c372f4133669` |
| versionCode / versionName | `101` / `0.4.97` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 47s（302 tasks / 251 executed）；又一次 clean 45s，sha256 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.97-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = versionCode 101 / versionName 0.4.97 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致 |
| 包内抽查 | 版本串只有 0.4.97；`SettingsView`/`index` chunk 里含 `api.github.com/repos/1suien`（新的默认更新源） |

> **0.4.97 修「应用内无法更新」**：默认更新源从 `127.0.0.1:3080/dl/update.json` 改为 GitHub Releases API，原生 `check()` 只回正文、解析统一在 `app/src/utils/updateParse.ts`（同时支持 GitHub 与 update.json 两种清单），设置页/更新条加了「网页下载」兜底（详见 [127-应用内更新修复.md](127-应用内更新修复.md)）。

## 上一版产物：`BiliLite-0.4.96-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.96-debug.apk` |
| 大小 | 7,622,051 B |
| SHA-256 | `b4bebc337de68fd19ef2426ec99b9f22e7efd928a9a0696ee2d68584600e0663` |
| versionCode / versionName | `100` / `0.4.96` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 1m44s（302 tasks / 251 executed）；又一次 clean 54s，sha256 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.96-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 100 / versionName 0.4.96 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致（只多 cordova.js / cordova_plugins.js） |
| 包内抽查 | 版本串只有 0.4.96；不再有 `AchievementsView-*.js` chunk；全部 JS 里没有「青铜/铂金/勋章墙/徽章」等成就文案 |

> **0.4.96 是删除成就系统的版本**（用户 2026-12-13 要求彻底删除）：学习页顶部等级/成就条、成就页与 `/achievements` 路由、XP 等级、徽章与勋章、五个 XP 触发点全部移除，Dexie `version(16)` drop `xpEvents` / `badges` / `medals` 三张表（详见 [126-删除成就.md](126-删除成就.md)）。

## 上一版产物：`BiliLite-0.4.95-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.95-debug.apk` |
| 大小 | 7,634,036 B |
| SHA-256 | `9308c64c26b0072e7ff3964a285a901902df32f8ce017411ad2b7e5f5303d84d` |
| versionCode / versionName | `99` / `0.4.95` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 46s（302 tasks / 251 executed）；又一次 clean 50s，sha256 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.95-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 99 / versionName 0.4.95 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致（只多 cordova.js / cordova_plugins.js） |
| 包内抽查 | 版本串只有 0.4.95；`NotesView-B_6Gk6TV.js` 含「还没有视频笔记」「独立笔记存在本机」，**不含**「正在加载视频」 |

> **0.4.95 是修复「笔记无法使用」的版本**（用户 2026-12-10 反馈）：0.4.94 的 `views/NotesView.vue` 被误覆盖成播放页副本，打开 `/notes` 只有「正在加载视频…」；这次按原设计重写了笔记页（文件夹/列表/编辑器 + 视频笔记分组），详见 [125-修笔记页.md](125-修笔记页.md)。

## 上一版产物：`BiliLite-0.4.94-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.94-debug.apk` |
| 大小 | 7,646,577 B |
| SHA-256 | `9424d84ea6506029e2724bb81d5c5f7c73f699937b8a5928c783433b2b518b4c` |
| versionCode / versionName | `98` / `0.4.94` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 2m6s（302 tasks / 251 executed）；又一次 clean 1m15s，sha256 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.94-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 98 / versionName 0.4.94 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 一致（只多 cordova.js / cordova_plugins.js） |
| 包内抽查 | 版本串只有 0.4.94；全包无「课表」字样、无 `/schedule` / `ScheduleView`；Dexie `version(15)` drop `courses` / `slots` 两表 |

> **0.4.94 是删除课表的版本**（用户 2026-12-10 要求彻底删除）：页面、路由、导航、数据表、提醒、按计划专注、课表成就、备份项全部移除，升级后旧课表数据会被清掉（详见 [124-删除课表.md](124-删除课表.md)）。

## 上一版产物：`BiliLite-0.4.20-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.20-debug.apk` |
| 大小 | 4,156,895 B |
| SHA-256 | `b937177fb95eaa379f9d4bc47c5707075588b45b3b069d2de2fb3c2d0d7989e0` |
| versionCode / versionName | `24` / `0.4.20` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 26s（302 tasks / 251 executed）；又一次 clean 51s，sha256 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.20-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 24 / versionName 0.4.20 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致 |
| 包内抽查 | 版本串只有 0.4.20；`LocalView-*.js` 含「BV 下载」；`classes4.dex` 有 2 处 `downloadFromUrl`；原生侧新增 `LocalMediaPlugin.downloadFromUrl`（HttpURLConnection 下载 B 站 MP4 到 App 私有目录） |

## 更早的产物：`BiliLite-0.4.19-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.19-debug.apk` |
| 大小 | 4,152,689 B |
| SHA-256 | `3d41cd47c56471e39b91565f8612f09fe8b44f27fbb73c7b488fec08da1f7e38` |
| versionCode / versionName | `23` / `0.4.19` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 38s；又一次 clean 同 sha256（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.19-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 23 / versionName 0.4.19 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致 |
| 包内抽查 | 版本串只有 0.4.19；`LocalView-*.js` 只有「本地导入」（无「打开文件 / 打开文件夹 / 扫描本机视频 / 检测 / 原生导入（实验）」）；dex 里已无 `scanVideos` / `importSelected`；权限**不再包含** `READ_MEDIA_VIDEO` / `READ_EXTERNAL_STORAGE` |

## 更早的产物：`BiliLite-0.4.18-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.18-debug.apk` |
| 大小 | 4,158,190 B |
| SHA-256 | `7128c340290656cf53894fe470be7c9d9676dcb3e18624c88f38630822370f0a` |
| versionCode / versionName | `22` / `0.4.18` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 33s；又一次 clean 27s，sha 完全相同（可复现） |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.18-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 22 / versionName 0.4.18 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`） |
| 包内抽查 | 版本串只有 0.4.18；`LocalView-*.js` 含「扫描本机视频」；权限含 `READ_MEDIA_VIDEO`、`READ_EXTERNAL_STORAGE`（maxSdk 32）；dex 里有 `scanVideos` / `importSelected`；**原生侧第五次改动**（新增读媒体权限与 MediaStore 扫描、分享入口加 octet-stream） |

## 更早的产物：`BiliLite-0.4.17-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.17-debug.apk` |
| 大小 | 4,153,163 B |
| SHA-256 | `b49b2d313d7f774af3df4efba6290a1561bb4ab86493104eb8b4a3e0d7507416` |
| versionCode / versionName | `21` / `0.4.17` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3 false） |
| 构建 | `clean assembleDebug` 26s；又一次 clean 22s，sha 完全相同 |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.17-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |
| 校验 | `aapt2 dump badging` = package com.bililite.app / versionCode 21 / versionName 0.4.17 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`） |
| 包内抽查 | 版本串只有 0.4.17；`LocalView-*.js` 含「正在打开系统文件选择器」「原生导入（实验）」；这一版是**纯 web 层改动**（原生侧与 0.4.16 相同，四个插件不变） |

## 更早的产物：`BiliLite-0.4.16-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.16-debug.apk` |
| 大小 | 4,152,761 B（0.4.15 是 4,151,404 B；+1,357 B 是失败回退与诊断的 JS/原生代码） |
| SHA-256 | `1c9cde7f34c54ce11d1b9b92498440857d2a6ebced7c9bf599d85141575990f8` |
| versionCode / versionName | `20` / `0.4.16` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 7.99s → `cap sync` 0.81s → Gradle `clean assembleDebug` **33s**（302 tasks / 251 executed）；再跑一次 clean **34s**，两次 sha256 相同 |
| 校验 | `aapt2 dump badging` = `com.bililite.app` / versionCode 20 / versionName 0.4.16 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`） |
| 包内抽查 | `LocalMediaPlugin` 新增 `diagnose()` 与 `ACTION_GET_CONTENT` 兜底（`classes*.dex` 里能搜到 `local:diagnose` 相关的 JS 字符串）；版本串只有 0.4.16 |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.16-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |

## 更早的产物：`BiliLite-0.4.15-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.15-debug.apk` |
| 大小 | 4,151,404 B（0.4.14 是 4,142,542 B；+8,862 B 主要是新增 `LocalMediaPlugin` 与分享 Intent 处理） |
| SHA-256 | `a8b0bd8ad0293d508d496d4186dfb8a857440198abc643ecb5658289a9665c1d` |
| versionCode / versionName | `19` / `0.4.15` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，v1 + v2 通过（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 6.89s → `cap sync` 0.83s → Gradle 增量 `assembleDebug` 19s；`clean assembleDebug` **42s**，再跑一次 clean **28s**，两次 sha256 相同 |
| 决定产物 | 用 `clean assembleDebug` 的输出（增量包条目之间会留大量对齐 padding，比 clean 包大 ~160 KB，安装使用没问题但仓库里存 clean 包） |
| 校验 | `aapt2 dump badging` = `com.bililite.app` / versionCode 19 / versionName 0.4.15 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`） |
| 包内抽查 | `AndroidManifest.xml` 有 3 个 intent-filter（`ACTION_SEND` / `SEND_MULTIPLE` / `VIEW`，各带 `video/*`、`audio/*`）；`classes4.dex` 有 5 处 `LocalMediaPlugin` / `local-media` / `sharedPending`；`assets/public/assets/index-*.js` 含 `localShare` 与「已收到」；版本串只有 0.4.15 |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.15-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`，指向本版） |

## 更早的产物：`BiliLite-0.4.14-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.14-debug.apk` |
| 大小 | 4,142,542 B（0.4.13 是 4,169,861 B；-27,319 B 主要是删掉自定义提示音 WAV） |
| SHA-256 | `526a82a55acf4ed76213f168a99f209c4915c8dd3b8bd76c88c121e8c9a2e9c7` |
| package | `com.bililite.app` |
| versionCode / versionName | `18` / `0.4.14` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 7.47s + `cap sync` 0.88s；`clean assembleDebug` 冷构建 **1m 52s**（302 tasks / 251 executed，复跑一次 49s） |
| 可复现 | 两次 `clean` 后重建的 APK 与仓库产物 sha256 **完全相同** |

0.4.14 = 两项（本机定制）：**课表精简** —— 弹窗删掉「地点 / 老师 / 开始 / 结束」，只留「提醒时间」（`Course.remindAt`，Dexie `courses` 升 v9）；**通知换系统默认提示音** —— 自定义 WAV 在部分 ROM 上静音，改用原生插件 `ReminderChannelPlugin` 建的 `bililite-reminders-v2` 通道（`Settings.System.DEFAULT_NOTIFICATION_URI`），并在设置页加「测试通知 / 通知设置」两个按钮。改动与 29/29 + 16/16 验证见 [21-课表精简与通知声音.md](21-课表精简与通知声音.md)。**原生侧第二次改动**（新增 1 个 Java 插件、删掉 `res/raw/bililite_reminder.wav`）。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 18 / versionName 0.4.14 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；包内**没有** `res/raw/bililite_reminder.wav`，`classes4.dex` 含 `ReminderChannel` / `bililite-reminders-v2`，权限含 `SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM` / `RECEIVE_BOOT_COMPLETED` / `WAKE_LOCK` / `POST_NOTIFICATIONS`。

## 更早的产物：`BiliLite-0.4.13-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.13-debug.apk` |
| 大小 | 4,169,861 B（0.4.12 是 4,117,107 B；+52,754 B 是通知插件与提示音） |
| SHA-256 | `c590aa884e349f6c46cba46a5718693bfd28b8a5bdfc24ad7eb2c69b277fd24e` |
| package | `com.bililite.app` |
| versionCode / versionName | `17` / `0.4.13` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 6.87s + `cap sync` 0.78s；增量 `assembleDebug` **12s**（290 tasks / 23 executed）；`clean assembleDebug` 冷构建 **46s**（302 tasks / 252 executed，复跑一次 42s） |
| 可复现 | 两次 `clean` 后重建的 APK 与仓库产物 sha256 **完全相同** |

## 更早的产物：`BiliLite-0.4.12-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.12-debug.apk` |
| 大小 | 4,117,107 B（0.4.11 是 4,105,236 B） |
| SHA-256 | `4a2aa44cf24260207cfaa6bd10f9f08bc25ced0baa41a45454688cf60427162f` |
| package | `com.bililite.app` |
| versionCode / versionName | `16` / `0.4.12` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 7.44s + `cap sync` 0.81s；增量 `assembleDebug` **52s**（264 tasks / 29 executed）；`clean assembleDebug` 冷构建 **1m 20s**（275 tasks / 230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.13 = 三项（本机定制 + 修复，上游没有）：**提醒能出 App** —— 专注/习惯/课表的到点提醒除 App 内卡片外，还会经 `@capacitor/local-notifications` 排进安卓系统通知（App 退后台/锁屏也能收到），带自定义提示音 `res/raw/bililite_reminder.wav`，点通知直接跳对应页面；App 内提醒卡片改到**屏幕最右下角**（出现时右下角刷新浮钮让位）；**修备份 bug** —— 安卓上「写入 JSON 备份」不再被「请先选择备份目录」拦住（直接写 Documents/Cache 后弹系统「保存到」）；**学习页瘦身** —— 删掉标题行、三张统计卡、「导出 JSON」「清空」按钮。改动与 13/13 验证见 [20-系统通知与备份修复.md](20-系统通知与备份修复.md)。**这一版原生侧首次有改动**（新增通知插件、提示音资源与精确闹钟权限）。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 17 / versionName 0.4.13 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；含 `res/raw/bililite_reminder.wav`（28,708 B），权限含 `SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM` / `RECEIVE_BOOT_COMPLETED` / `WAKE_LOCK` / `POST_NOTIFICATIONS`，dex 里能搜到 local-notifications 插件类。
**专注目标可设多个提醒时间**（每目标最多 8 个，到点弹右下角卡片）；**习惯打卡弹打卡心得**（可选填、存进打卡记录、日志可见），习惯到点提醒也从「6 秒 toast / 系统通知」改成**右下角常驻卡片**；**新增周课表**（7 列、可关联 B 站视频与专注目标、到点提醒）。改动与 27/27 + 19/19 验证见 [19-多提醒-打卡心得与课表.md](19-多提醒-打卡心得与课表.md)。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 16 / versionName 0.4.12 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；原生侧仍与 0.4.4 官方产物逐字节相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.11-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.11-debug.apk` |
| 大小 | 4,105,236 B |
| SHA-256 | `36210b14fffce2cb3dc56e62e9dbffebe7731999b14f6d45317e26edc7ea494a` |
| versionCode / versionName | `15` / `0.4.11` |
| 构建 | web `npm run build` 7.09s + `cap sync` 0.74s；增量 `assembleDebug` 36s；`clean assembleDebug` 冷构建 57s |
| 说明 | 退出播放页后再次播放接着上次的进度，见 [18-退出后继续上次进度.md](18-退出后继续上次进度.md) |

## 更早的产物：`BiliLite-0.4.10-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.10-debug.apk` |
| 大小 | 4,105,161 B（0.4.9 是 4,105,445 B） |
| SHA-256 | `ff69103ddef60fa82b93687a9d48b83f026a931afed6d8b693b82cb7bc37cc73` |
| package | `com.bililite.app` |
| versionCode / versionName | `14` / `0.4.10` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v3.1/v4 false） |
| 构建 | web `npm run build` 9.28s + `cap sync` 0.99s；增量 `assembleDebug` **57s**（264 tasks / 29 executed）；`clean assembleDebug` 冷构建 **1m46s**（275 tasks / 230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.10 = 0.4.9 + 一处本机删减（上游没有）：**删掉「自带的专注目标」**——不再用 阅读/刷题/看课/整理笔记 四个默认值自动创建目标（全新安装列表为空），旧版本留下的这四个预设升级后一次性清掉（`focusPresetsCleared` 标记），并删掉两处「恢复默认」入口。改动与 11/11 验证见 [17-删除自带专注目标.md](17-删除自带专注目标.md)。

## 更早的产物：`BiliLite-0.4.9-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.9-debug.apk` |
| 大小 | 4,105,445 B（0.4.8 是 4,108,755 B，少了一个首页 chunk） |
| SHA-256 | `37e15de561925ca4ab53c643d456f9a2017e4a4c27af21ed0dd07db93fec0c3f` |
| package | `com.bililite.app` |
| versionCode / versionName | `13` / `0.4.9` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v4 false） |
| 构建 | web `npm run build` 7.90s + `cap sync` 0.96s；增量 `assembleDebug` **57s**（264 tasks / 29 executed）；`clean assembleDebug` 冷构建 **54s**（275 tasks / 230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.9 = 0.4.8 + 一处本机删减（上游没有）：**删除「首页」**——左侧导航条目、`/` 路由、`views/HomeView.vue` 文件全删，打开 App 直接进「学习」页；`#/` 与旧地址 `#/home` 都自动落到 `#/learn`。改动、影响与 10/10 验证见 [16-删除首页.md](16-删除首页.md)。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 13 / versionName 0.4.9 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；包内**没有** HomeView chunk、没有 `HomeView` 字样，版本串只有 0.4.9；`LearnView` chunk 含「去搜索找视频」、`VideoView` chunk 含「回学习」；原生侧仍与 0.4.4 官方产物逐字节相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.8-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.8-debug.apk` |
| 大小 | 4,108,755 B（官方 0.4.4 APK 是 4,104,456 B） |
| SHA-256 | `bb61006c654f1d49eb04bee9fe9cdc8a3fd35ffc51310d9c45c94de041e20ca1` |
| package | `com.bililite.app` |
| versionCode / versionName | `12` / `0.4.8` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v4 false） |
| 构建 | web `npm run build` 12.39s + `cap sync` 1.34s；增量 `assembleDebug` **1m20s**（264 tasks / 29 executed）；`clean assembleDebug` 冷构建 **2m15s**（275 tasks / 230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.8 = 0.4.7 + 一处本机定制（上游没有）：**离开播放页时视频自动缩成右下角小圆并暂停**——点左侧导航、首页卡片、返回等任何页面切换都会触发；点小圆回播放页从暂停处**自动继续播**；同页换分P、换视频、刷新/关窗口、拉流失败都不触发。改动与 18/18 验证见 [15-离开播放页自动暂停小窗.md](15-离开播放页自动暂停小窗.md)。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 12 / versionName 0.4.8 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；包内无 `jumpNote`，含「视频已缩到右下角小圆圈并暂停」「已暂停 · 点一下回到视频页继续看」，版本串只有 0.4.8；原生侧与 0.4.4 产物仍逐字节相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.7-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.7-debug.apk` |
| 大小 | 4,108,456 B（官方 0.4.4 APK 是 4,104,456 B） |
| SHA-256 | `bee3d8169cc0d0db914c12b51799dfbb76a4138ac588a78501e43017e5d9f8bc` |
| package | `com.bililite.app` |
| versionCode / versionName | `11` / `0.4.7` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2（v3/v4 false） |
| 构建 | 增量 `assembleDebug` **1m03s**（264 tasks / 29 executed）；`clean assembleDebug` 冷构建 **1m02s**（275 tasks / 230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.7 = 0.4.6 + 两处界面调整（上游没有）：①笔记行去掉「▶ 跳转」按钮（用户要「完全不要跳转」），删除按钮挪到整行最右；②播放页「小窗播放」文字按钮改成圆形图标入口，播放中的视频从长方形小窗改成右下角 **112×112 圆形气泡**——点气泡回到播放页并从当前进度继续、可拖动、跨页面常驻、右上角 × 关闭。改动与 17/17 验证见 [14-小窗圆形气泡与笔记行按钮.md](14-小窗圆形气泡与笔记行按钮.md)。

校验：`aapt2 dump badging` = package `com.bililite.app` / versionCode 11 / versionName 0.4.7 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；包内 JS 已无 `jumpNote`，有 `note-del`/`mini-entry`/`mp-ring`，版本串只有 0.4.7；原生侧与 0.4.4 产物仍逐字节相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.6-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.6-debug.apk` |
| 大小 | 4,109,055 B（官方 0.4.4 APK 是 4,104,456 B） |
| SHA-256 | `b34d26d539fa93c62032c661ac5147c681dbe846d27472e381fa74f5c7da16c8` |
| package | `com.bililite.app` |
| versionCode / versionName | `10` / `0.4.6` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2 |
| 构建 | 增量 `assembleDebug` 1m03s；`clean assembleDebug` 冷构建 **1m49s**（275 tasks，230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.6 = 0.4.5 + 备份交互修正与导入恢复（上游没有）：安卓上不再显示名不副实的「备份目录 / 打开」（隐藏后改成「备份位置」说明），新增「恢复学习数据 → 打开 JSON 备份…」，选一份导出的 `.json` 与现有数据**合并**恢复（进度按 `updatedAt` 取新、每日时长取大、清单按 `bvid` 取新、笔记按 `bvid+cid+at+text` 去重）。改动与验证见 [13-备份打开与导入恢复.md](13-备份打开与导入恢复.md)。校验：`aapt dump badging` versionCode 10 / versionName 0.4.6 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；原生侧与 0.4.4 产物相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.5-debug.apk`（本机构建）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.5-debug.apk` |
| 大小 | 4,107,722 B（官方 0.4.4 APK 是 4,104,456 B） |
| SHA-256 | `9f0bda8d9e9a74810dd55815fb74b4f2169a539c2b67da18ba15a6890186e6c4` |
| package | `com.bililite.app` |
| versionCode / versionName | `9` / `0.4.5` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2 |
| 构建 | 增量 `assembleDebug` 16s（264 tasks，29 executed）；`clean assembleDebug` 冷构建 **1m 02s**（275 tasks，230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.5 = 0.4.4 + 两项本机改动（上游没有）：笔记按 `bvid + cid`（分P）独立、输入框改多行 textarea（回车换行，Ctrl+Enter 或「保存」按钮写入）。改动、验证与升级说明见 [12-笔记按分P独立.md](12-笔记按分P独立.md)。校验：`aapt dump badging` versionCode 9 / versionName 0.4.5 / minSdk 22 / target 34；`apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致（`diff -r` 只多 `cordova.js` / `cordova_plugins.js`）；原生侧与 0.4.4 产物相同（只有 web 层与版本号变）。

## 更早的产物：`BiliLite-0.4.4-debug.apk`

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.4-debug.apk` |
| 大小 | 4,107,559 B（官方 0.4.4 APK 是 4,104,456 B） |
| SHA-256 | `d7ceccfe86aa17e582b7b380c26f337acb62e1dd0e09bf4ad031004e5fcc81c0` |
| package | `com.bililite.app` |
| versionCode / versionName | `8` / `0.4.4` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2 |
| 构建 | 增量 `assembleDebug` 55s（264 tasks，29 executed）；`clean assembleDebug` 冷构建 **1m50s**（275 tasks，230 executed） |
| 可复现 | `clean` 后重建的 APK 与增量构建 sha256 **完全相同** |

0.4.4 相对 0.4.3 只同步了 3 处版本号 + 1 处安卓剧场模式 CSS 修复（上游 `v0.4.4`），过程、逐条目比对与校验细节见 [11-0.4.4同步记录.md](11-0.4.4同步记录.md)。要点：

- `aapt dump badging`：versionCode `8` / versionName `0.4.4` / minSdk 22 / target 34 / label `BiliLite`；
- `apksigner verify` v1+v2 通过；`zipalign -c -p 4` 通过；APK 内 `assets/public` 与 `app/dist` 逐字节一致；
- **与官方 0.4.4 APK 逐条目比对**（排除 `assets/public` 与 `META-INF`）：445 个条目中 444 个 sha256 相同，唯一差异是 `assets/capacitor.config.json` 的 `webDir`（`dist` vs `www`，还原工程刻意保留）；4 个 `classes*.dex` / `AndroidManifest.xml` / `resources.arsc` 与官方**逐字节相同**。

## 首次出包记录：`BiliLite-0.4.3-debug.apk`（2026-10-25）

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.3-debug.apk`（仓库内保留作对照） |
| 大小 | 4,107,542 B（官方 0.4.3 APK 是 4,104,453 B） |
| SHA-256 | `b4fd3333abe25a1e2881ca142ee187ad7bca0d015398c4cd81babb0e7350abe3` |
| package | `com.bililite.app` |
| versionCode / versionName | `7` / `0.4.3` |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | debug，CN=Android Debug，APK Signature Scheme v1 + v2 |
| 构建 | `./gradlew assembleDebug`，BUILD SUCCESSFUL in 4m 39s，264 tasks |

构建来源：`app/`（还原工程）→ `npm run build` → `npm run sync` → `app/android`（官方 Gradle 工程）→ `gradlew assembleDebug`。中间产物在 `app/android/app/build/outputs/apk/debug/app-debug.apk`。

## 校验结果

```bash
# 包信息
aapt dump badging BiliLite-0.4.4-debug.apk
#   package: name='com.bililite.app' versionCode='8' versionName='0.4.4'
#   sdkVersion:'22'  targetSdkVersion:'34'  application-label:'BiliLite'

# 签名
apksigner verify --verbose BiliLite-0.4.4-debug.apk
#   Verified using v1 scheme (JAR signing): true
#   Verified using v2 scheme (APK Signature Scheme v2): true

# 对齐（resources.arsc 必须 4 字节对齐且不压缩，Android 11+ 强制检查）
zipalign -c -p 4 BiliLite-0.4.4-debug.apk   # → 通过
# zip 检查：resources.arsc compress_type=0（stored）296,232 B

# web 资源与本工程构建产物逐字节一致
unzip -q BiliLite-0.4.4-debug.apk 'assets/public/*'
diff -r assets/public app/dist   # → 无差异
```

0.4.4 出包后原生侧与官方 APK 的关系变了：`classes.dex`（及 `classes2/3/4.dex`）、`AndroidManifest.xml`、`resources.arsc`、`res/**` 与官方 0.4.4 APK **逐字节相同**，唯一差异是 `assets/capacitor.config.json` 的 `webDir`（`dist` vs `www`，还原工程刻意保留）——逐条目比对见 [11-0.4.4同步记录.md](11-0.4.4同步记录.md)。0.4.3 首次出包时这几项与官方不同（当时是本地重新编译、AGP 版本与签名顺序不同），属正常。

## 构建环境（aarch64、无 root、无 Java/SDK 的机器上从零搭出来）

这台机器是 aarch64、非 root、起初没有 JDK / Android SDK，且 `apt-get` 安装需要 root。做法是全部解压到 `/opt/toolchain` 用户目录，不碰系统：

| 组件 | 版本 / 做法 |
|---|---|
| JDK | Temurin **17.0.13** aarch64（Gradle 8.2.1 不支持 JDK 21；Debian 只提供 21，且其 `java.security` 在 `/etc` 下，解压后不可用） |
| Android SDK | cmdline-tools **12.0** → `sdkmanager "platforms;android-34" "build-tools;34.0.0"`（sdkmanager 必须用 JDK 17 跑，JDK 21 的 Debian 包会抛 `JceSecurity` 异常） |
| Gradle | wrapper 自动下载 `gradle-8.2.1-bin.zip`（约 130 MB），依赖从 Google Maven 拉取（缓存约 540 MB） |
| aapt2 | **关键坑**：Google 的 aapt2 只有 x86_64 版。用 `qemu-x86_64-static` + amd64 glibc rootfs（`/opt/x86root`：libc6 / libstdc++6 / libgcc-s1 / zlib1g 的 amd64 deb 解压）跑 `build-tools/34.0.0/aapt2`，再通过 AGP 的 `-Pandroid.aapt2FromMavenOverride=` 指过去（脚本见 `tools/build/aapt2-qemu.sh`） |
| 内存 | 主机剩余内存不足 1 GB，用 `-Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=320m"` 临时覆盖（增量构建可用 `-Xmx1200m`），不改 `app/android/gradle.properties` 里的 `-Xmx2560m` |

复现命令（0.4.4 实测通过的形态）：

```bash
cd app
npm run build && npm run typecheck
npm run sync    # = cap sync android

cd android
printf 'sdk.dir=/opt/android-sdk\n' > local.properties
JAVA_HOME=/opt/toolchain/jdk17 PATH=/opt/toolchain/jdk17/bin:$PATH \
GRADLE_USER_HOME=/tmp/gradle-home ./gradlew --no-daemon --max-workers=2 --offline \
  -Pandroid.aapt2FromMavenOverride=/opt/toolchain/aapt2-bin/aapt2 \
  -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=320m -Dfile.encoding=UTF-8" \
  clean assembleDebug
# 产物：app/android/app/build/outputs/apk/debug/app-debug.apk
```

aarch64 上跑之前要把 qemu 加进 PATH（`export PATH=/opt/toolchain/usr/bin:$PATH`，`qemu-x86_64-static` 在 `/opt/toolchain/usr/bin`），aapt2 代理也可换成 `tools/build/aapt2-qemu.sh`；x86_64 机器上不需要 qemu，直接 `tools/build/build-apk.sh`（JDK 17 + Android SDK 即可）。本沙箱 uid 在 `/etc/passwd` 里没有条目，`cap sync` 会抛 `uv_os_get_passwd returned ENOENT`，用 `NODE_OPTIONS="--require /tmp/patch-userinfo.cjs"` 兜一下（普通机器不需要）。

## 备用出包方案（不需要 JDK / Gradle / aapt2）

aarch64 上如果不想折腾 qemu，也可以「重打包」：官方 APK 的原生壳（classes.dex、资源、Manifest）与我们的壳完全相同，只要把 `assets/public` 换成自己构建的产物再重签：

```bash
python3 tools/build/repack-apk.py \
  --base .work/apk-0.4.4/BiliLite-0.4.4-android-debug.apk \
  --web  app/dist \
  --out  /tmp/repacked-unsigned.apk
zipalign -p -f 4 /tmp/repacked-unsigned.apk /tmp/repacked-aligned.apk
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android \
  --min-sdk-version 22 --out BiliLite-0.4.4-repacked.apk /tmp/repacked-aligned.apk
```

此方案在 0.4.3 上实测通过（3,781,178 B，签名/对齐/安装校验同样通过；`classes.dex`、`AndroidManifest.xml`、`resources.arsc` 与官方 APK 逐字节相同），适合只改了 web 资源、想快速出包的场景。注意重打包产物的原生侧就等于官方包，出包后仍要做一遍 `apksigner verify` / `zipalign -c` 和 web 资源 diff。

## 安装

**浏览器直接下载**（本机 DSH Web 上装了 `@local/download-route` 插件，源码在 `tools/dsh-download-route/`，把工作目录做成只读下载路由；只在回环地址下用）：

**固定文件名入口（推荐，方便覆盖本地那份）**：`http://127.0.0.1:3080/dl/BiliLite-latest.apk`。它指向仓库根的软链 `BiliLite-latest.apk` → 版本号最大的产物，重复下载得到的是同名文件（选「替换」就覆盖了旧的）。每次出完新包跑一次 `tools/build/link-latest-apk.sh` 刷新软链即可。

```
http://127.0.0.1:3080/dl/BiliLite-latest.apk        # ★ 固定名，指向最新版本（软链）
http://127.0.0.1:3080/dl/BiliLite-0.4.99-debug.apk  # 最新（带版本号）
http://127.0.0.1:3080/dl/BiliLite-0.4.19-debug.apk  # 上一版
http://127.0.0.1:3080/dl/BiliLite-0.4.18-debug.apk  # 上一版
http://127.0.0.1:3080/dl/BiliLite-0.4.17-debug.apk  # 上一版
http://127.0.0.1:3080/dl/BiliLite-0.4.16-debug.apk  # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.15-debug.apk  # 上一版
http://127.0.0.1:3080/dl/BiliLite-0.4.14-debug.apk  # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.13-debug.apk  # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.12-debug.apk  # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.11-debug.apk  # 上一版
http://127.0.0.1:3080/dl/BiliLite-0.4.10-debug.apk  # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.9-debug.apk   # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.8-debug.apk   # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.7-debug.apk   # 旧版本也留着
http://127.0.0.1:3080/dl/BiliLite-0.4.6-debug.apk
http://127.0.0.1:3080/dl/BiliLite-0.4.5-debug.apk
```

地址栏回车即下载（`Content-Disposition: attachment`，MIME `application/vnd.android.package-archive`，4,108,755 B，sha256 `bb61006c…`）。路由只允许 `config.dir`（默认 `/root/学习软件`）内的相对路径，`..` 穿越返回 403。

**adb / 拷贝**：

```bash
adb install -r BiliLite-0.4.20-debug.apk
# 或拷到手机点安装（需允许「安装未知来源应用」）
```

注意：与官方 APK **包名相同、签名不同**，手机上已装官方 0.4.3/0.4.4 的话会报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`，需要先卸载官方版（卸载会清掉该应用本地数据）；装的是本仓库 0.4.3–0.4.19 产物的可以直接覆盖升级（同 debug 签名，versionCode 24 > 23 > 22 > 21 > 20 > 19 > 18 > 17 > 16 > 15 > 14 > 13 > 12 > 11 > 10 > 9 > 8 > 7）。

## 未验证

- 真机启动、登录、播放（B 站接口需要外网与本机 cookie）；
- 沉浸式全屏与画中画（`ImmersivePlugin` / `PipPlugin`）没有真机可测；
- 本机没有 `adb`/模拟器，安装与首启未实测，只做了 apksigner/zipalign/aapt 层面的静态校验。

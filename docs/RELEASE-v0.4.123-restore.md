# BiliLite 0.4.123（本机构建）—— 还原工程 + 可安装 APK

> 基于官方 **BiliLite 0.4.4** Android APK 的逐函数重写工程（Vue 3 + TypeScript + Capacitor），原生层保持官方 Gradle 工程结构。本仓库里的 APK 由本机工具链实际构建、与源码一一对应。

## 这一版：分P 列表弹层移到按钮正上方展开

**用户反馈**（截图 + 原话）：点击打开的分P列表放在点击打开的上方，先出图片展示看看效果。

**0.4.123 的改法**（纯 CSS，一处）：

- `app/src/styles/global.css` 的 `.parts-pop`：`right: 0; top: auto; bottom: calc(100% + 8px); transform: none;`，最大高度 `min(62vh, 480px)`。
- 效果：点「共 NP · 当前 Pxx」按钮后，弹层**底边贴按钮上沿上方 8px、右边缘与按钮对齐、向上生长**；不再盖住视频区中部和触发按钮。
- 筛选、当前项高亮、跳到当前、选中切换分P 等交互与 `PartList.vue` / `VideoView.vue` 逻辑一行未改；窄屏（≤720px）仍为底部弹层；原生侧一行未改。

**验证**：新增 `check-partpop.mjs` **19/19**（155P mock 视频、几何断言：gap=8px、右对齐、不压按钮、宽 400、完整在视口内、筛选/跳到当前/关闭/选P）；回归 21 个浏览器脚本 + 5 个单测全过（`check-play99` 8/8、`check-resume107` 17/17、`check-nextpart` 17/17、`check-embedded112` 30/30、`check-notesfold` 19/19、`check-notespage` 24/24、`check-continue` 21/21、`check-learn108` 23/23、`check-learn109` 21/21、`check-nohome` 10/10、`check-local19` 13/13、`check-share` 14/14、`check-update` 32/32、`check-countup` 36/36、`check-sidepomo` 24/24、`check-login98` 15/15、`check-noach` 13/13、`check-backup` 55/55、`check-quote` 19/19、`check-nocomment` 14/14、`check-partpop` 19/19；`test-buffered` 17/17、`test-quality`、`test-update-parse`、`test-quotes` 19/19、`test-timeout` 8/8）；`vue-tsc` 0 错、`npm run build` ✓；两次 `clean assembleDebug` 同 sha。

## 之前版本的定制（最近几版）

| 版本 | 内容 |
| --- | --- |
| 0.4.122 | 修复播完/切下一分P 跳到上一分P 位置（换分P 不再把上一P 进度写到下一P；旧脏记录自愈） |
| 0.4.121 | 侧栏番茄钟只留卡片一个按钮：开始专注 ↔ 结束专注（结束需确认）/ 跳过休息 |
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

更早的发布记录见 [docs/09](09-生成可安装APK.md)。

## 资产

| 文件 | 大小 | sha256 |
| --- | --- | --- |
| `BiliLite-0.4.123-debug.apk` | 8,179,236 B | `8c682e4d8c5e52270bdd5b9a5f2991eb0b854c4b161d26fd5adb13ae554b997c` |
| `BiliLite-latest.apk` | → 0.4.123 的软链 | 同上 |

- 包名 `com.bililite.app`，versionCode **127** / versionName **0.4.123**，minSdk 22 / target 34 / compileSdk 34。
- debug 签名（v1 JAR + v2）；`zipalign -c -p 4` 通过；两次 `clean assembleDebug`（1m27s / 44s）同 sha。
- 下载：`http://127.0.0.1:3080/dl/BiliLite-0.4.123-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`）；应用内「检查更新」读 `update.json` 也是这一版。

## 安装与升级

- 覆盖安装即可（同 debug 签名；数据保留）。在 0.4.122 及更早的本机构建上直接升，不需要卸载。
- 官方版（不同签名）需先卸载再装，会清数据，请先在「设置 → 数据」导出备份。

## 校验

```bash
aapt2 dump badging BiliLite-0.4.123-debug.apk | head -2
# package: name='com.bililite.app' versionCode='127' versionName='0.4.123' …
apksigner verify --verbose BiliLite-0.4.123-debug.apk   # v1 true / v2 true
sha256sum BiliLite-0.4.123-debug.apk                    # 8c682e4d8c5e52270bdd5b9a5f2991eb0b854c4b161d26fd5adb13ae554b997c
```

## 已知限制

- 弹层固定向上展开，没有做「上方空间不够就向下翻」的自适应；按钮贴近视口顶部时弹层会被视口截断（正常滚动位置下按钮在视频下方，足够放下 480px 面板）。
- 窄屏（≤720px）仍是底部弹层，本次未改。
- 本版仅改 CSS；真机未额外验证，若对齐/遮挡与截图不同可反馈。

## 免责声明

本软件仅用于个人学习用途，不提供任何下载、破解或绕过大会员能力；所有视频、音频均直接来自 B 站官方接口，版权归原作者所有。登录凭证（Cookie）用系统 DPAPI 加密后保存在本机，不会上传到任何第三方服务器。

# BiliLite 0.4.121（本机构建）· Release 说明

> 仓库：`1suien/BiliLite` 分支 `restore/android-0.4.3`
> 上一版：`v0.4.120-restore`（侧栏番茄钟按钮改「开始专注」）

## 这一版改什么

**侧栏番茄钟只保留卡片上一个按钮：开始专注 ↔ 结束专注**（用户原话「删除下面的开始专注，上面的一个开始专注再次点击结束专注」+「开始专注按钮显示在暂停位置」）：

- `app/src/components/SidePomodoro.vue` 的 `[data-side-pomo-toggle]`（原来「开始 / 暂停」的位置）：
  - 空闲显示「开始专注」；进行中显示「结束专注」（点它 → 全局确认框「结束这次专注？」→ 确认后结束这一轮并记入专注记录；30 秒以内不记）；休息中显示「跳过休息」。
  - 文案统一用 `pomo.primaryLabel`，动作统一走 `pomo.primaryAction()`，不再有单独的「暂停」。
- 展开面板里重复的「开始专注」按钮（`data-side-pomo-primary`）已删除，面板底部只保留「全屏」按钮。
- 其余不变：与专注目标共用计时、展开面板的模式 / 目标 / 时长 / 重置、全屏圆环、学习页专注目标与专注记录。
- 顺带：版本号 bump 到 0.4.121（versionCode 125）。

## 资产

| 项目 | 值 |
|---|---|
| 文件 | `BiliLite-0.4.121-debug.apk` |
| 大小 | 8,179,243 B |
| sha256 | `44d54f12dc7c5c85dadcabe730bdeffcc2aa90e67c4bd9525c6262ccd87cb094` |
| 包名 / 版本 | `com.bililite.app` / versionCode 125 / versionName 0.4.121 |
| 下载 | `http://127.0.0.1:3080/dl/BiliLite-0.4.121-debug.apk`（固定名 `.../dl/BiliLite-latest.apk`） |

## 安装 / 升级

- 同 debug 签名：直接覆盖安装 0.4.4–0.4.120 的构建，数据保留；官方版需先卸载。
- 首次点「结束专注」会弹确认框，确认后才会记入专注记录。

## 验证

- `check-sidepomo` **24/24**、`check-countup` **36/36**；回归 `check-nohome` / `check-learn108` / `check-learn109` / `check-update` / `check-share` / `check-continue` 全过。
- `vue-tsc` 0 错、`npm run build` ✓ 8.91s、`cap sync` 1.5s；两次 `clean assembleDebug`（32s / 33s）同一 sha256。
- `aapt2 dump badging`：versionCode 125 / versionName 0.4.121 / sdk 22 / target 34；`apksigner verify` v1 + v2 true；`zipalign -c -p 4` 通过；包内版本串只有 0.4.121。

## 已知限制

- 侧栏卡片不再提供「暂停」，运行中只有「结束专注」（休息时「跳过休息」）；中途取消确认不计入、计时继续走。
- 真机未额外验证（改动只在侧栏组件 + 确认框流程）。

## 免责声明

仅用于个人学习用途，不提供任何下载、破解或绕过大会员能力；所有视频、音频均直接来自 B 站官方接口，版权归原作者所有。

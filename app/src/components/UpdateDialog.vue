<script setup lang="ts">
/**
 * 「发现新版本」弹窗（本机构建 0.4.119）
 *
 * 0.4.66 起是底部一条更新条；0.4.119 按用户要求改成**居中弹窗**（参考另一款 BiliLite 的更新弹窗）：
 * - 标题「发现新版本 vX.Y.Z」+ 当前版本 / 安装包大小；
 * - 「更新内容」逐条列出（GitHub Release 的要点 / 本机清单的 notes）；
 * - 主按钮「下载并安装」（下载时显示进度条与百分比）、下面「稍后」「忽略此版本」；
 * - 打不开时给一个「用浏览器下载」的兜底链接。
 * 逻辑都在 stores/update（检查、频控、下载、校验、拉起安装）。
 */
import { computed } from 'vue'
import { bili } from '@/bridge'
import { RELEASE_PAGE, useUpdateStore } from '@/stores/update'

const st = useUpdateStore()

const percent = computed(() => {
  const { received, total } = st.progress
  if (!total) return 0
  return Math.min(100, Math.round((received / total) * 100))
})

function sizeText(n: number) {
  if (!n) return '—'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}

const notes = computed(() => {
  const list = (st.latest && st.latest.notes) || []
  return list.filter((n) => String(n || '').trim().length > 0).slice(0, 6)
})

const sizeLine = computed(() => {
  const cur = st.current ? `v${st.current}` : '—'
  const size = st.latest && st.latest.size ? `安装包 ${sizeText(st.latest.size)}` : '安装包大小未知'
  return `当前版本 ${cur} · ${size}`
})

const progressText = computed(() => {
  const { received, total } = st.progress
  const all = total || (st.latest && st.latest.size) || 0
  return `下载中 ${percent.value}% · ${sizeText(received)}/${sizeText(all)}`
})
</script>

<template>
  <div v-if="st.visible && st.latest" class="update-mask" @click.self="st.later()">
    <div class="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title" data-update-dialog>
      <div class="ud-head">
        <h3 id="update-title">发现新版本 <b>{{ st.latest.versionName }}</b></h3>
        <button class="ud-x" title="稍后" aria-label="关闭" :disabled="st.downloading" @click="st.later()">×</button>
      </div>
      <div class="ud-sub" data-update-sub>{{ sizeLine }}</div>

      <div class="ud-notes-head">更新内容</div>
      <div class="ud-notes">
        <div class="ud-ver">BiliLite v{{ st.latest.versionName }}</div>
        <ul v-if="notes.length">
          <li v-for="(n, i) in notes" :key="i">{{ n }}</li>
        </ul>
        <p v-else class="dim" style="margin: 0">修复了一些问题，建议更新。</p>
      </div>

      <div v-if="st.error" class="ud-err" data-update-error>{{ st.error }}</div>

      <div v-if="st.downloading" class="ud-prog" data-update-prog>
        <div class="ud-prog-bar"><i :style="{ width: percent + '%' }" /></div>
        <span class="ud-prog-text">{{ progressText }}</span>
      </div>

      <button class="btn primary ud-main-btn" data-update-install :disabled="st.downloading" @click="st.downloadAndInstall()">
        {{ st.downloading ? '下载中…' : '下载并安装' }}
      </button>

      <div class="ud-links">
        <button class="ud-link" data-update-later :disabled="st.downloading" @click="st.later()">稍后</button>
        <button class="ud-link" data-update-skip :disabled="st.downloading" title="这个版本不再提示" @click="st.skip()">忽略此版本</button>
      </div>

      <div class="ud-web-row">
        <button class="ud-link ud-web" data-update-web @click="bili.sys.openExternal(RELEASE_PAGE).catch(() => {})">
          下载不成功？用浏览器打开下载页
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 学习页：概览统计 + 专注目标/记录 + 继续学习横排
 * 还原自 reference/decompiled/js/LearnView-ByneIRdr.js 的 LearnView 组件。
 *
 * 本机 0.4.108：删掉「专注目标的计时区」与「学习进度/学习清单」两块（番茄钟统一走左侧栏/全屏圆环，
 * 看完没看完的视频统一看顶部「继续学习」横排，卡片右上角加了删除按钮）。
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import BiliImage from '@/components/BiliImage.vue'
import FocusPanel from '@/components/FocusPanel.vue'
import FocusOverview from '@/components/FocusOverview.vue'
import FocusRecords from '@/components/FocusRecords.vue'
import { usePomodoroStore } from '@/stores/pomodoro'
import { useLearnStore } from '@/stores/learn'
import { useUiStore } from '@/stores/ui'
import { db } from '@/db'
import { formatClock } from '@/utils/format'
import type { ProgressRecord } from '@/types'

const router = useRouter()
const learn = useLearnStore()
const ui = useUiStore()
const pomo = usePomodoroStore()

/** 本地数据读完之前先显示 loading */
const ready = ref(false)

/**
 * 本机 0.4.107：学习页顶部「继续学习」横排（看到一半、没看完的视频）
 * 本机 0.4.116/0.4.117：
 *   - 0.4.116：不再 `.slice(0, 6)` 截 6 条，所有合集（bvid）都显示，横排可左右滑；
 *   - 0.4.117：一个合集（同一个 bvid 的多个分P）只保留「最近一次有进度」的那一集——
 *     先过滤掉已看完（completed）和只看 ≤3 秒的记录，再按 bvid 去重（learn.list 已按最近观看倒序）。
 *     这样手滑点开同视频另一个只看了几秒的分P 不会把原来有进度的分P顶掉（不会「记录突然消失」），
 *     也不会把同一合集的多集都摆出来。
 */
const continueList = computed(() => {
  const seen = new Set<string>()
  const out: ProgressRecord[] = []
  for (const p of learn.list) {
    if (p.completed || (p.seconds || 0) <= 3) continue
    const key = p.bvid || p.key
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out
})
/** 观看进度 0~1 */
function progressOf(p: ProgressRecord) {
  return p.duration ? Math.min(1, p.seconds / p.duration) : 0
}

function openVideo(p: ProgressRecord) {
  router.push({ name: 'video', params: { bvid: p.bvid }, query: { cid: p.cid } })
}

async function removeRecord(p: ProgressRecord) {
  if (!(await ui.confirm('删除这条学习记录？', '删除后该视频的进度会清零，也不再出现在「继续学习」里。'))) return
  try {
    await db.progress.delete(p.key)
    await learn.init(true)
    ui.ok('已删除记录')
  } catch (e: any) {
    ui.err(e.message)
  }
}

onMounted(async () => {
  try {
    await learn.init(true)
  } catch (e: any) {
    ui.err(e.message)
  }
  // 番茄钟 store 的 init 负责跨天重置 + 读取专注记录
  pomo.init()
  ready.value = true
})
</script>

<template>
  <div>
    <!-- 本机 0.4.107：继续学习横排（借鉴别人的软件：退出后下次点一下就能接着看）；0.4.108 每张卡加删除按钮 -->
    <section v-if="ready && continueList.length" class="continue-sec" data-continue-row>
      <div class="continue-head">
        <h2>继续学习</h2>
      </div>
      <div class="continue-scroll">
        <div
          v-for="p in continueList"
          :key="p.key"
          class="continue-card"
          data-continue-card
          role="button"
          tabindex="0"
          :title="`继续播放：${p.title || p.bvid}`"
          @click="openVideo(p)"
          @keydown.enter="openVideo(p)"
        >
          <div class="continue-thumb">
            <BiliImage :src="p.cover" :alt="p.title || p.bvid" />
            <span class="continue-badge">{{ Math.round(progressOf(p) * 100) }}%</span>
            <button
              class="continue-del"
              data-continue-del
              title="删除这条观看记录"
              aria-label="删除这条观看记录"
              @click.stop="removeRecord(p)"
            >
              <Icon name="trash" :size="13" />
            </button>
          </div>
          <div class="continue-info">
            <div class="continue-title clamp-1">{{ p.title || p.bvid }}</div>
            <div class="continue-time" data-continue-time>
              看到 {{ formatClock(Math.floor(p.seconds || 0)) }} / {{ formatClock(p.duration || 0) }}
            </div>
            <div class="progress thin"><i :style="{ width: (progressOf(p) * 100).toFixed(1) + '%' }" /></div>
          </div>
        </div>
      </div>
    </section>

    <!-- 本机 0.4.109：今日统计整行全宽；「专注目标」与「专注记录」并排同一行（窄屏自动上下堆叠） -->
    <FocusOverview compact />

    <div class="learn-cols" data-learn-cols>
      <div class="learn-col learn-col-main">
        <FocusPanel />
      </div>
      <aside class="learn-col learn-col-side">
        <FocusRecords />
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* 本机 0.4.109：专注目标（左 1.6）与专注记录（右 1）同一行，等高；窄屏（≤900px）上下堆叠 */
.learn-cols {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: stretch;
}
.learn-col {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.learn-col-main :deep(.focus) {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.learn-col-main :deep(.panel.ft) {
  flex: 1;
}
.learn-col-side :deep(.rec) {
  flex: 1;
  min-height: 0;
  max-height: 560px;
  display: flex;
  flex-direction: column;
}
.learn-col-side :deep(.rec-scroll) {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
}
@media (max-width: 900px) {
  .learn-cols {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ---------- 继续学习横排（本机 0.4.107） ---------- */
.continue-sec {
  margin-bottom: 16px;
}
.continue-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}
.continue-head h2 {
  font-size: 15px;
  font-weight: 600;
  margin: 0;
}
.continue-scroll {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.continue-card {
  flex: none;
  width: 208px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  text-align: left;
  color: var(--t1);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.continue-card:hover {
  border-color: var(--brand-line);
  background: var(--card-hover);
}
.continue-card:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.continue-thumb {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  overflow: hidden;
  background: var(--soft);
}
.continue-badge {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #000000a6;
  color: #fff;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
/* 本机 0.4.108：删除这条观看记录（右上角小圆按钮，不触发卡片跳转） */
.continue-del {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: #000000a6;
  color: #fff;
  cursor: pointer;
  transition: background 0.13s, color 0.13s;
}
.continue-del:hover {
  background: var(--danger, #e5484d);
  color: #fff;
}
.continue-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.continue-title {
  font-size: 13px;
  font-weight: 500;
}
.continue-time {
  font-size: 11.5px;
  color: var(--t2);
  font-variant-numeric: tabular-nums;
}
</style>

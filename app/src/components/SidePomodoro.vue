<script setup lang="ts">
/**
 * 侧栏简易番茄钟（本机构建 0.4.102）
 *
 * 用户 12/15：「左侧添加一个简易番茄钟」；确认两点：
 *  - 与学习页「专注目标 / 开始专注」共用同一个计时（开始/暂停/重置、完成记录、到点提醒都走 pomodoro store）；
 *  - 点卡片空白处跳到学习页看完整面板。
 */
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import { usePomodoroStore } from '@/stores/pomodoro'
import { formatClock } from '@/utils/format'

const router = useRouter()
const pomo = usePomodoroStore()

/** 圆环进度：r=24 → 周长 2πr */
const RING = 2 * Math.PI * 24

const taskName = computed(() => {
  if (pomo.mode === 'break') return pomo.running ? '休息中 · 走两步' : '休息时间'
  const name = pomo.task && pomo.task.name ? String(pomo.task.name) : ''
  if (pomo.running) return name || '专注中（未绑定目标）'
  return name || '未绑定目标'
})

function goLearn() {
  if (router.currentRoute.value.path !== '/learn') void router.push('/learn')
}

onMounted(() => {
  // 与学习页同一个 store.init：补跨天重置 + 恢复上次剩余时间
  try {
    void pomo.init()
  } catch {
    /* 忽略：侧栏卡片不因为统计读取失败而消失 */
  }
})
</script>

<template>
  <div
    class="side-pomo"
    :class="{ 'is-running': pomo.running, 'is-break': pomo.mode === 'break' }"
    role="button"
    tabindex="0"
    data-side-pomo
    title="番茄钟：点卡片去学习页"
    @click="goLearn"
    @keydown.enter.prevent="goLearn"
  >
    <div class="sp-head">
      <span class="sp-title"><Icon name="clock" :size="13" /> 番茄钟</span>
      <span class="sp-mode">{{ pomo.running ? pomo.modeLabel + '中' : '已暂停' }}</span>
    </div>
    <div class="sp-main">
      <div class="sp-ring">
        <svg viewBox="0 0 56 56" aria-hidden="true">
          <circle class="sp-ring-bg" cx="28" cy="28" r="24" />
          <circle
            class="sp-ring-fg"
            cx="28"
            cy="28"
            r="24"
            :stroke-dasharray="RING.toFixed(2)"
            :stroke-dashoffset="(RING * (1 - pomo.progress)).toFixed(2)"
          />
        </svg>
        <span class="sp-clock" data-side-pomo-clock>{{ formatClock(pomo.remain) }}</span>
      </div>
      <div class="sp-info">
        <div class="sp-task" :title="taskName" data-side-pomo-task>{{ taskName }}</div>
        <div class="sp-btns">
          <button
            class="btn sm sp-toggle"
            :class="pomo.running ? 'ghost' : 'primary'"
            data-side-pomo-toggle
            :title="pomo.running ? '暂停计时' : '开始计时'"
            @click.stop="pomo.toggle()"
          >
            <Icon :name="pomo.running ? 'pause' : 'play'" :size="12" />
            {{ pomo.running ? '暂停' : '开始' }}
          </button>
          <button
            class="btn sm ghost sp-reset"
            data-side-pomo-reset
            title="重置这一轮"
            @click.stop="pomo.reset()"
          >
            <Icon name="refresh" :size="12" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.side-pomo {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 9px 10px;
  margin: 8px 0 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--soft);
  cursor: pointer;
  transition:
    border-color 0.13s,
    background 0.13s;
}
.side-pomo:hover {
  border-color: var(--brand-line);
}
.side-pomo.is-running {
  border-color: var(--brand-line);
}
.side-pomo.is-break.is-running {
  border-color: rgba(86, 211, 100, 0.5);
}
.sp-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sp-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--t1);
}
.sp-title .icon {
  color: var(--brand);
}
.side-pomo.is-break .sp-title .icon {
  color: var(--ok);
}
.sp-mode {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--t3);
  white-space: nowrap;
}
.side-pomo.is-running .sp-mode {
  color: var(--brand);
}
.side-pomo.is-break.is-running .sp-mode {
  color: var(--ok);
}
.sp-main {
  display: flex;
  align-items: center;
  gap: 9px;
}
.sp-ring {
  position: relative;
  width: 52px;
  height: 52px;
  flex: none;
}
.sp-ring svg {
  width: 52px;
  height: 52px;
  display: block;
  transform: rotate(-90deg);
}
.sp-ring-bg {
  fill: none;
  stroke: var(--line);
  stroke-width: 4.5;
}
.sp-ring-fg {
  fill: none;
  stroke: var(--brand);
  stroke-width: 4.5;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.25s linear;
}
.side-pomo.is-break .sp-ring-fg {
  stroke: var(--ok);
}
.sp-clock {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.2px;
  color: var(--t1);
}
.sp-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.sp-task {
  font-size: 11px;
  color: var(--t3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-btns {
  display: flex;
  align-items: center;
  gap: 4px;
}
.sp-toggle {
  flex: 1;
  min-width: 0;
  padding: 0 6px;
  gap: 4px;
  font-size: 11.5px;
}
.sp-reset {
  flex: none;
  width: 28px;
  min-width: 28px;
  padding: 0;
}
</style>

<script setup lang="ts">
/**
 * 侧栏简易番茄钟（本机构建 0.4.102；0.4.103 起支持正计时 + 展开全部功能）
 *
 * 用户 12/15：「左侧添加一个简易番茄钟」；确认两点：
 *  - 与学习页「专注目标 / 开始专注」共用同一个计时（开始/暂停/重置、完成记录、到点提醒都走 pomodoro store）；
 *  - 点卡片空白处跳到学习页看完整面板。
 * 用户 12/16：「番茄钟添加正计时，简易的拥有全部功能」；确认：
 *  - 正计时手动结束 = 一条「已完成」专注记录，不进休息、不响铃；
 *  - 正计时不画进度环，只显示秒表；
 *  - 侧栏小卡片可展开成完整控制区（模式切换 / 目标 / 时长 / 开始结束 / 重置 / 全屏）。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import { usePomodoroStore } from '@/stores/pomodoro'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const pomo = usePomodoroStore()
const settings = useSettingsStore()
const ui = useUiStore()

/** 圆环进度：r=24 → 周长 2πr */
const RING = 2 * Math.PI * 24
/** 展开状态记在本机 */
const EXPAND_KEY = 'study-bili-side-pomo-expand'

const expanded = ref(false)
try {
  expanded.value = localStorage.getItem(EXPAND_KEY) === '1'
} catch {
  expanded.value = false
}

/** 可选的专注目标（未归档） */
const activeTargets = computed(() => {
  const list = Array.isArray(settings.settings.focusTargets) ? settings.settings.focusTargets : []
  return list.filter((t: any) => t && !t.archived)
})
const boundName = computed(() => (pomo.task && pomo.task.name) || '')

const taskName = computed(() => {
  if (pomo.clockMode !== 'countup' && pomo.mode === 'break') {
    return pomo.running ? '休息中 · 走两步' : '休息时间'
  }
  const name = pomo.task && pomo.task.name ? String(pomo.task.name) : ''
  if (pomo.running) return name || '专注中（未绑定目标）'
  return name || '未绑定目标'
})

function goLearn() {
  if (router.currentRoute.value.path !== '/learn') void router.push('/learn')
}

function toggleExpand() {
  expanded.value = !expanded.value
  try {
    localStorage.setItem(EXPAND_KEY, expanded.value ? '1' : '0')
  } catch {}
}

/** 切换目标（计时中不允许换，避免中途改归属） */
function onPickTarget(e: Event) {
  const el = e.target as HTMLSelectElement
  if (pomo.running) {
    el.value = boundName.value
    ui.toast('计时进行中不能换目标，先暂停或结束')
    return
  }
  const name = String(el.value || '').trim()
  if (name) pomo.setTask({ name })
  else pomo.clearTask()
}

/** 改专注/休息时长（1~180；计时中不允许改） */
function onDuration(which: 'focus' | 'break', e: Event) {
  const el = e.target as HTMLInputElement
  if (pomo.running) {
    el.value = String(which === 'focus' ? pomo.focusMin : pomo.breakMin)
    ui.toast('计时进行中不能改时长，先暂停')
    return
  }
  const cur = which === 'focus' ? pomo.focusMin : pomo.breakMin
  const n = Math.round(Number(el.value))
  const v = Number.isFinite(n) && n >= 1 && n <= 180 ? n : cur
  el.value = String(v)
  if (v === cur) return
  pomo.setDurations(which === 'focus' ? { focusMin: v } : { breakMin: v })
  pomo.reset()
}

/** 全屏专注：去学习页并打开大圆环 */
function openFull() {
  pomo.requestFull()
  goLearn()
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
    :class="{
      'is-running': pomo.running,
      'is-break': pomo.mode === 'break' && pomo.clockMode !== 'countup',
      'is-countup': pomo.clockMode === 'countup',
      open: expanded,
    }"
    role="button"
    tabindex="0"
    data-side-pomo
    title="番茄钟：点卡片去学习页"
    @click="goLearn"
    @keydown.enter.prevent="goLearn"
  >
    <div class="sp-head">
      <span class="sp-title"><Icon name="clock" :size="13" /> 番茄钟</span>
      <span class="sp-mode" data-side-pomo-state>{{ pomo.running ? pomo.modeLabel + '中' : '已暂停' }}</span>
      <button
        class="sp-expand"
        type="button"
        :aria-expanded="expanded"
        :title="expanded ? '收起完整控制' : '展开完整控制（模式 / 目标 / 时长 / 全屏）'"
        data-side-pomo-expand
        @click.stop="toggleExpand"
      >
        <Icon name="down" :size="11" />
      </button>
    </div>

    <div class="sp-main">
      <div v-if="pomo.clockMode !== 'countup'" class="sp-ring">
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
        <span class="sp-clock mono" data-side-pomo-clock>{{ pomo.clock }}</span>
      </div>
      <div v-else class="sp-stopwatch" data-side-pomo-stopwatch title="正计时：从 0 往上走，手动结束才停">
        <span class="sp-clock mono" data-side-pomo-clock>{{ pomo.clock }}</span>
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

    <div v-if="expanded" class="sp-panel" data-side-pomo-panel @click.stop>
      <div class="sp-row">
        <span class="sp-lab">模式</span>
        <div class="sp-seg">
          <button
            class="btn sm"
            :class="pomo.clockMode === 'pomodoro' ? 'primary' : 'ghost'"
            :disabled="pomo.running"
            data-side-pomo-mode="pomodoro"
            title="倒计时番茄钟：专注 + 休息"
            @click.stop="pomo.setTimer('pomodoro')"
          >
            番茄钟
          </button>
          <button
            class="btn sm"
            :class="pomo.clockMode === 'countup' ? 'primary' : 'ghost'"
            :disabled="pomo.running"
            data-side-pomo-mode="countup"
            title="正计时：从 0 往上走，手动结束才停"
            @click.stop="pomo.setTimer('countup')"
          >
            正计时
          </button>
        </div>
      </div>

      <div class="sp-row">
        <span class="sp-lab">目标</span>
        <select
          class="input sp-select"
          :value="boundName"
          :disabled="pomo.running"
          data-side-pomo-target
          title="本轮专注绑定的目标"
          @change="onPickTarget"
        >
          <option value="">不绑定</option>
          <option v-for="t in activeTargets" :key="t.name" :value="t.name">{{ t.name }}</option>
        </select>
      </div>

      <div v-if="pomo.clockMode !== 'countup'" class="sp-row">
        <span class="sp-lab">专注</span>
        <input
          class="input sp-num mono"
          type="number"
          min="1"
          max="180"
          step="1"
          :value="pomo.focusMin"
          :disabled="pomo.running"
          data-side-pomo-focus
          title="专注时长（1~180 分钟）"
          @change="onDuration('focus', $event)"
        />
        <span class="sp-unit">分</span>
        <span class="sp-lab" style="margin-left: 4px">休息</span>
        <input
          class="input sp-num mono"
          type="number"
          min="1"
          max="180"
          step="1"
          :value="pomo.breakMin"
          :disabled="pomo.running"
          data-side-pomo-break
          title="休息时长（1~180 分钟）"
          @change="onDuration('break', $event)"
        />
        <span class="sp-unit">分</span>
      </div>

      <div class="sp-panel-btns">
        <button
          class="btn sm primary"
          data-side-pomo-primary
          title="开始 / 结束这一轮（结束会确认并记进专注记录）"
          @click.stop="pomo.primaryAction()"
        >
          {{ pomo.primaryLabel }}
        </button>
        <button
          class="btn sm ghost"
          data-side-pomo-full
          title="去学习页打开全屏大圆环"
          @click.stop="openFull"
        >
          <Icon name="expand" :size="12" /> 全屏
        </button>
      </div>
      <div class="sp-hint">
        番茄钟 1~180 分钟；正计时从 0 往上走，手动结束记一条已完成。计时中不能切模式/改时长/换目标。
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
.side-pomo.is-countup.is-running {
  border-color: var(--brand-line);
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
.sp-expand {
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: transparent;
  color: var(--t3);
  cursor: pointer;
}
.sp-expand:hover {
  color: var(--t1);
  border-color: var(--brand-line);
}
.sp-expand .icon {
  transition: transform 0.15s;
}
.side-pomo.open .sp-expand .icon {
  transform: rotate(180deg);
}
.sp-main {
  display: flex;
  align-items: center;
  gap: 9px;
}
.sp-ring,
.sp-stopwatch {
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
/* 正计时：不画进度环，静态圆边 + 秒表 */
.sp-stopwatch {
  border: 2px solid var(--line-strong);
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--bg-elev);
}
.side-pomo.is-countup.is-running .sp-stopwatch {
  border-color: var(--brand-line);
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
.sp-stopwatch .sp-clock {
  position: static;
  font-size: 11px;
  letter-spacing: 0;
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
/* 展开后的完整控制区 */
.sp-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 1px;
  padding-top: 7px;
  border-top: 1px solid var(--line);
  cursor: default;
}
.sp-row {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--t2);
  min-width: 0;
}
.sp-lab {
  flex: none;
  width: 26px;
  font-size: 10.5px;
  color: var(--t3);
}
.sp-unit {
  flex: none;
  font-size: 10px;
  color: var(--t3);
}
.sp-seg {
  display: flex;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.sp-seg .btn.sm {
  flex: 1;
  min-width: 0;
  padding: 0 4px;
  font-size: 11px;
}
.sp-select {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 2px 6px;
  font-size: 11px;
}
.sp-num {
  width: 42px;
  height: 26px;
  padding: 2px 4px;
  font-size: 11px;
  text-align: center;
}
.sp-panel-btns {
  display: flex;
  gap: 4px;
}
.sp-panel-btns .btn.sm {
  flex: 1;
  min-width: 0;
  padding: 0 6px;
  gap: 4px;
  font-size: 11px;
}
.sp-hint {
  font-size: 10px;
  line-height: 1.45;
  color: var(--t3);
}
</style>

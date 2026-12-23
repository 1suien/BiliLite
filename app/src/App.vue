<script setup lang="ts">
/**
 * 应用外壳
 * 还原自 main-CoY7YGNA.js 里的 App 组件（原 __name: "App"）
 *
 * 结构：左侧固定导航（可拖动排序，顺序存 settings.navOrder）+ 顶栏（搜索/今日时长/剧场模式/返回）
 *      + .scroll 里的 <RouterView>。没有 keep-alive：原实现用
 *      `:key="route.fullPath + '#' + ui.refreshSeq"` 强制换页/刷新时重建组件。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import BiliImage from '@/components/BiliImage.vue'
import PageFloat from '@/components/PageFloat.vue'
import ReminderCards from '@/components/ReminderCards.vue'
import MiniPlayer from '@/components/MiniPlayer.vue'
import SidePomodoro from '@/components/SidePomodoro.vue'
import Toasts from '@/components/Toasts.vue'
import LoginModal from '@/components/LoginModal.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import { useUiStore } from '@/stores/ui'
import { useUpdateStore } from '@/stores/update'
import UpdateDialog from '@/components/UpdateDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useSettingsStore } from '@/stores/settings'
import { useLearnStore } from '@/stores/learn'
import { useHabitsStore } from '@/stores/habits'
import { useRemindStore } from '@/stores/remind'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { hideBootSplash, isBootSplashVisible, showBootSplash } from '@/utils/bootSplash'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useUpsStore } from '@/stores/ups'
import { bili } from '@/bridge'
import { putLocal } from '@/db'
import { toHours } from '@/utils/format'

interface NavItem {
  to: string
  icon: string
  label: string
}

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const settings = useSettingsStore()
const learn = useLearnStore()
const habits = useHabitsStore()
const remind = useRemindStore()
const ups = useUpsStore()
const ui = useUiStore()

const scrollEl = ref<HTMLElement | null>(null)
/** 剧场模式：收起侧栏与顶栏（原实现用 ref 存在 setup 里，不落盘） */
const theater = ref(false)

function toggleTheater() {
  theater.value = !theater.value
}

// 换路由：退出剧场模式并把内容区滚回顶部（原实现 watch route.fullPath）
watch(
  () => route.fullPath,
  () => {
    theater.value = false
    const el = scrollEl.value || document.querySelector('.scroll')
    if (!el) return
    try {
      el.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    } catch {
      el.scrollTop = 0
    }
  },
)

/** 归到「更多」区域的三个入口（原实现 b 数组） */
const MORE_PATHS = ['/fav', '/ups', '/settings']
/** 0.4.41：这些入口从侧栏隐藏（功能保留，统一走头像快捷菜单） */
const SIDEBAR_HIDDEN = ['/local', '/ups', '/fav', '/settings', '/search']

const NAV_ITEMS: NavItem[] = [
  { to: '/search', icon: 'search', label: '搜索' },
  { to: '/ups', icon: 'users', label: 'UP 管理' },
  { to: '/fav', icon: 'star', label: '收藏' },
  { to: '/learn', icon: 'book', label: '学习' },
  { to: '/habit', icon: 'check', label: '习惯' },
  { to: '/local', icon: 'film', label: '本地' },
  { to: '/settings', icon: 'settings', label: '设置' },
]

/** 按 settings.navOrder 排序后的全部导航项（未列出的按默认顺序补在后面） */
const orderedNav = computed<NavItem[]>(() => {
  const custom = (Array.isArray(settings.settings.navOrder) ? settings.settings.navOrder : [])
    .map((to) => NAV_ITEMS.find((n) => n.to === to))
    .filter(Boolean) as NavItem[]
  const rest = NAV_ITEMS.filter((n) => !custom.some((c) => c.to === n.to))
  return [...custom, ...rest]
})

/** 主区域导航：0.4.41 起只留「学习/习惯」，本地/UP/收藏/设置在头像菜单里 */
const mainNav = computed(() =>
  orderedNav.value.filter((n) => !SIDEBAR_HIDDEN.includes(n.to)),
)
/** 「更多」区域导航：0.4.41 起侧栏不再展示（入口在头像菜单） */
const moreNav = computed<NavItem[]>(() => [])

// ---- 拖动排序（HTML5 drag & drop）----
const dragFrom = ref('')
const dropTo = ref('')

function isMore(to: string) {
  return MORE_PATHS.includes(to)
}

function onDragStart(item: NavItem, e: DragEvent) {
  dragFrom.value = item.to
  dropTo.value = ''
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', item.to)
  }
}

function onDragOver(item: NavItem, e: DragEvent) {
  if (!dragFrom.value || dragFrom.value === item.to) return
  // 只允许同组内互换（主区域 <> 更多区域 不允许）
  if (isMore(dragFrom.value) !== isMore(item.to)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dropTo.value = item.to
}

async function onDrop(item: NavItem, e: DragEvent) {
  e.preventDefault()
  const from = dragFrom.value || (e.dataTransfer && e.dataTransfer.getData('text/plain')) || ''
  dragFrom.value = ''
  dropTo.value = ''
  if (!from || from === item.to || isMore(from) !== isMore(item.to)) return

  const order = orderedNav.value.map((n) => n.to)
  const fromIndex = order.indexOf(from)
  const toIndex = order.indexOf(item.to)
  if (fromIndex < 0 || toIndex < 0) return
  order.splice(toIndex, 0, order.splice(fromIndex, 1)[0])
  try {
    // 保存时也是「主区域顺序 + 更多区域顺序」拼接（与原实现一致）
    const next = [...order.filter((t) => !isMore(t)), ...order.filter((t) => isMore(t))]
    await settings.patch({ navOrder: next })
  } catch (e: any) {
    console.warn('[nav] 侧栏顺序保存失败：', e && e.message)
  }
}

function cancelDrag() {
  dragFrom.value = ''
  dropTo.value = ''
}

/** 今日学习时长（小时，保留 1~2 位小数） */
const todayHours = computed(() => toHours(learn.todaySeconds))
/** 当前路径：用于侧栏高亮（原实现用 route.path 精确匹配，不用 router-link 的前缀匹配） */
const activePath = computed(() => route.path)

function logout() {
  auth.logout()
  ui.toast('已退出登录')
}

/* ---------- 0.4.40 头像快捷菜单 ---------- */
const USER_MENU_SEARCH: NavItem = { to: '/search', icon: 'search', label: '搜索' }
const USER_MENU_PATHS = ['/local', '/ups', '/fav', '/settings']
const userMenuOpen = ref(false)
const userMenuPos = ref({ left: 0, bottom: 0 })
const userMenuEl = ref<HTMLElement | null>(null)
const sideUserEl = ref<HTMLElement | null>(null)
const setSideUserRef = (el: any) => {
  if (el) sideUserEl.value = el as HTMLElement
}
/** 快捷菜单项：固定顺序「本地 / UP 管理 / 收藏 / 设置」（侧栏已隐藏这些入口） */
const userMenuItems = computed(() =>
  USER_MENU_PATHS.map(
    (to) => orderedNav.value.find((n) => n.to === to) || NAV_ITEMS.find((n) => n.to === to),
  ).filter((n): n is NavItem => !!n),
)

function placeUserMenu() {
  const el = sideUserEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const width = 208
  let left = r.left + 2
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8)
  userMenuPos.value = { left, bottom: window.innerHeight - r.top + 6 }
}
function toggleUserMenu() {
  if (userMenuOpen.value) {
    userMenuOpen.value = false
    return
  }
  placeUserMenu()
  userMenuOpen.value = true
}
function closeUserMenu() {
  userMenuOpen.value = false
}
function onUserMenuDocDown(e: PointerEvent) {
  if (!userMenuOpen.value) return
  const t = e.target as Node
  if (userMenuEl.value?.contains(t) || sideUserEl.value?.contains(t)) return
  closeUserMenu()
}
function onUserMenuEsc(e: KeyboardEvent) {
  if (e.key === 'Escape') closeUserMenu()
}
function onUserMenuResize() {
  if (userMenuOpen.value) placeUserMenu()
}
function menuLogout() {
  closeUserMenu()
  logout()
}
function menuLogin() {
  closeUserMenu()
  ui.loginOpen = true
}

// 键盘快捷键
let keyHandler: ((e: KeyboardEvent) => void) | null = null
/** 0.4.13：数据变化后延迟重排系统通知 */
let nativeSyncTimer: any = null

function onKeydown(e: KeyboardEvent) {
  const el = document.activeElement as HTMLElement | null
  // 正在输入框/可编辑区域里打字时不抢快捷键
  const editing = !!el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)
  // 0.4.67：Ctrl/⌘+K 随时打开搜索页（输入框里也生效）
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    closeUserMenu()
    void router.push('/search')
    return
  }
  if (editing || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === 'f' || e.key === 'F') {
    e.preventDefault()
    toggleTheater()
  } else if (e.key === 'Escape' && theater.value) {
    theater.value = false
  }
}

/**
 * 别的 App「分享 / 用其他应用打开」进来的视频（本机定制 0.4.15）。
 *
 * 场景：WPS 网盘里长按视频 →「分享」→ BiliLite（或从系统文件管理器「用其他应用打开」）。
 * 原生插件已经把 `content://` 复制到 App 私有目录（`files/local-media/`），这里只负责入库 + 跳转播放。
 */
let sharedBusy = false
async function importSharedMedia() {
  if (sharedBusy) return
  if (!bili.local || !bili.local.sharedPending) return
  if (bili.platform !== 'android') return
  sharedBusy = true
  try {
    const res: any = await bili.local.sharedPending()
    const entries = (res && res.entries) || []
    const failed: string[] = (res && res.failed) || []
    const skipped: string[] = (res && res.skipped) || []
    // 0.4.118：没导入成功时也要有提示——以前直接 return，用户看到的就是「点了没反应」
    if (!entries.length) {
      if (failed.length) ui.err(`收到分享但读不出来：${String(failed[0]).slice(0, 90)}`)
      else if (skipped.length) ui.err(`收到分享的文件不是视频/音频：${skipped.slice(0, 2).join('、')}`)
      return
    }
    for (const entry of entries) {
      await putLocal({
        id: entry.id,
        path: entry.path,
        name: entry.name,
        size: Number(entry.size) || 0,
        mtime: Number(entry.mtime) || 0,
      })
    }
    if (failed.length || skipped.length) {
      ui.toast(`已收到 ${entries.length} 个，另有 ${failed.length + skipped.length} 个没导入（不是视频或读不出来）`, 'info', 3400)
    } else {
      ui.ok(entries.length > 1 ? `已收到 ${entries.length} 个视频，去「本地」里挑一个播` : `已收到「${entries[0].name}」，开始播放`)
    }
    if (entries.length === 1) router.push(`/local/${entries[0].id}`)
    else router.push('/local')
  } catch (e: any) {
    console.warn('[share] 导入分享的视频失败：', e && e.message)
    ui.err(`接收分享失败：${String((e && e.message) || e).slice(0, 90)}`)
  } finally {
    sharedBusy = false
  }
}

function onVisibilityForShare() {
  if (document.visibilityState === 'visible') importSharedMedia()
}

onMounted(async () => {
  try {
    useUpdateStore().init()
  } catch {}

  // 启动预热：设置 -> 登录态 -> 本地数据（各块失败只影响自己）
  await settings.init()
  await auth.restore()
  try {
    await learn.init()
  } catch (e: any) {
    console.warn('[learn] 本地学习库初始化失败：', e && e.message)
  }
  try {
    await ups.init()
  } catch (e: any) {
    console.warn('[ups] 本机 UP 名单初始化失败：', e && e.message)
  }
  try {
    await habits.init()
    habits.startReminders()
  } catch (e: any) {
    console.warn('[habit] 习惯数据初始化失败：', e && e.message)
  }
  // 本机构建 0.4.12：专注目标的到点提醒（习惯提醒走 habits.startReminders）
  try {
    remind.start()
  } catch (e: any) {
    console.warn('[remind] 提醒中心启动失败：', e && e.message)
  }
  watch(
    () => [settings.settings.focusTargets, habits.habits],
    () => {
      if (nativeSyncTimer) clearTimeout(nativeSyncTimer)
      nativeSyncTimer = setTimeout(() => {
        remind.syncNative().catch(() => {})
      }, 1200)
    },
    { deep: true },
  )
  // 本机 0.4.69：从后台回到前台时重放开屏 2 秒（离开 ≥ 60 秒才放，避免切通知/全屏也闪）
  if (Capacitor.isNativePlatform()) {
    try {
      let bgAt = 0
      CapApp.addListener('appStateChange', ({ isActive }: { isActive: boolean }) => {
        if (!isActive) {
          bgAt = Date.now()
          return
        }
        const mode = settings.settings.splashMode || 'every'
        if (mode !== 'every') return
        if (!bgAt || Date.now() - bgAt < 60_000) return
        bgAt = 0
        if (isBootSplashVisible()) return
        showBootSplash()
        hideBootSplash()
      })
    } catch {}
  }

  // 点系统通知 → 跳到对应页面（extra.path 由 bridge/notify.ts 写入）
  if (Capacitor.isNativePlatform()) {
    try {
      LocalNotifications.addListener('localNotificationActionPerformed', (action: any) => {
        const path = action && action.notification && action.notification.extra && action.notification.extra.path
        if (typeof path === 'string' && path) router.push(path)
      })
    } catch {}
  }

  // 本机构建 0.4.15：接收「分享 / 用其他应用打开」过来的视频
  window.addEventListener('localShare', importSharedMedia)
  document.addEventListener('visibilitychange', onVisibilityForShare)
  importSharedMedia()

  keyHandler = onKeydown
  window.addEventListener('keydown', keyHandler)
  document.addEventListener('pointerdown', onUserMenuDocDown)
  document.addEventListener('keydown', onUserMenuEsc)
  window.addEventListener('resize', onUserMenuResize)
})

onUnmounted(() => {
  // 原实现没有解绑（单例外壳不会卸载），这里补上以便 HMR 不叠加监听
  window.removeEventListener('localShare', importSharedMedia)
  document.removeEventListener('visibilitychange', onVisibilityForShare)
  if (keyHandler) window.removeEventListener('keydown', keyHandler)
  keyHandler = null
  document.removeEventListener('pointerdown', onUserMenuDocDown)
  document.removeEventListener('keydown', onUserMenuEsc)
  window.removeEventListener('resize', onUserMenuResize)
  if (nativeSyncTimer) clearTimeout(nativeSyncTimer)
  nativeSyncTimer = null
  remind.stop()
})
</script>

<template>
  <div :class="['app', { theater }]">
    <aside class="side">
      <div class="brand">
        <div class="brand-mark">学</div>
        <div class="brand-text">
          <b>BiliLite</b>
          <span>专注模式 · 黑白极简</span>
        </div>
      </div>

      <nav class="side-nav">
        <RouterLink
          v-for="item in mainNav"
          :key="item.to"
          :to="item.to"
          :class="[
            'nav-item',
            {
              'router-link-active': activePath === item.to,
              dragging: dragFrom === item.to,
              'drop-target': dropTo === item.to && dragFrom !== item.to,
            },
          ]"
          draggable="true"
          :title="`${item.label}（按住拖动可调整顺序）`"
          @dragstart="onDragStart(item, $event)"
          @dragover="onDragOver(item, $event)"
          @drop="onDrop(item, $event)"
          @dragend="cancelDrag"
        >
          <Icon :name="item.icon" :size="17" />
          <span>{{ item.label }}</span>
          <span v-if="item.to === '/learn' && learn.todaySeconds > 0" class="badge">
            {{ todayHours }}h
          </span>
        </RouterLink>
      </nav>

      <div class="side-foot">
        <SidePomodoro />
        <RouterLink
          to="/notes"
          class="nav-item side-notes"
          :class="{ 'router-link-active': activePath === '/notes' }"
          title="笔记"
        >
          <Icon name="note" :size="17" />
          <span>笔记</span>
        </RouterLink>
        <div class="side-account">
          <template v-if="auth.loggedIn">
            <div
              :ref="setSideUserRef"
              class="side-user"
              :class="{ active: userMenuOpen }"
              role="button"
              tabindex="0"
              aria-haspopup="menu"
              :aria-expanded="userMenuOpen"
              title="点击打开快捷菜单"
              @click="toggleUserMenu"
              @keydown.enter.prevent="toggleUserMenu"
              @keydown.space.prevent="toggleUserMenu"
            >
              <BiliImage :src="auth.avatar" :alt="auth.user?.uname || ''" />
              <div class="who">
                <b>{{ auth.user?.uname }}</b>
                <span>Lv{{ auth.user?.level || 0 }} · 已登录</span>
              </div>
            </div>
            <button class="btn sm ghost" @click="logout">
              <Icon name="logout" :size="14" /> 退出登录
            </button>
          </template>
          <template v-else>
            <div
              :ref="setSideUserRef"
              class="side-user"
              :class="{ active: userMenuOpen }"
              role="button"
              tabindex="0"
              aria-haspopup="menu"
              :aria-expanded="userMenuOpen"
              title="点击打开快捷菜单"
              @click="toggleUserMenu"
              @keydown.enter.prevent="toggleUserMenu"
              @keydown.space.prevent="toggleUserMenu"
            >
              <div class="avatar-fallback"></div>
              <div class="who">
                <b>未登录</b>
                <span>部分功能受限</span>
              </div>
            </div>
            <button class="btn sm primary" @click="ui.loginOpen = true">
              <Icon name="user" :size="14" /> 扫码登录
            </button>
          </template>
        </div>
      </div>

      <Teleport to="body">
        <div
          v-if="userMenuOpen"
          ref="userMenuEl"
          class="user-menu"
          role="menu"
          aria-label="快捷菜单"
          :style="{ left: userMenuPos.left + 'px', bottom: userMenuPos.bottom + 'px' }"
        >
          <RouterLink
            :to="USER_MENU_SEARCH.to"
            class="user-menu-item"
            :class="{ active: activePath === USER_MENU_SEARCH.to }"
            role="menuitem"
            @click="closeUserMenu"
          >
            <Icon :name="USER_MENU_SEARCH.icon" :size="16" />
            <span>{{ USER_MENU_SEARCH.label }}</span>
            <kbd class="user-menu-kbd">Ctrl K</kbd>
          </RouterLink>
          <div class="user-menu-sep"></div>
          <RouterLink
            v-for="item in userMenuItems"
            :key="item.to"
            :to="item.to"
            class="user-menu-item"
            :class="{ active: activePath === item.to }"
            role="menuitem"
            @click="closeUserMenu"
          >
            <Icon :name="item.icon" :size="16" />
            <span>{{ item.label }}</span>
          </RouterLink>
          <div class="user-menu-sep"></div>
          <button
            v-if="auth.loggedIn"
            class="user-menu-item danger"
            role="menuitem"
            @click="menuLogout"
          >
            <Icon name="logout" :size="16" />
            <span>退出登录</span>
          </button>
          <button v-else class="user-menu-item" role="menuitem" @click="menuLogin">
            <Icon name="user" :size="16" />
            <span>扫码登录</span>
          </button>
        </div>
      </Teleport>
    </aside>

    <main class="main">


      <div ref="scrollEl" class="scroll">
        <RouterView v-slot="{ Component }">
          <!-- 原实现没有 keep-alive：key 带上 refreshSeq，全局刷新即重建页面 -->
          <component :is="Component" :key="`${route.fullPath}#${ui.refreshSeq}`" />
        </RouterView>
      </div>
    </main>

    <button v-if="theater" class="btn sm theater-exit" title="退出剧场模式（Esc）" @click="toggleTheater">
      <Icon name="monitor" :size="14" /> 退出剧场 <span class="kbd">Esc</span>
    </button>

    <PageFloat />
    <MiniPlayer />
    <ReminderCards />
    <Toasts />
    <LoginModal />
    <ConfirmModal />
    <UpdateDialog />
</div>
</template>

<script setup lang="ts">
/**
 * 播放页
 * 还原自 VideoView-B4FS9Q24.js（页面本体 + 同 chunk 内的 PartList/CollectModal 子组件）
 *
 * 路由：/video/:bvid?p=&t=
 *   p = 分P 序号（从 1 开始）
 *   t = 起播秒数（小窗/进度回跳时带上）
 *
 * 页面职责：
 *  - 拉视频详情/分P，选初始分P（优先级：query.p > query.cid > 本地学习进度）
 *  - 拉 playurl 并装进 DASH 内核；清晰度、倍速、音量、静音、全屏、键盘快捷键
 *  - 进度条（点击/拖动 seek）、已缓冲进度、学习进度定时落库（learn.addSeconds/save）
 *  - 字幕：在线字幕（bili.video.subtitle）+ 本地字幕文件（srt/vtt/ass，存 db.subs）
 *  - 学习清单、本机收藏（CollectModal）、加入 UP 管理、小窗播放
 *  - 相关推荐、笔记（db.notes）、播放结束自动下一 P
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyBlock from '@/components/EmptyBlock.vue'
import BiliImage from '@/components/BiliImage.vue'
import Icon from '@/components/Icon.vue'
import PartList from '@/components/PartList.vue'
import CollectModal from '@/components/CollectModal.vue'
import { bili } from '@/bridge'
import { createDashPlayer, type DashPlayer, type DashPlayerHooks } from '@/player/dash'
import { nextLowerQuality, qualityName, sortQualities } from '@/player/quality'
import { formatClock, formatCount, formatDateTime, parseSec } from '@/utils/format'
import { db, listLocalSubs, putLocalSub, removeLocalSub } from '@/db'
import { useLearnStore } from '@/stores/learn'
import { useCollectStore } from '@/stores/collect'
import { useUpsStore, UNGROUPED } from '@/stores/ups'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { useMiniStore } from '@/stores/mini'
import { nativePlayer } from '@/plugins/nativePlayer'
import { createNativeStagePlayer, pageBg } from '@/plugins/nativeStagePlayer'
import type { CommentItem, SubtitleCue, SubtitleTrack, VideoDetail, VideoPage } from '@/types'

const route = useRoute()
const router = useRouter()

const learn = useLearnStore()
const collect = useCollectStore()
const ups = useUpsStore()
const settings = useSettingsStore()
const ui = useUiStore()
const auth = useAuthStore()
const mini = useMiniStore()
/**
 * 本页实例打开的视频 bvid（路由参数会随着离开播放页变空，自动缩窗时要用这个稳定的值）
 * 本机定制 0.4.8
 */
let openedBvid = ''
/**
 * 从小窗收回本页时续播的位置（本机定制 0.4.11）。
 * 小窗里就是本页这条视频时，直接把视频收回本页并从离开的位置继续，
 * 而不是停在一个「视频正在小窗播放」的占位画面上。
 */
let resumeOverride = 0

/**
 * 本机定制 0.4.107：打开视频时如果是接着上次进度播的，在画面上给一条
 * 「已从上次看到 2:45 继续播放」提示 + 「从头播放」按钮（8 秒后自动消失）。
 */
const resumeTipAt = ref(0)
let resumeTipTimer: any = null
/** 本页实例只提示一次（切清晰度/重试/换 P 不再打扰） */
let resumeTipShown = false

/** 视频正在小窗里播（本页这时只显示占位，不重复拉流） */
const miniHere = computed(() => mini.open && mini.bvid === bvid.value)
const bvid = computed(() => String(route.params.bvid || ''))

/* ------------------------------- 播放器 ------------------------------- */

/** <video> 元素 */
const videoEl = ref<HTMLVideoElement | null>(null)
/** 播放器外层（全屏用） */
const wrapEl = ref<HTMLElement | null>(null)
/** DASH 内核实例（非响应式，手动管理生命周期） */
let player: DashPlayer | null = null

/** 本机 0.4.62：无索引线路 → 切到单文件流（durl）按时间直接定位 */
const directMode = ref(false)
const directLoading = ref(false)
/** 学习时长心跳 / 进度落库定时器 */
let secondsTimer: any = null
let saveTimer: any = null
/** 已累计但还没写库的播放秒数 */
let secondsAcc = 0
/** 上次落库时的播放位置（避免重复写） */
let lastSavedAt = -1
/** 上次写库的音量（变化 >0.05 才 patch 设置） */
let lastVolumePatched = 0
/** 本次播放累计的秒数（自动打卡的闸门） */
let watchedSeconds = 0
/** 今天是否已经自动打过卡 */
let checkedIn = false
/** 页面是否处于「加载视频信息」阶段 */
const loading = ref(true)
/** 播放地址/拉流错误文案 */
const errorText = ref('')
/** 播放器状态栏文案（"缓冲中…" 之类） */
const status = ref('')
/** 视频详情 */
const detail = ref<VideoDetail | null>(null)
/** 分 P 列表 */
const pages = ref<VideoPage[]>([])
/** 当前分 P 下标 */
const pageIndex = ref(0)
/** 相关推荐 */
/* ------------------------------- 评论区（0.4.36） ------------------------------- */
interface ViewComment extends CommentItem {
  _loading?: boolean
  _repliesDone?: boolean
}

const comments = ref<ViewComment[]>([])
const commentCount = ref(0)
const commentSort = ref<'hot' | 'new'>('hot')
const commentPage = ref(1)
const commentLoading = ref(false)
const commentError = ref('')
const commentHasMore = ref(true)

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 日期 */
function timeAgo(sec: number): string {
  if (!sec) return ''
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - Math.floor(sec))
  if (diff < 60) return '刚刚'
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前'
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前'
  if (diff < 86400 * 30) return Math.floor(diff / 86400) + ' 天前'
  return formatDateTime(sec)
}

/** 拉一页评论（reset=true 从第一页重来） */
async function loadComments(reset = true) {
  const d = detail.value
  if (!d || !d.aid) return
  if (reset) {
    comments.value = []
    commentPage.value = 1
    commentCount.value = Number(d.stat?.reply) || 0
    commentHasMore.value = true
  }
  commentLoading.value = true
  commentError.value = ''
  try {
    const res = await bili.video.comments(d.aid, {
      pn: commentPage.value,
      ps: 20,
      sort: commentSort.value,
    })
    const list = (res.comments || []) as ViewComment[]
    comments.value = reset ? list : comments.value.concat(list)
    commentCount.value = res.count || commentCount.value
    commentHasMore.value = list.length >= 20
  } catch (e: any) {
    commentError.value = e?.message || '评论加载失败'
  } finally {
    commentLoading.value = false
  }
}

/** 切到评论 tab 才加载（懒加载，不影响起播） */
function openTab(name: string) {
  tab.value = name
  if (name === 'comments' && !comments.value.length && !commentLoading.value) void loadComments(true)
}

function switchCommentSort(sort: 'hot' | 'new') {
  if (commentSort.value === sort) return
  commentSort.value = sort
  void loadComments(true)
}

/** 发表评论 / 回复（0.4.38） */
const commentInput = ref('')
const commentSending = ref(false)
const commentBox = ref<HTMLElement | null>(null)
const replyTo = ref<{ root: number; parent: number; uname: string } | null>(null)

function startReply(c: ViewComment, parent?: ViewComment) {
  replyTo.value = {
    root: c.rpid,
    parent: parent ? parent.rpid : c.rpid,
    uname: (parent || c).uname,
  }
  commentBox.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const ta = commentBox.value?.querySelector('textarea') as HTMLTextAreaElement | null
  ta?.focus()
}

function cancelReply() {
  replyTo.value = null
}

async function sendComment() {
  const d = detail.value
  if (!d || commentSending.value) return
  const text = commentInput.value.trim()
  if (!text) {
    ui.toast('先写点什么再发表')
    return
  }
  if (!auth.loggedIn) {
    ui.err('发表评论需要先登录（右上角「扫码登录」）')
    return
  }
  if (text.length > 1000) {
    ui.err('评论最多 1000 个字')
    return
  }
  commentSending.value = true
  try {
    const reply = replyTo.value
    const payload: { aid: number; message: string; root?: number; parent?: number } = {
      aid: d.aid,
      message: reply ? `回复 @${reply.uname} :${text}` : text,
    }
    if (reply) {
      payload.root = reply.root
      payload.parent = reply.parent
    }
    await bili.video.addComment!(payload)
    ui.toast(reply ? '回复已发表' : '评论已发表')
    commentInput.value = ''
    replyTo.value = null
    commentSort.value = 'new'
    await loadComments(true)
  } catch (e: any) {
    ui.err(e?.message || '发表失败，稍后再试')
  } finally {
    commentSending.value = false
  }
}

async function loadMoreComments() {
  if (commentLoading.value || !commentHasMore.value) return
  commentPage.value += 1
  await loadComments(false)
}

/** 展开/继续加载楼中楼 */
async function expandReplies(item: ViewComment) {
  const d = detail.value
  if (!d || !d.aid || item._loading) return
  item._loading = true
  try {
    const res = await bili.video.commentReplies(d.aid, item.rpid, { pn: 1, ps: 10 })
    const exists = new Set((item.replies || []).map((r) => r.rpid))
    const fresh = ((res.comments || []) as ViewComment[]).filter((r) => !exists.has(r.rpid))
    item.replies = (item.replies || []).concat(fresh)
    item._repliesDone = res.comments.length < 10 || item.replies.length >= Number(item.rcount || 0)
  } catch (e: any) {
    ui.err(e?.message || '回复加载失败')
  } finally {
    item._loading = false
  }
}

const related = ref<any[]>([])
/** 当前 playurl（原始数据桥形态，清晰度面板要用） */
const playurl = ref<any>(null)

/** 起播/地址耗时统计（安卓端调试行） */
let addrStart = 0
let addrMs = 0
let firstFrameMs = 0
/** 起播被自动播放策略拦住的遮罩（本机 0.4.63） */
const showPlayMask = ref(false)
let playMaskTimer: any = null
let slowHintTimer: any = null
/** 起播看门狗（0.4.73）：6 秒没画面 → 重取地址；再 4 秒 → 切可定位单文件流 */
let startupTimer: any = null
let startupRetryTimer: any = null
/** 线路失败自动换线路（重试）计时与次数（本机 0.4.33） */
let retryTimer: any = null
let cdnRetries = 0

/* 0.4.99/0.4.100：网络慢时自动降清晰度（单次缓冲持续 >2.5s 才算卡住，90s 内卡 2 次就降档） */
let stallTimes: number[] = []
let autoDowngrades = 0
let lastAutoDownAt = 0
let waitTimer: any = null
const STALL_MIN_MS = 2500
const STALL_WINDOW = 90000
const STALL_COUNT = 2
const AUTO_DOWN_GAP = 20000

function clearWaitTimer() {
  if (waitTimer) {
    clearTimeout(waitTimer)
    waitTimer = null
  }
}

/** 进入缓冲：持续卡住超过 2.5 秒才算一次「卡顿」 */
function noteWaiting() {
  clearWaitTimer()
  waitTimer = window.setTimeout(() => {
    waitTimer = null
    noteStall()
  }, STALL_MIN_MS)
}

function noteStall() {
  if (autoDowngrades >= 2) return
  const el = videoEl.value
  if (!el || el.paused || el.currentTime < 1) return
  const now = Date.now()
  if (now - lastAutoDownAt < AUTO_DOWN_GAP) return
  stallTimes = stallTimes.filter((t) => now - t <= STALL_WINDOW)
  stallTimes.push(now)
  if (stallTimes.length >= STALL_COUNT) {
    stallTimes = []
    void autoLowerQuality()
  }
}

/** 自动降到下一档清晰度（从当前播放位置续播） */
async function autoLowerQuality() {
  const cur = Number(playurlQuality.value) || Number(settings.settings.defaultQuality) || 80
  const avail: number[] = Array.isArray((playurl.value as any)?.acceptQuality) ? (playurl.value as any).acceptQuality : []
  let next = nextLowerQuality(cur, avail)
  // 当前高于 720P 时直接跳到 720P（1080P+ → 720P 一步到位，别在 1080P 与 1080P+ 之间磨蹭）
  if (cur > 64 && next > 64 && (!avail.length || avail.includes(64))) next = 64
  if (!next || next === cur) return false
  const at = videoEl.value?.currentTime || 0
  autoDowngrades += 1
  lastAutoDownAt = Date.now()
  playurlQuality.value = next
  settings.patch({ defaultQuality: next })
  status.value = `网络较慢，正在自动降到 ${qualityName(next)}…`
  try {
    const data = await bili.video.playurl(bvid.value, cid.value, next)
    playurl.value = data
    await player?.load(data, {
      startTime: at,
      volume: volume.value,
      muted: muted.value,
      autoplay: true,
      durationHint: duration.value,
    })
    ui.ok(`网络较慢，已自动降到 ${qualityName(next)}（可在清晰度里改回）`)
  } catch (e: any) {
    status.value = ''
  }
  return true
}

/** 安卓端才显示那行性能信息 */
const isAndroid =
  typeof document !== 'undefined' && document.documentElement.dataset.platform === 'android'
const perfText = ref('')

/** 把已缓冲/首块/首帧等信息拼成一行（只在安卓上显示） */
function updatePerf() {
  if (!isAndroid || !addrStart) return
  const parts: string[] = []
  if (addrMs) parts.push(`地址 ${(addrMs / 1000).toFixed(1)}s`)
  const st = (player as any)?.stat
  if (st && st.tFirst) parts.push(`首块 ${(st.tFirst / 1000).toFixed(1)}s`)
  if (st && st.tReady) parts.push(`就绪 ${(st.tReady / 1000).toFixed(1)}s`)
  if (st && st.tCanPlay) parts.push(`可播 ${(st.tCanPlay / 1000).toFixed(1)}s`)
  if (st && st.tPlay) parts.push(`播放 ${(st.tPlay / 1000).toFixed(1)}s`)
  if (st && st.playError) parts.push(`播放错误 ${st.playError}`)
  if (firstFrameMs) parts.push(`首帧 ${(firstFrameMs / 1000).toFixed(1)}s`)
  if (st && st.resumes) parts.push(`恢复 ${st.resumes}次`)
  const ahead = player && typeof (player as any).bufferedAhead === 'function' ? (player as any).bufferedAhead() : 0
  if (ahead > 0) parts.push(`缓冲 ${ahead.toFixed(1)}s`)
  if (st && st.retries) parts.push(`换线 ${st.retries}次`)
  if (st && st.appends) parts.push(`append ${st.appends}次/${(st.appendMs / 1000).toFixed(1)}s`)
  if (st && st.host) {
    parts.push(
      String(st.host)
        .replace(/^upos-/, '')
        .replace(/\.mcdn\.bilivideo\.cn.*$/, 'mcdn')
        .replace(/\.bilivideo\.(com|cn)$/, ''),
    )
  }
  const bytes = st ? st.vBytes + st.aBytes : 0
  if (bytes) {
    parts.push(`${(bytes / 1048576).toFixed(1)}MB`)
    if (st && st.tFirst) parts.push(`${(bytes / 1048576 / (st.tFirst / 1000)).toFixed(1)}MB/s`)
  }
  perfText.value = parts.join(' · ')
}

/** 时长（秒） */
const duration = ref(0)
/** 当前播放位置（秒） */
const current = ref(0)
/** 已缓冲百分比 */
const bufferedPct = ref(0)
/** 音量 0~1 */
const volume = ref(0.8)
/** 静音 */
const muted = ref(false)
/** 当前 tab：intro | notes | related */
const tab = ref('intro')
/** 笔记输入 */
const noteText = ref('')
/** 笔记条输入框（本机 0.4.59：常驻一行，点条即聚焦） */
const noteInputEl = ref<HTMLTextAreaElement | null>(null)
/** 笔记列表 */
const notes = ref<any[]>([])
/** 收藏弹窗 */
const collectOpen = ref(false)
/** 倍速候选 */
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2]
/** 当前倍速 */
const rate = ref(1)
/** 原生播放器可用（安卓 APK 里为 true；浏览器预览为 false；测试可注入 __mockNativePlayer） */
const nativeAvailable = !!nativePlayer()

/** 0.4.112：当前是否用嵌入式原生 ExoPlayer 在放（原生画面垫在网页播放区下面，网页控制条/笔记/分P 照旧） */
const nativeActive = ref(false)
/** 0.4.112：本页原生嵌入失败过一次后不再尝试（后续走纯网页播放器） */
let nativeEmbedFailed = false

/** 当前播放位置：网页在播时读 <video>，原生嵌入时读 current（由原生状态轮询更新） */
function playAt(): number {
  const el = videoEl.value
  const at = el && Number.isFinite(el.currentTime) && el.currentTime > 0 ? el.currentTime : 0
  return at || current.value || 0
}

/** 当前是否处于暂停状态（原生嵌入读适配器的 playWhenReady，网页读 <video>.paused） */
function mediaPaused(): boolean {
  if (nativeActive.value) {
    const p: any = player
    if (p && typeof p.pausedNow === 'boolean') return p.pausedNow
    return !playing.value
  }
  return !!videoEl.value?.paused
}

/** 当前是否正在播放（计时器/进度落库用） */
function mediaPlaying(): boolean {
  if (nativeActive.value) return playing.value
  const el = videoEl.value
  return !!el && !el.paused && !el.ended
}

/** 0.4.111：视频/音频线路列表（主线路 + 备份），交给原生 ExoPlayer，主线路出错会自动换下一条 */
function nativeSourceAll(): { videoUrls: string[]; audioUrls: string[] } | null {
  const p = playurl.value
  if (!p) return null
  const urlsOf = (track: any): string[] => {
    if (!track) return []
    const list: string[] = []
    const main = track.baseUrl || track.url || ''
    if (main) list.push(String(main))
    const backups = Array.isArray(track.backup) ? track.backup : Array.isArray(track.backupUrl) ? track.backupUrl : []
    for (const b of backups) {
      if (b && !list.includes(String(b))) list.push(String(b))
    }
    return list
  }
  if (!p.videos || !p.videos.length) {
    return p.url ? { videoUrls: [String(p.url)], audioUrls: [] } : null
  }
  const all = p.videos.slice().sort((a, b) => b.id - a.id)
  const avc = all.filter((t) => /^avc1/i.test(String(t.codecs || '')))
  const want = trackQuality.value || p.quality || 0
  const pool = avc.length ? avc : all
  const v = pool.find((t) => t.id === want) || pool[0] || all[0]
  const a = (p.audios || []).slice().sort((x, y) => Number(y.bandwidth || 0) - Number(x.bandwidth || 0))[0]
  const videoUrls = urlsOf(v)
  if (!videoUrls.length) return null
  return { videoUrls, audioUrls: urlsOf(a) }
}

/** 从当前 playurl 里挑一对能交给 ExoPlayer 的视频/音频地址（AVC 优先，其次 HEVC/AV1） */
function nativeSource(): { videoUrl: string; audioUrl: string } | null {
  const s = nativeSourceAll()
  return s ? { videoUrl: s.videoUrls[0], audioUrl: s.audioUrls[0] || '' } : null
}

/** 0.4.112：网页内核与原生嵌入内核共用的一套播放事件回调 */
function playerHooks(): DashPlayerHooks {
  return {
    onStatus: (s) => {
      status.value = s || ''
    },
    onTime: (cur, dur) => {
      current.value = cur
      // 已知时长（分P / dash.duration）更可信：元素上报更小的值时不覆盖
      if (dur && (!duration.value || dur > duration.value)) duration.value = dur
      updateBuffered()
      if (isAndroid && addrStart) {
        if (performance.now() - addrStart > 30000) {
          if (perfText.value) perfText.value = ''
        } else {
          updatePerf()
        }
      }
    },
    onDuration: (d) => {
      if (d && (!duration.value || d > duration.value)) duration.value = d
    },
    onState: (s, message) => {
      playing.value = s === 'playing'
      if (s === 'waiting') {
        status.value = '缓冲中…'
        noteWaiting()
      } else if (s === 'playing') {
        status.value = ''
        clearWaitTimer()
      } else if (s === 'paused' && message) status.value = message
    },
    onEnded: onEnded,
    onTracks: (t) => {
      trackQuality.value = Number(t && t.video && t.video.id) || 0
    },
    onSlowSeek: (sec) => {
      // 顺拉到超时还没到目标：切到可定位流（单文件 mp4，支持 Range 随机跳）
      void switchToDirect(sec)
    },
    onError: (e) => {
      if (nativeActive.value) fallbackNativeToWeb(e)
      else handlePlayError(e)
    },
    onBuffer: (pct) => {
      bufferedPct.value = pct
    },
  }
}

/** 0.4.112：原生嵌入播放中途出错 → 记下当前进度，切回网页播放器从同一位置继续 */
function fallbackNativeToWeb(e: any) {
  const at = playAt()
  ui.err('原生播放失败，改用网页播放：' + String((e && e.message) || e || '未知错误'))
  nativeEmbedFailed = true
  if (at > 0.5) resumeOverride = at
  destroyPlayer()
  void loadPlayurl(true)
}

/** 0.4.112：把原生 ExoPlayer 嵌进播放区（默认内核）；返回 true 表示原生已接管 */
async function startNativeEmbedded(start: number): Promise<boolean> {
  const el = videoEl.value
  const stage = (el && (el.closest('.player-stage') as HTMLElement | null)) || null
  if (!el || !stage) return false
  // 0.4.113：页面底色必须在加 native-video-on（body 变透明）之前量，否则量到的是透明黑
  const stageBg = pageBg()
  const adapter = createNativeStagePlayer({ video: el, stage, hooks: playerHooks(), bg: stageBg })
  if (!adapter) return false
  clearStartupWatchdog()
  try {
    player = adapter
    nativeActive.value = true
    document.documentElement.classList.add('native-video-on')
    if (start > 0) status.value = `从 ${formatClock(start)} 继续播放`
    // 0.4.107 续播提示在原生嵌入下也照旧（点「从头播放」→ 适配器 seek(0)）
    if (!resumeTipShown && start > 1.5) {
      resumeTipShown = true
      showResumeTip(start)
    }
    await adapter.load(playurl.value, {
      startTime: start,
      volume: volume.value,
      muted: muted.value,
      autoplay: true,
      durationHint: duration.value,
    })
    cdnRetries = 0
    startTimers()
    updatePerf()
    applyRate()
    refreshLocalSubs().catch(() => {})
    if (settings.settings.subAuto) loadOnlineSubs().catch(() => {})
    return true
  } catch (e: any) {
    ui.err('原生播放失败，改用网页播放：' + String((e && e.message) || e || '未知错误'))
    destroyPlayer()
    return false
  }
}

/** 用原生 ExoPlayer 全屏播放（本机 0.4.72；0.4.111 传线路列表 + 错误回传 + 返回位置同步） */
async function openNativePlayer() {
  const nat = nativePlayer()
  if (!nat) return
  const src = nativeSourceAll()
  if (!src) {
    ui.err('还拿不到播放地址，稍等一下再试')
    return
  }
  const at = Math.max(0, playAt())
  const wasPlaying = !!player && !mediaPaused()
  try {
    player?.pause()
  } catch {}
  try {
    const res = await nat.open({
      videoUrl: src.videoUrls[0],
      videoUrls: src.videoUrls,
      audioUrl: src.audioUrls[0] || '',
      audioUrls: src.audioUrls,
      title: video.value.title || '',
      at,
      rate: rate.value || 1,
    })
    const pos = Number(res && res.position) || 0
    const err = String((res && res.error) || '')
    if (err) {
      ui.err('原生播放失败：' + err)
      return
    }
    if (pos > 0.5) {
      resumeOverride = pos
      current.value = pos
      lastSavedAt = pos
      const total = duration.value || 0
      learn
        .save({
          ...(progressData() as any),
          seconds: pos,
          duration: total,
          completed: total > 0 && pos / total > 0.95,
        })
        .catch(() => {})
      if (player) {
        requestSeekTo(pos)
        if (wasPlaying) player.play()
      }
    }
    if (wasPlaying) ui.ok('已回到播放页，继续播放')
  } catch (e: any) {
    ui.err('原生播放失败：' + String((e && e.message) || e))
  }
}
/** 倍速菜单 */
const rateMenu = ref(false)
/** 字幕菜单 */
const subMenu = ref(false)
/** 在线字幕轨道 */
const onlineSubs = ref<SubtitleTrack[]>([])
/** 当前在线字幕语言 */
const subLan = ref('')
/** 在线字幕加载中 */
const subLoading = ref(false)
/** 已经按哪个 cid 拉过在线字幕（去重用） */
const subCidLoaded = ref('')
/** 本地字幕（db.subs） */
const localSubs = ref<any[]>([])
/** 当前本地字幕 key */
const localSubKey = ref('')
/** 手动「关闭字幕」 */
const subOff = ref(false)
/** 字幕字号候选 */
const FONT_SIZES = [
  { v: 18, label: '小' },
  { v: 22, label: '中' },
  { v: 26, label: '大' },
  { v: 32, label: '特大' },
]
/** 字幕位置候选（距底部百分比） */
const SUB_BOTTOMS = [
  { v: 8, label: '靠下' },
  { v: 30, label: '居中' },
  { v: 55, label: '靠上' },
]
/** 控制条是否可见 */
const ctlVisible = ref(true)
/** 控制条自动隐藏的定时器 */
let hideTimer: any = null

/** 详情（空对象兜底，模板里直接取字段） */
const video = computed<Partial<VideoDetail>>(() => (detail.value ? detail.value : {}))
/** 当前 cid */
const cid = computed(() => {
  const p = pages.value[pageIndex.value]
  return p ? p.cid : detail.value && detail.value.cid
})
/** 清晰度候选（playurl.accept_quality 排序后） */
/** 标题区折叠状态（本机 0.4.55：默认折叠成一行，点开再点收起） */
const headCollapsed = ref(localStorage.getItem('study-bili-video-head-collapsed') !== '0')
function toggleHead() {
  headCollapsed.value = !headCollapsed.value
  localStorage.setItem('study-bili-video-head-collapsed', headCollapsed.value ? '1' : '0')
}
/** 分P 下拉弹层 */
const partsOpen = ref(false)
function pickPart(i: number) {
  partsOpen.value = false
  selectPage(i)
}

const qualityList = computed(() => {
  const data = playurl.value
  if (!data) return []
  const list = data.acceptQuality && data.acceptQuality.length ? data.acceptQuality : [data.quality]
  return sortQualities(list)
})
/** 当前清晰度（以实际选中的轨道为准） */
const currentQuality = computed(() => trackQuality.value || playurlQuality.value)

/** 未登录时 1080P 及以上需要登录才能选 */
function isLocked(qn: number) {
  const cur = currentQuality.value || 0
  return !auth.loggedIn && qn >= 80 && cur > 0 && cur <= 480
}

/** playurl 里声明的清晰度 */
const playurlQuality = ref(0)
/** 内核实际选中的轨道 id */
const trackQuality = ref(0)

/** 错误文案的人话版本（拉流失败之类给个更好懂的标题） */
const errHuman = computed(() => {
  const text = String(errorText.value || '').trim()
  const m = /^([^：:]+)[：:]\s*([\s\S]*)$/.exec(text)
  const head = m ? m[1].trim() : text
  const why = m ? m[2].trim() : ''
  return /拉流失败|Failed to fetch|TypeError|NetworkError/i.test(text)
    ? { human: '这条线路暂时拿不到数据', why: why || text }
    : { human: head, why: '' }
})

/** 出错时的诊断行（安卓上才显示，方便排查 WebView 的编码/网络问题） */
const diagLine = computed(() => {
  if (!isAndroid || !errorText.value) return ''
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || ''
  const os = /Windows NT|Macintosh|X11/.test(ua) ? '桌面' : /Android/.test(ua) ? '安卓' : '其他'
  const chrome = /Chrome\/(\d+)/.exec(ua)
  return `源=${typeof location !== 'undefined' ? location.origin : ''} · UA=${os}${chrome ? `/Chrome${chrome[1]}` : ''}`
})

/** 已播放百分比 */
const playedPct = computed(() => (duration.value ? Math.min(100, (current.value / duration.value) * 100) : 0))
/** 分 P 标签（多 P 时才显示） */
const partLabel = computed(() => {
  const p = pages.value[pageIndex.value]
  const title = p ? p.title || p.part : ''
  return p && pages.value.length > 1 ? `P${p.page} ${title || ''}`.trim() : ''
})
/** 是否在学习清单里 */
const inShelf = computed(() => (bvid.value ? learn.inShelf(bvid.value) : false))
/** 本地收藏了几处 */
const collectCount = computed(() => collect.items.filter((i) => i.bvid === bvid.value).length)
/** 收藏弹窗要的视频信息 */
const collectVideo = computed(() => ({ ...progressData(), upName: upName.value }))
/** UP 是否已在 UP 管理名单里 */
const upFollowed = computed(
  () => !!upMid.value && ups.items.some((u) => String(u.mid) === String(upMid.value)),
)
/** 是否有菜单打开（打开时控制条不自动隐藏） */
const menuOpen = computed(() => rateMenu.value || subMenu.value)

/* ------------------------------- 字幕 ------------------------------- */

/** 当前生效的字幕句表（本地优先，其次在线） */
const cues = computed<SubtitleCue[]>(() => {
  if (subOff.value) return []
  const local = localSubs.value.find((s) => s.key === localSubKey.value)
  if (local && local.items && local.items.length) return local.items
  const online = onlineSubs.value.find((s) => s.lan === subLan.value)
  return online && online.items ? online.items : []
})
/** 有字幕可显示 */
const hasSub = computed(() => !subOff.value && cues.value.length > 0)
/** 当前时间点的那句字幕（二分查找） */
const cueText = computed(() => {
  const list = cues.value
  if (!list.length) return ''
  const t = current.value
  let lo = 0
  let hi = list.length - 1
  let hit: SubtitleCue | null = null
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].from <= t) {
      hit = list[mid]
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  if (!hit) return ''
  const end = hit.to || hit.from + 8
  return t <= end ? hit.content : ''
})
/** 字幕样式（字号/位置/背景来自设置） */
const subStyle = computed(() => {
  const s = settings.settings
  return {
    fontSize: `${Number(s.subFontSize) || 22}px`,
    bottom: `${Number(s.subBottom) >= 0 ? Number(s.subBottom) : 10}%`,
    background: s.subBg ? '' : 'transparent',
    textShadow: s.subBg ? '' : '0 1px 4px rgba(0, 0, 0, 0.95)',
  }
})

/* ---------------------------- 字幕文件解析 ---------------------------- */
/* 这一整段就是原 chunk 里的本地字幕解析（srt / vtt / ass），播放页自带，
   因为渲染层没有别的解析器可用。 */

const SUB_EXTS = ['srt', 'vtt', 'ass', 'ssa']

/** 取扩展名（小写） */
function subExt(name: string) {
  const m = /\.([A-Za-z0-9]+)\s*$/.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

/** 是不是支持的字幕文件 */
function isSubtitleFile(path: string) {
  return SUB_EXTS.includes(subExt(path))
}

/** 字节 -> 文本（优先 UTF-8，失败退回 GB18030，与原生读文件保持一致） */
function decodeBytes(input: any): string {
  let bytes = input
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes)
  if (!bytes || typeof bytes.length !== 'number') return ''
  // 去掉 UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    bytes = bytes.subarray(3)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {}
  try {
    return new TextDecoder('gb18030').decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

/** 字幕时间轴 "00:01:02,500" -> 62.5 */
function parseSubTime(input: any): number | null {
  const text = String(input ?? '').trim()
  if (!text) return null
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(text)
  if (!m) return null
  const h = m[1] ? Number(m[1]) : 0
  const min = Number(m[2])
  const sec = Number(m[3])
  const ms = m[4] ? Number(m[4].padEnd(3, '0')) / 1e3 : 0
  return h * 3600 + min * 60 + sec + ms
}

/** 去掉 ASS 的花括号样式、HTML 标签、转义换行等 */
function cleanSubText(input: any): string {
  let text = String(input ?? '')
  text = text.replace(/\{[^}]*\}/g, '')
  text = text.replace(/<\/?[A-Za-z][^>]*>/g, '')
  text = text.replace(/\\N/g, '\n').replace(/\\n/g, '\n').replace(/\\h/g, ' ')
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim()
}

/** 压入一条字幕（时间无效/文本为空就丢弃） */
function pushCue(list: SubtitleCue[], from: number | null, to: number | null, text: any) {
  if (from == null || to == null || !(to > from)) return
  const content = cleanSubText(text)
  if (content) list.push({ from, to, content })
}

/** 解析 SRT / WebVTT */
function parseSrtVtt(raw: string): SubtitleCue[] {
  const list: SubtitleCue[] = []
  const blocks = String(raw)
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
  for (const block of blocks) {
    const lines = block.split('\n')
    const first = (lines[0] || '').trim()
    if (/^WEBVTT/i.test(first) || /^NOTE\b/i.test(first) || /^STYLE\b/i.test(first) || /^REGION\b/i.test(first)) {
      continue
    }
    const idx = lines.findIndex((l) => l.includes('-->'))
    if (idx < 0) continue
    const [start, rest] = lines[idx].split('-->')
    const end = (rest || '').trim().split(/\s+/)[0]
    pushCue(list, parseSubTime(start), parseSubTime(end), lines.slice(idx + 1).join('\n'))
  }
  return list
}

/** 解析 ASS / SSA */
function parseAss(raw: string): SubtitleCue[] {
  const list: SubtitleCue[] = []
  const lines = String(raw)
    .replace(/\r\n?/g, '\n')
    .split('\n')
  let inEvents = false
  let fields: string[] | null = null
  for (const line of lines) {
    const text = line.trim()
    if (/^\[/.test(text)) {
      inEvents = /^\[events\]$/i.test(text)
      continue
    }
    if (!inEvents) continue
    const fmt = /^Format\s*:\s*(.+)$/i.exec(text)
    if (fmt) {
      fields = fmt[1].split(',').map((s) => s.trim().toLowerCase())
      continue
    }
    const row = /^Dialogue\s*:\s*(.+)$/i.exec(text)
    if (!row || !fields) continue
    // Dialogue 的 Text 字段里可能含逗号，所以按 Format 的列数切前面的字段
    const cols: string[] = []
    let rest = row[1]
    for (let i = 0; i < fields.length - 1; i++) {
      const at = rest.indexOf(',')
      if (at < 0) break
      cols.push(rest.slice(0, at))
      rest = rest.slice(at + 1)
    }
    cols.push(rest)
    const pick = (name: string) => {
      const i = fields!.indexOf(name)
      return i >= 0 && i < cols.length ? cols[i] : ''
    }
    pushCue(list, parseSubTime(pick('start')), parseSubTime(pick('end')), pick('text'))
  }
  return list
}

/** 按扩展名/内容判断格式并解析 */
function parseSubtitle(raw: string, ext = '') {
  const text = String(raw ?? '').replace(/^\uFEFF/, '')
  const e = String(ext || '').toLowerCase()
  const isAss =
    e === 'ass' ||
    e === 'ssa' ||
    (!e && /\[events\]/i.test(text) && /^\s*dialogue\s*:/im.test(text))
  const items = isAss ? parseAss(text) : parseSrtVtt(text)
  items.sort((a, b) => a.from - b.from || a.to - b.to)
  return { format: isAss ? 'ass' : 'srt', items }
}

/* ------------------------------- 播放设置 ------------------------------- */

/** 把当前倍速应用到元素上 */
function applyRate() {
  if (nativeActive.value) {
    try {
      player?.setRate?.(rate.value)
    } catch {}
    return
  }
  if (videoEl.value) videoEl.value.playbackRate = rate.value
}

/** 切倍速（并记住偏好） */
async function setRate(v: number) {
  rate.value = v
  rateMenu.value = false
  applyRate()
  try {
    await settings.patch({ playbackRate: v })
  } catch {}
}

/** 拉在线字幕 */
async function loadOnlineSubs() {
  const id = String(cid.value || '')
  if (!id || subLoading.value) return
  if (subCidLoaded.value === id && onlineSubs.value.length) return
  subLoading.value = true
  subCidLoaded.value = id
  onlineSubs.value = []
  subLan.value = ''
  try {
    const res = await bili.video.subtitle(bvid.value, id)
    onlineSubs.value = (res && res.list) || []
    if (onlineSubs.value.length && !subOff.value && !localSubKey.value) {
      subLan.value = onlineSubs.value[0].lan
    }
  } catch {
    onlineSubs.value = []
  } finally {
    subLoading.value = false
  }
}

/** 打开/关闭字幕菜单（首次打开顺带拉一次在线字幕） */
async function toggleSubMenu() {
  subMenu.value = !subMenu.value
  if (!subMenu.value) return
  await refreshLocalSubs()
  await loadOnlineSubs()
  if (!onlineSubs.value.length && !localSubs.value.length) {
    ui.toast('这个视频没有可用字幕，可以点「选择字幕文件…」加载本地字幕')
  }
}

/** 选在线字幕 */
function pickLan(lan: string) {
  subLan.value = lan
  localSubKey.value = ''
  subOff.value = !lan
  subMenu.value = false
}

/** 选本地字幕 */
function pickLocal(key: string) {
  localSubKey.value = key
  subLan.value = ''
  subOff.value = false
  subMenu.value = false
}

/** 刷新本地字幕列表 */
async function refreshLocalSubs(autoPick = true) {
  if (!bvid.value || !cid.value) return
  try {
    localSubs.value = await listLocalSubs(bvid.value, cid.value)
  } catch {
    localSubs.value = []
  }
  if (!localSubs.value.length) {
    localSubKey.value = ''
    return
  }
  if (!localSubs.value.some((s) => s.key === localSubKey.value)) {
    localSubKey.value = autoPick && !subOff.value ? localSubs.value[0].key : ''
  }
}

/** 读取并导入一份本地字幕文件 */
async function loadSubFile(path: string) {
  try {
    const file = await bili.sys.readSubtitle(path)
    const text = decodeBytes(file.bytes)
    const { format, items } = parseSubtitle(text, subExt(file.name))
    if (!items.length) {
      ui.toast(`${file.name}：没解析出字幕内容（支持 srt / vtt / ass）`)
      return false
    }
    const saved = await putLocalSub({
      bvid: bvid.value,
      cid: cid.value as any,
      name: file.name,
      format,
      items,
    } as any)
    if (!saved) {
      ui.toast('字幕保存失败（这个分P还没准备好？）')
      return false
    }
    await refreshLocalSubs()
    pickLocal((saved as any).key)
    ui.toast(`已加载字幕 ${file.name}（${items.length} 句）`)
    return true
  } catch (e: any) {
    ui.toast((e && e.message) || '读字幕失败')
    return false
  }
}

/** 选择字幕文件（可多选） */
async function pickSubFiles() {
  try {
    const list = await bili.sys.pickSubtitle()
    for (const path of list || []) await loadSubFile(path)
  } catch (e: any) {
    ui.toast((e && e.message) || '选择字幕文件失败')
  }
}

/** 删除一份本地字幕 */
async function removeSub(sub: any) {
  await removeLocalSub(sub.key)
  if (localSubKey.value === sub.key) localSubKey.value = ''
  await refreshLocalSubs()
}

/** 把文件拖进播放器也能加载字幕 */
async function onFilesDropped(e: any) {
  const paths = ((e && e.detail && e.detail.paths) || []).filter((p: string) => isSubtitleFile(p))
  for (const p of paths) await loadSubFile(p)
}

/** 改设置（失败也不打断播放） */
async function patchSettings(patch: any) {
  try {
    await settings.patch(patch)
  } catch {}
}

/* ------------------------------- 控制条 ------------------------------- */

/** 安排控制条自动隐藏 */
function scheduleHide() {
  if (hideTimer) clearTimeout(hideTimer)
  if (!settings.settings.autoHideCtl) {
    ctlVisible.value = true
    return
  }
  hideTimer = setTimeout(() => {
    if (playing.value && !menuOpen.value) ctlVisible.value = false
  }, 2800)
}

function onMouseMove() {
  ctlVisible.value = true
  scheduleHide()
}

function onMouseLeave() {
  if (playing.value && !menuOpen.value) ctlVisible.value = false
}

/** 点空白处收起菜单 */
function onGlobalPointerDown(e: any) {
  if (!menuOpen.value) return
  const target = e.target
  if (target && target.closest && target.closest('.ctl-menu-wrap')) return
  rateMenu.value = false
  subMenu.value = false
}

/* ------------------------------- 数据 ------------------------------- */

/** 播放中的状态（控制条按钮/遮罩用） */
const playing = ref(false)

/** 加入 UP 管理名单 */
async function followUp() {
  if (!upMid.value) return
  try {
    await ups.addUp(
      {
        mid: upMid.value,
        name: upName.value,
        face: (video.value.owner && video.value.owner.face) || '',
        sign: '',
      },
      ups.activeGroup && ups.activeGroup !== 'all' ? ups.activeGroup : UNGROUPED,
    )
    ui.ok(`已加入 UP 管理：${upName.value}`)
  } catch (e: any) {
    ui.err(e.message || '加入失败')
  }
}

/** 进入页面时把播放器偏好同步到元素上 */
function resetPlayerPrefs() {
  volume.value = settings.settings.playerVolume
  muted.value = false
  lastVolumePatched = volume.value
  rate.value = Number(settings.settings.playbackRate) || 1
  ctlVisible.value = true
}

/** UP 名（数据桥给的是 owner.name，兼容直接给 upName 的情况） */
const upName = computed(() => {
  const d = video.value
  return (d as any).upName || (d.owner && d.owner.name) || ''
})
/** UP mid */
const upMid = computed(() => {
  const d = video.value as any
  return (d.owner && d.owner.mid) || d.upMid || null
})

/** 载入视频详情 + 分 P */
async function loadAll() {
  const id = bvid.value
  if (!id) return
  destroyPlayer()
  loading.value = true
  errorText.value = ''
  status.value = ''
  detail.value = null
  pages.value = []
  playurl.value = null
  related.value = []
  notes.value = []
  noteText.value = ''
  tab.value = 'intro'
  resetPlayerPrefs()
  try {
    const [info, list] = await Promise.all([
      bili.video.view(id),
      bili.video.pages(id).catch(() => []),
    ])
    detail.value = info
    pages.value = list.length
      ? list
      : [
          {
            cid: info.cid,
            page: 1,
            title: info.title,
            part: info.title,
            duration: info.duration,
          },
        ]
  } catch (e: any) {
    errorText.value = e.message || '视频信息加载失败'
    loading.value = false
    return
  }

  // 初始分P：query.p > query.cid > 本地学习记录
  const qp = Number(route.query.p || 0)
  const qcid = String(route.query.cid || '')
  const byQuery = qp >= 1 && qp <= pages.value.length ? qp - 1 : -1
  const byCid = qcid ? pages.value.findIndex((p) => String(p.cid) === qcid) : -1
  const saved = learn.list.find(
    (p) => p.bvid === id && p.page >= 1 && p.page <= pages.value.length,
  )
  pageIndex.value = byQuery >= 0 ? byQuery : byCid >= 0 ? byCid : saved ? saved.page - 1 : 0
  loading.value = false
  await nextTick()
  // 笔记/相关推荐不依赖拉流：先加载，避免拉流慢或失败时笔记区一直空着
  loadRelated()
  loadNotes()
  await loadPlayurl()
  if (detail.value && detail.value.bvid) learn.save(progressData() as any).catch(() => {})
}

/** 相关推荐 */
async function loadRelated() {
  try {
    related.value = await bili.video.related(bvid.value)
  } catch {
    related.value = []
  }
}

/** 本机笔记：按「视频 + 分P」独立，切分P/切视频都只看到自己那一份 */
/** 最近一条笔记的预览（时间 + 前 40 字） */
const latestNoteText = computed(() => {
  const n = notes.value[0]
  if (!n) return '还没有笔记，点这一条记第一条'
  const t = String(n.text || '').replace(/\s+/g, ' ')
  return `${formatClock(n.sec)} · ${t.length > 40 ? t.slice(0, 40) + '…' : t}`
})

/** 点笔记条任意位置 → 光标进输入框 */
function focusNoteInput() {
  noteInputEl.value?.focus()
}

/** 输入框随内容自动长高（单行起步，最多约 5 行） */
function autoGrowNote() {
  const el = noteInputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 96) + 'px'
}

/** Esc：清空并失焦 */
function clearNoteInput() {
  noteText.value = ''
  noteInputEl.value?.blur()
}

async function loadNotes() {
  try {
    const rows = await db.notes.where('bvid').equals(bvid.value).toArray()
    const cur = String(cid.value || '')
    notes.value = rows
      .filter((n: any) => !cur || String(n.cid || '') === cur)
      .sort((a: any, b: any) => (b.at || 0) - (a.at || 0))
  } catch {
    notes.value = []
  }
}

/** 学习进度要写库的字段 */
function progressData() {
  const d = video.value as any
  const page = pages.value[pageIndex.value]
  return {
    // 本机定制 0.4.11：离开播放页时当前路由的 params.bvid 已经变成空串，
    // 这里必须用本页实例打开时的 bvid，否则 flushProgress() 写库会被 learn.save 当成脏数据丢掉，
    // 导致「退出后再次播放」只能退回到上一次 5 秒定时存的旧进度（或从 0 开始）。
    bvid: openedBvid || bvid.value,
    cid: cid.value,
    title: partLabel.value || d.title || '',
    cover: d.cover || '',
    upName: upName.value || '',
    upMid: upMid.value,
    page: page ? page.page : 1,
    duration: duration.value || d.duration || 0,
  }
}

/** 学习时长归属的 UP（addSeconds 用） */
function upInfo() {
  const name = upName.value
  const mid = upMid.value
  return !name && !mid ? null : { mid, name }
}

/** 起播时间点：收回小窗的续播点 > query.t > 本地进度（进度接近末尾或太靠前就从 0 开始） */
function startTime() {
  if (resumeOverride > 0) {
    const at = resumeOverride
    resumeOverride = 0
    return at
  }
  const t = Number(route.query.t || 0)
  if (t > 0) return t
  const saved = learn.get(bvid.value, cid.value)
  if (!saved || !saved.seconds) return 0
  const pageDur = Number((pages.value[pageIndex.value] || {}).duration) || 0
  const total = saved.duration || pageDur || video.value.duration || 0
  if ((total && saved.seconds > total - 12) || saved.seconds < 4) return 0
  return saved.seconds
}

/** 拉播放地址 + 起播 */
/** 是不是「线路拿不到数据」这类可自动重试的错误 */
function isCdnError(text: string) {
  return /Failed to fetch|NetworkError|TypeError|拉流失败|net::ERR|加载失败|fetch 失败/i.test(text)
}

/** 拉流线路「连上但不给数据」（空闲超时换线）的报错 */
function isStallError(text: string) {
  return /没有新数据|线路.*没有数据/i.test(text)
}

/** 播放出错统一入口：CDN 抖动先自动换线路重试（最多 2 次），仍失败才把错误卡片给用户 */
function handlePlayError(e: any) {
  const msg = String((e && e.message) || e || '播放失败')
  if (isStallError(msg) && stallRetries < 1) {
    stallRetries++
    errorText.value = ''
    status.value = '拉流线路无响应，正在重新获取播放地址…'
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = window.setTimeout(() => {
      retryTimer = null
      loadPlayurl().catch(() => {})
    }, 700)
    return
  }
  if (isCdnError(msg) && cdnRetries < 2) {
    cdnRetries++
    errorText.value = ''
    status.value = `这条线路暂时拿不到数据，正在自动换线路（第 ${cdnRetries} 次重试）…`
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = window.setTimeout(() => {
      retryTimer = null
      loadPlayurl().catch(() => {})
    }, 900)
    return
  }
  errorText.value = msg
  status.value = ''
}

let stallRetries = 0

/** 高清线路都拉不动时，降到 720P 再取一次地址 */
async function retryLowerQuality() {
  stallTimes = []
  autoDowngrades = 0
  settings.patch({ defaultQuality: 64 })
  stallRetries = 0
  cdnRetries = 0
  status.value = '正在按 720P 重新获取地址…'
  await loadPlayurl(true)
}

async function loadPlayurl(manual?: any) {
  if (directMode.value) {
    directMode.value = false
    stopTimers()
    try {
      videoEl.value?.removeAttribute('src')
      videoEl.value?.load()
    } catch {}
  }
  if (manual) {
    cdnRetries = 0
    stallRetries = 0
  }
  if (slowHintTimer) {
    clearTimeout(slowHintTimer)
    slowHintTimer = null
  }
  clearStartupWatchdog()
  const qn = Number(settings.settings.defaultQuality) || 80
  status.value = '正在获取播放地址…'
  errorText.value = ''
  watchedSeconds = 0
  checkedIn = false
  addrStart = performance.now()
  addrMs = 0
  firstFrameMs = 0
  perfText.value = ''
  // 小窗里正在播同一条视频（本机定制 0.4.11）：把视频收回本页，从离开时的位置继续播，
  // 不再只留一个占位画面——否则「退出播放页后再打开」看起来就像进度丢了。
  if (mini.open && mini.bvid === bvid.value) {
    const at = Number(mini.currentTime) || Number(mini.startTime) || 0
    mini.close()
    if (at > 0.5) resumeOverride = at
    status.value = ''
  } else {
    // 0.4.73：从小窗回跳时先普通起播、出首帧再 seek（避免冷启动深定位卡死）
    const miniAt = mini.takeResumeAt()
    if (miniAt > 0.5) resumeOverride = miniAt
  }
  ;(window as any).__playLog = { source: 'online', bvid: bvid.value, cid: String(cid.value) }

  let data: any = null
  try {
    data = await bili.video.playurl(bvid.value, cid.value, qn)
    addrMs = performance.now() - addrStart
  } catch (e: any) {
    errorText.value = e.message || '播放地址获取失败'
    status.value = ''
    return
  }

  try {
    playurl.value = data
    playurlQuality.value = data.quality || qn
    trackQuality.value = 0
    // 总时长：分P duration 优先，其次 dash.duration（毫秒），最后详情 duration
    const dashSec = data.dash && data.dash.duration ? data.dash.duration / 1e3 : 0
    const pageDur = Number((pages.value[pageIndex.value] || {}).duration) || 0
    const fallback = parseSec((video.value as any).duration)
    duration.value =
      pageDur > 3 && pageDur < 86400
        ? pageDur
        : dashSec > 3 && dashSec < 86400
          ? dashSec
          : fallback || dashSec || 0
  } catch (e: any) {
    errorText.value = e.message || '播放地址获取失败'
    status.value = ''
    return
  }

  await nextTick()
  if (!videoEl.value) return
  const start = startTime()
  // 0.4.112：安卓上默认把原生 ExoPlayer 嵌进播放区（设置 → 播放 → 播放内核可切回「仅网页播放器」）
  if (!manual && nativeAvailable && (settings.settings.playerEngine || 'auto') !== 'web' && !nativeEmbedFailed) {
    const ok = await startNativeEmbedded(start)
    if (ok) return
    nativeEmbedFailed = true
  }

  if (!player) {
    player = createDashPlayer(videoEl.value, playerHooks())
    player.setDurationHint?.(duration.value)
  }

  if (start > 0) status.value = `从 ${formatClock(start)} 继续播放`
  // 0.4.107：首次打开且从上次位置续播 → 给提示 + 「从头播放」（切清晰度/重试/换 P 不再提示）
  if (!manual && !resumeTipShown && start > 1.5) {
    resumeTipShown = true
    showResumeTip(start)
  }
  try {
    await player.load(playurl.value, {
      startTime: start,
      volume: volume.value,
      muted: muted.value,
      autoplay: true,
      durationHint: duration.value,
    })
    cdnRetries = 0
    startTimers()
    updatePerf()
    startStartupWatchdog(start)
    // 起播慢时给个人话提示（数据其实早到了，多半是没播起来）
    // 起播 2.5 秒还没动、但数据已经可播 → 直接盖大按钮（比小字显眼）
    if (playMaskTimer) clearTimeout(playMaskTimer)
    playMaskTimer = setTimeout(() => {
      playMaskTimer = null
      const el = videoEl.value
      if (firstFrameMs || !el || !el.paused || errorText.value) return
      if (el.readyState < 2) return
      showPlayMask.value = true
    }, 2500)

    if (slowHintTimer) clearTimeout(slowHintTimer)
    slowHintTimer = setTimeout(() => {
      slowHintTimer = null
      const el = videoEl.value
      if (firstFrameMs || !el || !el.paused || errorText.value) return
      status.value = '线路在但没播起来：点一下画面（或等自动静音重试）'
      showPlayMask.value = true
    }, 6000)
    applyRate()
    refreshLocalSubs().catch(() => {})
    if (settings.settings.subAuto) loadOnlineSubs().catch(() => {})
  } catch (e: any) {
    handlePlayError(e)
  }
}

/** 销毁播放器并清理状态 */
function destroyPlayer() {
  dismissResumeTip()
  player && (player.destroy(), (player = null))
  nativeActive.value = false
  try {
    document.documentElement.classList.remove('native-video-on')
  } catch {}
  directMode.value = false
  if (videoEl.value) {
    try {
      videoEl.value.removeAttribute('src')
      videoEl.value.load()
    } catch {}
  }
  stopTimers()
  playing.value = false
  current.value = 0
  duration.value = 0
  bufferedPct.value = 0
  status.value = ''
  subLan.value = ''
  onlineSubs.value = []
  subCidLoaded.value = ''
  localSubs.value = []
  localSubKey.value = ''
}

/** 缩到右下角小窗播放（本机 0.4.76：取消系统画中画，恢复自绘小窗） */
function toMini() {
  const el = videoEl.value
  const at =
    (el && Number.isFinite(el.currentTime) && el.currentTime > 0 ? el.currentTime : 0) || current.value || 0
  mini.play({
    bvid: bvid.value,
    cid: cid.value,
    page: pageIndex.value + 1,
    title: video.value.title || '',
    upName: upName.value || '',
    cover: video.value.cover || '',
    duration: duration.value || 0,
    qn: trackQuality.value || playurlQuality.value || 0,
    startTime: at,
  })
  destroyPlayer()
  ui.toast('已缩到小窗播放，可以接着翻别的页面')
}

/** 从小窗收回本页播放 */
function fromMini() {
  const at = Math.floor(mini.currentTime || 0)
  const page = Number(mini.page) || pageIndex.value + 1
  mini.close()
  const query: any = {
    ...(page > 1 ? { p: String(page) } : {}),
    ...(at > 3 ? { t: String(at) } : {}),
  }
  router.replace({ name: 'video', params: { bvid: bvid.value }, query })
  nextTick(() => loadPlayurl())
}

/** 页面正在卸载（刷新/关闭窗口）：这种「离开」不该弹小窗，先把进度落一次库 */
let unloadingPage = false
function onPageUnload() {
  unloadingPage = true
  saveProgressNow()
}

/** 切到后台（锁屏/切 App）：也补一次进度，回来还能接着看（0.4.107） */
function onVisibilityChange() {
  if (document.visibilityState === 'hidden') saveProgressNow()
}

/**
 * 离开播放页时自动把视频缩成右下角小圆圈并暂停（本机定制 0.4.8）
 *
 * 触发：点左侧导航（学习/习惯/本地/UP 管理/收藏/设置）、任意视频卡、返回等任何页面切换；
 * 不触发：切到另一个视频、换分P（路由还是 video，属于同页重建）、刷新/关闭窗口、视频没加载成功。
 * 点小圆圈回到播放页后会自动从暂停处继续播（见 MiniPlayer 的 backToVideo / fromMini）。
 */
function autoMiniOnLeave() {
  if (unloadingPage) return
  // 本机 0.4.107：设置 → 播放 → 「退出播放页缩成小圆」关掉时，直接退出（进度已由 flushProgress 落库）
  if (settings.settings.exitMini === false) return
  if (mini.open) return
  if (!player || !detail.value || errorText.value) return
  if (router.currentRoute.value.name === 'video') return
  const el = videoEl.value
  const at =
    (el && Number.isFinite(el.currentTime) && el.currentTime > 0 ? el.currentTime : 0) || current.value || 0
  // 路由参数这一刻已经变成目的页，bvid 要用进入本页时记下的值
  const miniBvid = openedBvid || String((detail.value as any)?.bvid || '')
  if (!miniBvid) return
  mini.play({
    bvid: miniBvid,
    cid: cid.value,
    page: pageIndex.value + 1,
    title: video.value.title || '',
    upName: upName.value || '',
    cover: video.value.cover || '',
    duration: duration.value || 0,
    qn: trackQuality.value || playurlQuality.value || 0,
    startTime: at,
    paused: true,
  })
}

/** 自动打卡（累计看满 300 秒且设置里开了 autoCheckin） */
function autoCheckin() {
  if (watchedSeconds < 300 || checkedIn || !settings.settings.autoCheckin) return
  if (learn.isChecked()) {
    checkedIn = true
    return
  }
  checkedIn = true
  learn
    .checkin()
    .then((done) => {
      if (done) ui.toast(`已自动打卡 · 连续 ${learn.checkinStreak} 天`)
    })
    .catch(() => {})
}

/** 开始计时：学习时长心跳 + 进度落库 */
function startTimers() {
  stopTimers()
  // 每 1 秒累计一次学习时长，满 10 秒写一次库
  secondsTimer = setInterval(() => {
    if (!player) return
    if (mediaPlaying()) {
      secondsAcc += 1
      watchedSeconds += 1
      autoCheckin()
      if (secondsAcc >= 10) {
        const sec = secondsAcc
        secondsAcc = 0
        learn
          .addSeconds(sec, upInfo())
          .catch((e: any) => console.error('[learn] 学习时长写入失败', (e && e.message) || e))
      }
    }
    updateBuffered()
  }, 1000)
  // 每 5 秒把播放位置写进学习进度
  saveTimer = setInterval(() => {
    if (!player) return
    const at = playAt()
    if (at <= 0 || (lastSavedAt >= 0 && Math.abs(at - lastSavedAt) < 2)) return
    lastSavedAt = at
    const total = duration.value || 0
    learn
      .save({
        ...(progressData() as any),
        seconds: at,
        duration: total,
        completed: total > 0 && at / total > 0.95,
      })
      .then(() => {
        if (total > 0 && at / total > 0.95) {
        }
      })
      .catch((e: any) => console.error('[learn] 进度保存失败', (e && e.message) || e))
  }, 5000)
}

/** 停止计时并补写一次学习时长 */
function stopTimers() {
  if (secondsTimer) clearInterval(secondsTimer)
  if (saveTimer) clearInterval(saveTimer)
  secondsTimer = null
  saveTimer = null
  if (secondsAcc > 0) {
    const sec = secondsAcc
    secondsAcc = 0
    learn
      .addSeconds(sec, upInfo())
      .catch((e: any) => console.error('[learn] 学习时长写入失败', (e && e.message) || e))
  }
}

/** 立刻把当前播放位置写库（不停止计时器）：切后台/关页/隐藏时用（0.4.107） */
function saveProgressNow() {
  if (!player) return
  const at = playAt()
  const total = duration.value || 0
  if (at > 0) {
    lastSavedAt = at
    learn
      .save({
        ...(progressData() as any),
        seconds: at,
        duration: total,
        completed: total > 0 && at / total > 0.95,
      })
      .catch(() => {})
  }
}

/** 切分P / 离开页面前落一次库 */
function flushProgress() {
  saveProgressNow()
  stopTimers()
}

/** 关掉「已从上次看到…」提示 */
function dismissResumeTip() {
  resumeTipAt.value = 0
  if (resumeTipTimer) {
    clearTimeout(resumeTipTimer)
    resumeTipTimer = null
  }
}

/** 显示「已从上次看到 mm:ss 继续播放」提示（0.4.107） */
function showResumeTip(at: number) {
  if (!(at > 1.5)) return
  resumeTipAt.value = Math.floor(at)
  if (resumeTipTimer) clearTimeout(resumeTipTimer)
  resumeTipTimer = window.setTimeout(() => {
    resumeTipTimer = null
    resumeTipAt.value = 0
  }, 8000)
}

/** 点「从头播放」：跳回 0 秒并关掉提示 */
function restartFromTop() {
  dismissResumeTip()
  lastSavedAt = -1
  resumeOverride = 0
  try {
    player && player.seek(0)
  } catch {}
  const el = videoEl.value
  if (el) {
    try {
      el.currentTime = 0
    } catch {}
  }
  current.value = 0
  ui.toast('已从头开始播放')
}

/** 更新已缓冲百分比 */
function updateBuffered() {
  // 0.4.112：原生嵌入时缓冲条由适配器 onBuffer 驱动，不读 <video>.buffered
  if (nativeActive.value) return
  const el = videoEl.value
  if (!el) return
  try {
    const b = el.buffered
    if (!b.length) return
    const end = b.end(b.length - 1)
    const total = duration.value || 0
    bufferedPct.value = total ? Math.min(100, (end / total) * 100) : 0
  } catch {}
}

/** 播放结束：记完成 + 自动下一 P */
function onEnded() {
  playing.value = false
  const total = duration.value || 0
  learn.save({ ...(progressData() as any), seconds: total, duration: total, completed: true }).catch(() => {})
  if (settings.settings.autoNext && pageIndex.value + 1 < pages.value.length) {
    ui.toast('自动播放下一 P')
    selectPage(pageIndex.value + 1)
  }
}

/* ------------------------------- 播放控制 ------------------------------- */

/** 起播遮罩：点一下 → 恢复声音并立刻播（本机 0.4.63） */
function startFromMask() {
  showPlayMask.value = false
  const el = videoEl.value
  if (el) el.muted = false
  if (directMode.value) {
    el?.play().catch(() => {})
    return
  }
  if (player) player.play()
  else el?.play().catch(() => {})
  if (slowHintTimer) {
    clearTimeout(slowHintTimer)
    slowHintTimer = null
  }
}

function togglePlay() {
  const el = videoEl.value
  if (directMode.value) {
    if (!el) return
    if (el.paused) el.play().catch(() => {})
    else el.pause()
    return
  }
  if (!player) return
  if (mediaPaused()) player.play()
  else player.pause()
}

/** 统一跳转入口：普通模式交给播放器，单文件模式直接改 currentTime */
function requestSeekTo(sec: number) {
  const at = Math.max(0, sec)
  if (directMode.value) {
    const el = videoEl.value
    if (!el) return
    try {
      el.currentTime = at
    } catch {}
    current.value = at
    return
  }
  if (!player) return
  player?.requestSeek(at)
}

/** 单文件流的时间/时长同步 */
function onDirectTime() {
  const el = videoEl.value
  if (!el) return
  current.value = el.currentTime || 0
  const d = el.duration
  if (d && isFinite(d) && d > 0) duration.value = d
  updateBuffered()
}

/**
 * 切到单文件流（playurl 的 fnval=1 / durl）：该流支持 HTTP Range，跳哪都快。
 * 只在「线路没有索引、顺拉超时」时触发（见 DashPlayerHooks.onSlowSeek）。
 */
/** 起播看门狗：6 秒还没画面 → 重新取一次播放地址；再 4 秒不行 → 切可定位单文件流 */
function clearStartupWatchdog() {
  if (startupTimer) {
    clearTimeout(startupTimer)
    startupTimer = null
  }
  if (startupRetryTimer) {
    clearTimeout(startupRetryTimer)
    startupRetryTimer = null
  }
}

function startStartupWatchdog(at: number) {
  clearStartupWatchdog()
  startupTimer = setTimeout(() => {
    startupTimer = null
    const el = videoEl.value
    if (firstFrameMs || errorText.value) return
    if (el && !el.paused) return
    status.value = '这条线路卡住了，正在重新取播放地址…'
    void loadPlayurl()
    startupRetryTimer = setTimeout(() => {
      startupRetryTimer = null
      const el2 = videoEl.value
      if (firstFrameMs || errorText.value) return
      if (el2 && !el2.paused) return
      status.value = '这样还是卡，正在切可定位流…'
      void switchToDirect(at > 3 ? at : 0)
    }, 4200)
  }, 6000)
}

async function switchToDirect(sec: number) {
  if (directMode.value || directLoading.value) return
  if (!bili.video.downloadUrl) return
  directLoading.value = true
  status.value = '这条线路不支持定位，正在切到可定位流…'
  try {
    const info: any = await bili.video.downloadUrl(bvid.value, cid.value as any, 0)
    const url = info && info.url
    if (!url) throw new Error('没有可用的单文件地址')
    destroyPlayer()
    directMode.value = true
    await nextTick()
    const el = videoEl.value
    if (!el) throw new Error('播放器未就绪')
    el.src = url
    el.load()
    await new Promise<void>((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        el.removeEventListener('loadedmetadata', finish)
        resolve()
      }
      el.addEventListener('loadedmetadata', finish)
      setTimeout(finish, 5000)
    })
    el.addEventListener('timeupdate', onDirectTime)
    el.addEventListener('play', () => {
      playing.value = true
    })
    el.addEventListener('pause', () => {
      playing.value = false
    })
    try {
      const total = el.duration && isFinite(el.duration) ? el.duration : sec
      el.currentTime = Math.min(sec, Math.max(0, total - 0.2))
    } catch {}
    el.play().catch(() => {})
    current.value = el.currentTime || sec
    status.value = ''
    ui.toast('这条线路不支持精准定位，已切到可定位流', 'info', 3200)
    startTimers()
    updatePerf()
  } catch (e: any) {
    status.value = ''
    ui.toast('切换可定位流失败：' + (e.message || '未知原因'), 'err', 4200)
  } finally {
    directLoading.value = false
  }
}

/* ---------------- 画面手势：横滑调进度 / 双击快进快退（0.4.34） ---------------- */

/** 手势浮层（横滑/双击时显示目标时间） */
const seekHint = ref<{ delta: number; target: number } | null>(null)
let stageGesture: { id: number; x: number; y: number; startT: number; mode: 'pending' | 'seek' | 'ignore' } | null = null
let stageTapTimer: any = null
let stageLastTap = { t: 0, x: 0, y: 0 }
let suppressStageClick = false
/** 横滑灵敏度：整个画面宽度对应 ±120 秒 */
const STAGE_SEEK_SPAN = 120

function onStagePointerDown(e: PointerEvent) {
  const target = e.target as HTMLElement | null
  // 控制条/按钮区域不接管，避免抢进度条拖动和按钮点击（0.4.107：续播提示条里的「从头播放」也一样）
  if (target && target.closest && target.closest('.stage-ui, .resume-tip')) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  stageGesture = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    startT: playAt(),
    mode: 'pending',
  }
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {}
}

function onStagePointerMove(e: PointerEvent) {
  const g = stageGesture
  if (!g || g.id !== e.pointerId) return
  const dx = e.clientX - g.x
  const dy = e.clientY - g.y
  if (g.mode === 'pending') {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
    g.mode = Math.abs(dx) > Math.abs(dy) ? 'seek' : 'ignore'
    if (g.mode === 'ignore') return
    ctlVisible.value = false
  }
  if (g.mode !== 'seek') return
  const w = Math.max(240, (e.currentTarget as HTMLElement).getBoundingClientRect().width)
  const delta = Math.round((dx / w) * STAGE_SEEK_SPAN)
  const total = duration.value || 0
  const target = Math.max(0, Math.min(g.startT + delta, total > 1 ? total - 0.4 : g.startT + delta))
  seekHint.value = { delta, target }
}

function onStagePointerUp(e: PointerEvent) {
  const g = stageGesture
  stageGesture = null
  if (!g || g.id !== e.pointerId) return
  if (g.mode === 'seek') {
    suppressStageClick = true
    const hint = seekHint.value
    seekHint.value = null
    // 只跳一次（播放器内部再做防抖/串行化）
    if (hint && Math.abs(hint.delta) >= 2) requestSeekTo(hint.target)
    setTimeout(() => {
      suppressStageClick = false
    }, 400)
    return
  }
  if (g.mode === 'ignore') return
  // 鼠标交给 click / dblclick，触摸在这里判定单击 vs 双击
  if (e.pointerType === 'mouse') return
  suppressStageClick = true
  setTimeout(() => {
    suppressStageClick = false
  }, 400)
  const now = Date.now()
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  if (now - stageLastTap.t < 320 && Math.abs(e.clientX - stageLastTap.x) < 80) {
    if (stageTapTimer) {
      clearTimeout(stageTapTimer)
      stageTapTimer = null
    }
    const step = Number(settings.settings.seekStep) || 10
    const leftHalf = e.clientX < rect.left + rect.width / 2
    const at = Math.max(0, playAt() + (leftHalf ? -step : step))
    requestSeekTo(at)
    const total = duration.value || at
    seekHint.value = { delta: leftHalf ? -step : step, target: Math.min(at, Math.max(0, total - 0.4)) }
    setTimeout(() => {
      seekHint.value = null
    }, 700)
    stageLastTap = { t: 0, x: 0, y: 0 }
    return
  }
  stageLastTap = { t: now, x: e.clientX, y: e.clientY }
  if (stageTapTimer) clearTimeout(stageTapTimer)
  stageTapTimer = setTimeout(() => {
    stageTapTimer = null
    togglePlay()
  }, 240)
}

function onStagePointerCancel() {
  stageGesture = null
  seekHint.value = null
}

function onVideoClick() {
  if (suppressStageClick) return
  togglePlay()
}

/** 前进/后退 n 秒（键盘 ←/→） */
function seekBy(n: number) {
  if (!player && !directMode.value) return
  requestSeekTo(playAt() + n)
}

/** 进度条按下：拖动预览 + 松手 seek */
function onSeekPointerDown(e: PointerEvent) {
  if (!duration.value) return
  const el = e.currentTarget as HTMLElement
  const posAt = (ev: PointerEvent) => {
    const rect = el.getBoundingClientRect()
    const pct = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width))
    current.value = pct * duration.value
  }
  const onUp = (ev: PointerEvent) => {
    const rect = el.getBoundingClientRect()
    const pct = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width))
    requestSeekTo(pct * duration.value)
    window.removeEventListener('pointermove', posAt)
    window.removeEventListener('pointerup', onUp)
  }
  posAt(e)
  window.addEventListener('pointermove', posAt)
  window.addEventListener('pointerup', onUp)
}

/** 静音开关 */
function toggleMute() {
  muted.value = !muted.value
  player && player.setMuted?.(muted.value)
}

/** 选分P */
async function selectPage(i: number) {
  if (i === pageIndex.value) return
  flushProgress()
  pageIndex.value = i
  lastSavedAt = -1
  router.replace({ name: 'video', params: { bvid: bvid.value }, query: { p: i + 1 } })
  status.value = '切换分P…'
  // 笔记按分P独立：换 P 后清空草稿、重载这一 P 的笔记
  noteText.value = ''
  await Promise.all([loadPlayurl(), loadNotes()])
}

/** 切清晰度（重新拉一次 playurl） */
async function selectQuality(qn: number) {
  if (isLocked(qn)) {
    ui.toast('未登录时选不了这一档，扫码登录后可用')
    ui.askLogin()
    return
  }
  if (!player) return
  if (qn === playurlQuality.value) return
  stallTimes = []
  autoDowngrades = 0
  clearWaitTimer()
  const at = playAt()
  playurlQuality.value = qn
  status.value = `切换到 ${qualityName(qn)}…`
  try {
    const data = await bili.video.playurl(bvid.value, cid.value, qn)
    playurl.value = data
    await player.load(data, {
      startTime: at,
      volume: volume.value,
      muted: muted.value,
      autoplay: true,
      durationHint: duration.value,
    })
    settings.patch({ defaultQuality: qn })
    ui.ok(`已切换到 ${qualityName(qn)}`)
  } catch (e: any) {
    ui.err(e.message || '清晰度切换失败')
    status.value = ''
  }
}

/** 全屏 / 退出全屏 */
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await wrapEl.value?.requestFullscreen()
  } catch {}
}

/** 音量滑块 */
function onVolumeInput() {
  player && player.setVolume(volume.value)
  if (muted.value && volume.value > 0) {
    muted.value = false
    player && player.setMuted?.(false)
  }
  if (Math.abs(volume.value - lastVolumePatched) > 0.05) {
    lastVolumePatched = volume.value
    settings.patch({ playerVolume: volume.value })
  }
}

/** 加入/移出学习清单 */
async function toggleShelf() {
  if (!video.value.bvid) return
  const added = await learn.shelfToggle({
    bvid: bvid.value,
    title: video.value.title,
    cover: video.value.cover,
    upName: upName.value,
    upMid: upMid.value,
    duration: video.value.duration,
  } as any)
  ui.toast(added ? '已加入学习清单' : '已从学习清单移除')
}

/* ------------------------------- 笔记 ------------------------------- */

/** 保存笔记（记录当前时间点） */
async function saveNote() {
  const text = noteText.value.trim()
  if (!text) return
  const sec = Math.floor(playAt())
  const noteId = await db.notes.add({
    bvid: bvid.value,
    cid: cid.value as any,
    sec,
    text,
    at: Date.now(),
    title: String(video.value.title || ''),
    page: pageIndex.value + 1,
    // 本机定制 0.4.101：顺带记下当前分P名，笔记页显示分P全称用
    part: String((pages.value[pageIndex.value] as any)?.part || (pages.value[pageIndex.value] as any)?.title || ''),
    duration: Number(video.value.duration || 0),
  } as any)
  noteText.value = ''
  await loadNotes()
  ui.ok('笔记已保存')
}

async function removeNote(id: number) {
  await db.notes.delete(id)
  await loadNotes()
}

/* ------------------------------- 其它 ------------------------------- */

function openExternal() {
  bili.sys.openExternal(`https://www.bilibili.com/video/${bvid.value}`).catch(() => {})
}

async function copyBvid() {
  const id = bvid.value
  if (!id) return
  try {
    await navigator.clipboard.writeText(id)
    ui.ok(`已复制 BV 号 ${id}`)
  } catch {
    ui.err(`复制失败，BV 号是 ${id}`)
  }
}

/** 键盘快捷键：空格播放/暂停、←→ 快退快进、↑↓ 音量、F 全屏 */
function onKeydown(e: KeyboardEvent) {
  const tag = document.activeElement && document.activeElement.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.code === 'ArrowLeft') {
    seekBy(-settings.settings.seekStep)
  } else if (e.code === 'ArrowRight') {
    seekBy(settings.settings.seekStep)
  } else if (e.code === 'ArrowUp') {
    volume.value = Math.min(1, volume.value + 0.05)
    onVolumeInput()
  } else if (e.code === 'ArrowDown') {
    volume.value = Math.max(0, volume.value - 0.05)
    onVolumeInput()
  } else if (e.code === 'KeyF') {
    toggleFullscreen()
  }
}

/* ------------------------------- 生命周期 ------------------------------- */

// 换视频（路由 bvid 变化）重新加载整页
watch(
  () => route.params.bvid,
  () => {
    loadAll()
  },
)

// 开播时记录首帧时间，并开始自动隐藏控制条
watch(playing, (val) => {
  if (val) {
    clearStartupWatchdog()
    if (showPlayMask.value) showPlayMask.value = false
    if (isAndroid && addrStart && !firstFrameMs) {
      firstFrameMs = performance.now() - addrStart
      updatePerf()
    }
    if (slowHintTimer) {
      clearTimeout(slowHintTimer)
      slowHintTimer = null
    }
    scheduleHide()
  } else {
    ctlVisible.value = true
    if (hideTimer) clearTimeout(hideTimer)
  }
})

// 菜单打开时控制条常驻
watch(menuOpen, (val) => {
  if (val) ctlVisible.value = true
})

onMounted(async () => {
  openedBvid = bvid.value
  await settings.init()
  await learn.init()
  try {
    await collect.init()
    await ups.init()
  } catch (e: any) {
    console.warn('[video] 本机收藏/UP 名单初始化失败：', e && e.message)
  }
  await loadAll()
  startTimers()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', onGlobalPointerDown, true)
  window.addEventListener('bili:files-dropped', onFilesDropped as any)
  window.addEventListener('beforeunload', onPageUnload)
  window.addEventListener('pagehide', onPageUnload)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
  window.removeEventListener('bili:files-dropped', onFilesDropped as any)
  window.removeEventListener('beforeunload', onPageUnload)
  window.removeEventListener('pagehide', onPageUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (hideTimer) clearTimeout(hideTimer)
  dismissResumeTip()
  flushProgress()
  autoMiniOnLeave()
  destroyPlayer()
})
</script>

<template>
  <!-- 加载中 -->
  <div v-if="loading" class="panel row" style="gap: 12px">
    <span class="spinner" />
    <span class="dim">正在加载视频…</span>
  </div>

  <div v-else-if="detail" class="watch">
    <div style="min-width: 0">
      <div ref="wrapEl" class="player-wrap" @mousemove="onMouseMove" @mouseleave="onMouseLeave">
        <div
          class="player-stage"
          @dblclick="toggleFullscreen"
          @pointerdown="onStagePointerDown"
          @pointermove="onStagePointerMove"
          @pointerup="onStagePointerUp"
          @pointercancel="onStagePointerCancel"
        >
          <video ref="videoEl" playsinline preload="auto" @click="onVideoClick" />

          <!-- 本机 0.4.107：自动续播提示（8 秒后消失，可点「从头播放」） -->
          <div v-if="resumeTipAt > 0" class="resume-tip" data-resume-tip>
            <span>已从上次看到 {{ formatClock(resumeTipAt) }} 继续播放</span>
            <button class="btn sm" data-resume-restart @click.stop="restartFromTop">从头播放</button>
          </div>

          <!-- 横滑/双击时的目标时间浮层 -->
          <div v-if="seekHint" class="seek-hint">
            <b>{{ seekHint.delta > 0 ? '+' : '−' }}{{ Math.abs(seekHint.delta) }}s</b>
            <span>{{ formatClock(seekHint.target) }} / {{ formatClock(duration) }}</span>
          </div>

          <!-- 字幕 -->
          <div v-if="hasSub && cueText" class="cc-line" :style="subStyle">{{ cueText }}</div>

          <!-- 起播被自动播放策略拦住：大按钮兜底（本机 0.4.63） -->
          <div v-if="showPlayMask && !playing" class="play-mask" @click.stop="startFromMask">
            <div class="pm-btn"><span class="pm-tri" />点一下开始播放</div>
            <div class="pm-tip">线路被自动播放策略拦住了，点一下就好</div>
          </div>

          <!-- 状态遮罩（缓冲/获取地址时） -->
          <div v-if="status && !playing" :class="['player-msg', { 'player-msg-soft': nativeActive }]">
            <span class="spinner" style="margin: 0 auto" />
            <div>{{ status }}</div>
            <div v-if="perfText" class="perf-line">{{ perfText }}</div>
          </div>
          <div v-else-if="perfText" class="perf-line perf-corner">{{ perfText }}</div>

          <!-- 小窗占位 -->
          <div v-if="miniHere" class="player-msg player-msg-col">
            <Icon name="pip" :size="28" />
            <div>视频正在小窗播放</div>
            <button class="btn sm" @click="fromMini">收回本页播放</button>
          </div>

          <!-- 控制条 -->
          <div :class="['stage-ui', { hide: !ctlVisible }]">
            <div class="player-ctl">
              <button class="btn ghost sm" :title="playing ? '暂停' : '播放'" @click="togglePlay">
                <Icon :name="playing ? 'pause' : 'play'" :size="16" />
              </button>
              <button
                class="btn ghost sm"
                title="上一个分P"
                :disabled="pageIndex <= 0"
                @click="selectPage(pageIndex - 1)"
              >
                <Icon name="prev" :size="15" />
              </button>
              <button
                class="btn ghost sm"
                title="下一个分P"
                :disabled="pageIndex + 1 >= pages.length"
                @click="selectPage(pageIndex + 1)"
              >
                <Icon name="next" :size="15" />
              </button>
              <span class="time">{{ formatClock(current) }} / {{ formatClock(duration) }}</span>

              <div class="progress" @pointerdown.prevent="onSeekPointerDown">
                <div class="track">
                  <div class="buf" :style="{ width: bufferedPct + '%' }" />
                  <i :style="{ width: playedPct + '%' }" />
                </div>
              </div>

              <!-- 倍速 -->
              <div class="ctl-menu-wrap">
                <button class="btn ghost sm" title="倍速" @click.stop="rateMenu = !rateMenu">
                  {{ rate }}x
                </button>
                <div v-if="rateMenu" class="ctl-menu">
                  <div
                    v-for="r in RATES"
                    :key="r"
                    :class="['mi', { on: r === rate }]"
                    @click="setRate(r)"
                  >
                    <span>{{ r === 1 ? '1.0x 正常' : r + 'x' }}</span>
                  </div>
                </div>
              </div>

              <!-- 字幕 -->
              <div class="ctl-menu-wrap">
                <button class="btn ghost sm" title="字幕" @click.stop="toggleSubMenu()">
                  <Icon name="cc" :size="15" />
                </button>
                <div v-if="subMenu" class="ctl-menu cc-menu">
                  <div :class="['mi', { on: !hasSub }]" @click="pickLan('')">关闭字幕</div>
                  <div class="mhead">在线字幕</div>
                  <div v-if="subLoading" class="mrow">字幕加载中…</div>
                  <template v-else-if="onlineSubs.length">
                    <div
                      v-for="s in onlineSubs"
                      :key="s.lan"
                      :class="['mi', { on: !subOff && !localSubKey && s.lan === subLan }]"
                      @click="pickLan(s.lan)"
                    >
                      <span>{{ s.lanDoc }}</span>
                      <span class="k">{{ s.items.length }} 句</span>
                    </div>
                  </template>
                  <div v-else class="mrow">这个视频没有可用字幕</div>

                  <div
                    :class="['mi', { on: settings.settings.subAuto }]"
                    @click="patchSettings({ subAuto: !settings.settings.subAuto })"
                  >
                    <span>自动开启在线字幕</span>
                    <span class="k">{{ settings.settings.subAuto ? '已开' : '关' }}</span>
                  </div>

                  <div class="mhead">本地字幕 · 也可以把文件拖进播放器</div>
                  <div
                    v-for="s in localSubs"
                    :key="s.key"
                    :class="['mi', { on: !subOff && s.key === localSubKey }]"
                  >
                    <span class="grow clamp-1" @click="pickLocal(s.key)">{{ s.name }}</span>
                    <span class="k">{{ s.count }} 句</span>
                    <button class="mi-x" title="删除这份字幕" @click.stop="removeSub(s)">✕</button>
                  </div>
                  <div v-if="!localSubs.length" class="mrow">这个分P还没加载本地字幕</div>

                  <div class="mi" @click="pickSubFiles()">
                    <span>选择字幕文件…</span>
                    <span class="k">srt / vtt / ass</span>
                  </div>

                  <div class="mhead">字幕显示</div>
                  <div class="mrow sub-row">
                    <span class="sublab">字号</span>
                    <span class="chip-group">
                      <button
                        v-for="f in FONT_SIZES"
                        :key="f.v"
                        :class="['chip plain', { on: Number(settings.settings.subFontSize) === f.v }]"
                        @click="patchSettings({ subFontSize: f.v })"
                      >
                        {{ f.label }}
                      </button>
                    </span>
                  </div>
                  <div class="mrow sub-row">
                    <span class="sublab">背景</span>
                    <span class="chip-group">
                      <button
                        :class="['chip plain', { on: settings.settings.subBg }]"
                        @click="patchSettings({ subBg: true })"
                      >
                        有
                      </button>
                      <button
                        :class="['chip plain', { on: !settings.settings.subBg }]"
                        @click="patchSettings({ subBg: false })"
                      >
                        无
                      </button>
                    </span>
                  </div>
                  <div class="mrow sub-row">
                    <span class="sublab">位置</span>
                    <span class="chip-group">
                      <button
                        v-for="p in SUB_BOTTOMS"
                        :key="p.v"
                        :class="['chip plain', { on: Number(settings.settings.subBottom) === p.v }]"
                        @click="patchSettings({ subBottom: p.v })"
                      >
                        {{ p.label }}
                      </button>
                    </span>
                  </div>
                </div>
              </div>

              <button class="btn ghost sm" title="静音" @click="toggleMute">
                <Icon :name="muted ? 'mute' : 'volume'" :size="15" />
              </button>
              <input
                v-model.number="volume"
                type="range"
                min="0"
                max="1"
                step="0.02"
                style="width: 74px"
                title="音量"
                @input="onVolumeInput"
              />
              <button class="btn ghost sm" title="全屏" @click="toggleFullscreen">
                <Icon name="expand" :size="15" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 播放出错 -->
      <div v-if="errorText" class="panel err-card" style="margin-top: 12px">
        <div class="err-head">
          <b>{{ errHuman.human }}</b>
          <span v-if="errHuman.why" class="err-why" :title="errorText">{{ errHuman.why }}</span>
        </div>
        <div v-if="diagLine" class="err-why" style="margin-top: 4px">{{ diagLine }}</div>
        <div class="row" style="margin-top: 8px">
          <button class="btn sm primary" @click="loadPlayurl">重新获取播放地址</button>
          <button
            v-if="Number(settings.settings.defaultQuality) > 64"
            class="btn sm ghost"
            @click="retryLowerQuality"
          >
            换 720P 试试
          </button>
          <button class="btn sm ghost" @click="openExternal">在浏览器打开</button>
          <button v-if="!auth.loggedIn" class="btn sm" @click="ui.loginOpen = true">扫码登录</button>
        </div>
        <div class="err-tip">
          先点「重新获取播放地址」：多数情况重试一次就会换到可用线路。连续失败就用「在浏览器打开」确认视频本身能不能播。
        </div>
      </div>

      <!-- 常驻媒体工具栏：清晰度 + 分P（播放时也一直可点） -->
      <!-- 常驻笔记条（本机 0.4.59：一行输入，点进去就能记） -->
      <div class="note-bar" @click="focusNoteInput">
        <div class="nb-row">
          <Icon name="edit" :size="14" style="color: var(--brand)" />
          <b style="font-size: 13px">笔记</b>
          <span class="muted" style="font-size: 12px">{{ notes.length }} 条</span>
          <textarea
            ref="noteInputEl"
            v-model="noteText"
            class="nb-field"
            rows="1"
            :placeholder="`记下这一刻（${formatClock(current)}）的想法，Enter 换行、Ctrl+Enter 保存`"
            @input="autoGrowNote"
            @keydown.ctrl.enter.prevent="saveNote"
            @keydown.meta.enter.prevent="saveNote"
            @keydown.esc.prevent="clearNoteInput"
          ></textarea>
          <button class="btn sm primary" :disabled="!noteText.trim()" @click.stop="saveNote">保存</button>
        </div>
        <div class="nb-sub" @click.stop="tab = 'notes'">{{ latestNoteText }}</div>
      </div>

      <div class="media-toolbar">
        <span class="mt-label">清晰度</span>
        <div class="row" style="flex-wrap: wrap; gap: 6px">
          <span
            v-for="q in qualityList"
            :key="q"
            :class="['chip', { on: q === currentQuality, cur: q === currentQuality, lock: isLocked(q) }]"
            :title="isLocked(q) ? '未登录时选不了这一档，点「扫码登录」解锁' : qualityName(q)"
            @click="selectQuality(q)"
          >
            {{ qualityName(q) }}
          </span>
          <span v-if="playurl && playurl.mode === 'durl'" class="muted" style="font-size: 11.5px">
            该视频只提供整段流，档位受限
          </span>
        </div>
        <span class="grow" />
        <span class="mt-label">分P</span>
        <div class="parts-select">
          <button class="parts-btn" :disabled="pages.length <= 1" @click="partsOpen = !partsOpen">
            共 {{ pages.length }}P · 当前 {{ partLabel || 'P1' }} <span class="par">▾</span>
          </button>
          <div v-if="partsOpen" class="parts-pop">
            <PartList :parts="pages" :index="pageIndex" @select="pickPart" />
          </div>
        </div>
      </div>

      <!-- 标题 + 操作（默认折叠一行，点开再点收起） -->
      <div v-if="headCollapsed" class="head-collapsed" @click="toggleHead">
        <span class="arw">▸</span>
        <span class="ttl">{{ video.title }}</span>
        <span class="more">展开 ⌄</span>
      </div>
      <div v-else class="head-open">
        <div class="ho-row">
          <h1 class="ho-title">{{ video.title }}</h1>
          <button class="btn sm ghost" @click="toggleHead">收起 ⌃</button>
        </div>
        <div v-if="partLabel" class="dim" style="font-size: 12.5px; margin-top: 6px">
          正在播放：{{ partLabel }}
        </div>
        <div class="row" style="flex-wrap: wrap; margin-top: 10px">
          <button class="btn sm" @click="collectOpen = true">
            <Icon :name="collectCount ? 'check' : 'star'" :size="14" />
            {{ collectCount ? `已收藏 ${collectCount > 1 ? collectCount + ' 处' : ''}` : '收藏' }}
          </button>
          <button
            v-if="upMid && !upFollowed"
            class="btn sm"
            title="加入 UP 管理名单，集中管理关注的 UP 主"
            @click="followUp"
          >
            <Icon name="users" :size="14" /> 关注
          </button>
          <button class="btn sm" @click="toggleShelf">
            <Icon :name="inShelf ? 'check' : 'plus'" :size="14" />
            {{ inShelf ? '已加入学习清单' : '加入学习清单' }}
          </button>
          <RouterLink to="/learn" class="btn sm ghost">
            <Icon name="book" :size="14" /> 学习面板
          </RouterLink>
          <button
            v-if="nativeAvailable"
            class="btn sm"
            title="用手机原生播放器全屏播放：起播快、跳转准、暂停不重载"
            @click="openNativePlayer"
          >
            <Icon name="play" :size="14" /> 原生播放
          </button>
          <button
            v-if="miniHere"
            class="btn sm primary mini-entry"
            title="正在小窗播放：点一下收回本页继续看"
            @click="fromMini"
          >
            <Icon name="pip" :size="16" />
          </button>
          <button
            v-else
            class="btn sm mini-entry"
            title="小窗播放：视频缩成右下角小窗，点它回到本页继续看"
            @click="toMini"
          >
            <Icon name="pip" :size="16" />
          </button>
        </div>
        <div class="row muted" style="flex-wrap: wrap; margin-top: 10px; font-size: 12.5px">
          <span class="chip link" @click="router.push({ name: 'up', params: { mid: String(upMid) } })">
            <Icon name="user" :size="13" /> {{ upName }}
          </span>
          <button
            v-if="bvid"
            class="chip link bv-chip mono"
            title="点击复制 BV 号"
            aria-label="复制 BV 号"
            @click="copyBvid"
          >
            <Icon name="copy" :size="12" /> {{ bvid }}
          </button>
          <span class="chip plain">{{ formatDateTime(video.pubdate || 0) }}</span>
        </div>
      </div>

      <!-- Tab -->
      <div class="tabs" style="margin-top: 18px">
        <div :class="['tab', { on: tab === 'intro' }]" @click="tab = 'intro'">简介</div>
        <div :class="['tab', { on: tab === 'notes' }]" @click="tab = 'notes'">
          笔记（{{ notes.length }}）
        </div>
        <div :class="['tab', { on: tab === 'related' }]" @click="tab = 'related'">相关推荐</div>
        <div :class="['tab', { on: tab === 'comments' }]" @click="openTab('comments')">
          评论<span v-if="commentCount" class="dim">（{{ formatCount(commentCount) }}）</span>
        </div>
      </div>

      <div
        v-if="tab === 'intro'"
        class="panel"
        style="white-space: pre-wrap; font-size: 13px; color: var(--t2)"
      >
        {{ video.desc || '这个视频没有填写简介。' }}
      </div>

      <div v-else-if="tab === 'notes'" class="panel">
        <div class="row" style="margin-bottom: 10px; align-items: flex-end">
          <textarea
            v-model="noteText"
            class="input note-input"
            rows="2"
            :placeholder="`记录当前分P（${formatClock(current)}）的想法；回车换行，Ctrl+Enter 或点「保存」存到本地`"
            @keydown.ctrl.enter.prevent="saveNote"
            @keydown.meta.enter.prevent="saveNote"
          ></textarea>
          <button class="btn primary" @click="saveNote">
            <Icon name="plus" :size="14" /> 保存
          </button>
        </div>
        <div v-if="!notes.length" class="muted" style="font-size: 12.5px">
          还没有笔记。笔记按分P独立保存：「回车」换行，点「保存」把「时间点 + 想法」存到本地。
        </div>
        <div v-for="n in notes" :key="n.id" class="field note-row">
          <label class="mono" style="width: 62px">{{ formatClock(n.sec) }}</label>
          <div class="ctrl" style="white-space: pre-wrap">{{ n.text }}</div>
          <button class="btn sm danger note-del" title="删除这条笔记" @click="removeNote(n.id)">
            <Icon name="trash" :size="13" />
          </button>
        </div>
      </div>

      <div v-else-if="tab === 'related'" style="display: flex; flex-direction: column; gap: 4px">
        <template v-if="related.length">
          <div
            v-for="r in related"
            :key="r.bvid"
            class="rowitem"
            @click="router.push({ name: 'video', params: { bvid: r.bvid } })"
          >
            <BiliImage :src="r.cover" :alt="r.title" />
            <div class="info">
              <div class="t clamp-2">{{ r.title }}</div>
              <div class="d">{{ r.upName }} · {{ formatCount(r.play) }} 播放</div>
            </div>
          </div>
        </template>
        <EmptyBlock v-else icon="film" title="暂无相关推荐" />
      </div>

      <div v-else-if="tab === 'comments'" class="panel">
        <div ref="commentBox" class="cmt-editor">
          <div v-if="replyTo" class="cmt-replyto">
            <span>回复 <b>@{{ replyTo.uname }}</b></span>
            <span class="cmt-replyto-cancel" @click="cancelReply">取消</span>
          </div>
          <textarea
            v-model="commentInput"
            class="input cmt-input"
            rows="2"
            maxlength="1000"
            :placeholder="auth.loggedIn ? '说点什么…（Ctrl+Enter 发表，最多 1000 字）' : '登录后才能发表评论（右上角「扫码登录」）'"
            @keydown.ctrl.enter.prevent="sendComment"
            @keydown.meta.enter.prevent="sendComment"
          ></textarea>
          <div class="cmt-editor-foot">
            <span class="dim">{{ commentInput.length }}/1000</span>
            <span class="grow" />
            <button
              class="btn sm primary"
              :disabled="commentSending || !commentInput.trim()"
              @click="sendComment"
            >
              {{ commentSending ? '发表中…' : replyTo ? '发表回复' : '发表' }}
            </button>
          </div>
        </div>

        <div class="row cmt-head">
          <b style="font-size: 13px">评论</b>
          <span class="dim">{{ formatCount(commentCount) }} 条</span>
          <span class="grow" />
          <button :class="['mini', 'cmt-sort-btn', { on: commentSort === 'hot' }]" @click="switchCommentSort('hot')">热门</button>
          <button :class="['mini', 'cmt-sort-btn', { on: commentSort === 'new' }]" @click="switchCommentSort('new')">最新</button>
        </div>

        <div
          v-if="commentLoading && !comments.length"
          class="row"
          style="gap: 10px; padding: 12px 0"
        >
          <span class="spinner" /><span class="dim">正在加载评论…</span>
        </div>
        <div v-else-if="commentError && !comments.length" class="cmt-empty">
          <span class="dim">评论加载失败：{{ commentError }}</span>
          <button class="btn sm ghost" @click="loadComments(true)">重试</button>
        </div>
        <div v-else-if="!comments.length" class="cmt-empty">
          <span class="dim">还没有评论，来抢第一条（暂时只能看）</span>
        </div>

        <template v-else>
          <div v-for="c in comments" :key="c.rpid" class="cmt">
            <div v-if="c.avatar" class="cmt-av">
              <img :src="c.avatar" :alt="c.uname" />
            </div>
            <div v-else class="cmt-av cmt-av-ph">{{ c.uname.slice(0, 1) }}</div>
            <div class="cmt-main">
              <div class="cmt-meta">
                <b>{{ c.uname }}</b>
                <i v-if="c.isUp" class="cmt-up">UP</i>
                <span class="dim">{{ timeAgo(c.ctime) }}</span>
                <span v-if="c.location" class="dim">· {{ c.location }}</span>
              </div>
              <div class="cmt-text">{{ c.message }}</div>
              <div class="cmt-actions">
                <span>♡ {{ formatCount(c.like) }}</span>
                <span
                  v-if="c.rcount"
                  class="cmt-reply-btn"
                  @click="expandReplies(c)"
                >
                  {{ c._loading ? '加载中…' : (c.replies.length ? '展开回复 ' : '查看 ' + c.rcount + ' 条回复') }}
                </span>
                <span class="cmt-reply-btn" @click="startReply(c)">回复</span>
              </div>

              <div v-if="c.replies.length" class="cmt-replies">
                <div v-for="r in c.replies" :key="r.rpid" class="cmt cmt-child">
                  <div class="cmt-main">
                    <div class="cmt-meta">
                      <b>{{ r.uname }}</b>
                      <i v-if="r.isUp" class="cmt-up">UP</i>
                      <span class="dim">{{ timeAgo(r.ctime) }}</span>
                    </div>
                    <div class="cmt-text">{{ r.message }}</div>
                    <div class="cmt-actions">
                      <span class="cmt-reply-btn" @click="startReply(c, r)">回复</span>
                    </div>
                  </div>
                </div>
                <button
                  v-if="!c._repliesDone && c.replies.length < (c.rcount || 0)"
                  class="btn sm ghost"
                  :disabled="c._loading"
                  @click="expandReplies(c)"
                >
                  加载更多回复
                </button>
              </div>
            </div>
          </div>

          <div class="cmt-foot">
            <button
              v-if="commentHasMore"
              class="btn sm"
              :disabled="commentLoading"
              @click="loadMoreComments"
            >
              {{ commentLoading ? '加载中…' : '加载更多评论' }}
            </button>
            <span v-else class="dim">没有更多评论了</span>
          </div>
        </template>
      </div>
    </div>



    <CollectModal :open="collectOpen" :video="collectVideo" @close="collectOpen = false" />
  </div>

  <!-- 打不开 -->
  <EmptyBlock v-else icon="film" title="无法打开这个视频" :desc="errorText">
    <button class="btn" @click="loadAll">重试</button>
    <RouterLink to="/learn" class="btn ghost">回学习</RouterLink>
  </EmptyBlock>
</template>

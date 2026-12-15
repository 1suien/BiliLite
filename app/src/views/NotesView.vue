<script setup lang="ts">
/**
 * 笔记页（本机构建 0.4.95 重写）
 *
 * 用户 2026-12-10 反馈「笔记无法使用」：0.4.94 包里 /notes 指向一份被误写成播放页副本的文件，
 * 打开后只有「正在加载视频…」。这里按原来的设计重写：
 *  - 独立笔记：db.noteDocs（文件夹 + 标题 + 正文），删除进废纸篓；
 *  - 视频笔记：db.notes（播放页记的带时间戳笔记），按视频分组，可跳回播放页对应时间。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import { db } from '@/db'
import type { NoteRecord } from '@/db'
import { useNotesStore } from '@/stores/notes'
import { useUiStore } from '@/stores/ui'
import { bili } from '@/bridge'
import { formatClock } from '@/utils/format'

const router = useRouter()
const notes = useNotesStore()
const ui = useUiStore()

type Mode = 'docs' | 'video'

const mode = ref<Mode>('docs')
/** 当前文件夹：null = 未分类；'all' = 全部笔记；'trash' = 废纸篓 */
const folder = ref<number | null | 'all' | 'trash'>('all')
const keyword = ref('')
const selectedId = ref<number | null>(null)
const draftTitle = ref('')
const draftBody = ref('')
const dirty = ref(false)
const saving = ref(false)
const folderDraft = ref('')
const folderBusy = ref(false)

const videoNotes = ref<NoteRecord[]>([])
const videoLoading = ref(false)

/**
 * 本机定制 0.4.101：视频笔记显示分P全称 + 按分P折叠
 *  - 分P全称来自播放页的 pages 接口（与分P列表里的名字一致），按 bvid 缓存到 localStorage；
 *  - 折叠状态记成「展开集合」，默认全部收起（只显示 P 号 + 分P名 + 条数）。
 */
type PartInfo = { page: number; cid: string; part: string }
const PARTS_KEY = 'study-bili-note-parts'
const EXPANDED_KEY = 'study-bili-note-expanded'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const v = JSON.parse(raw)
    return v == null ? fallback : (v as T)
  } catch {
    return fallback
  }
}

const partCache = ref<Record<string, PartInfo[]>>(readJson<Record<string, PartInfo[]>>(PARTS_KEY, {}))
const expandedKeys = ref<string[]>(readJson<string[]>(EXPANDED_KEY, []))
const expandedSet = computed(() => new Set(expandedKeys.value))

function partKey(bvid: string, page: number, cid: string): string {
  return `${bvid}|${cid || page}`
}
function saveExpanded(keys: string[]) {
  expandedKeys.value = keys
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify(keys))
  } catch {
    /* 忽略容量/隐私模式错误 */
  }
}
function isPartOpen(g: { bvid: string }, p: { page: number; cid: string }): boolean {
  return expandedSet.value.has(partKey(g.bvid, p.page, p.cid))
}
function togglePart(g: { bvid: string }, p: { page: number; cid: string }) {
  const k = partKey(g.bvid, p.page, p.cid)
  const set = new Set(expandedKeys.value)
  if (set.has(k)) set.delete(k)
  else set.add(k)
  saveExpanded([...set])
}
function allPartKeys(): string[] {
  const keys: string[] = []
  for (const g of videoGroups.value) for (const p of g.parts) keys.push(partKey(g.bvid, p.page, p.cid))
  return keys
}
const allExpanded = computed(() => {
  const keys = allPartKeys()
  return keys.length > 0 && keys.every((k) => expandedSet.value.has(k))
})
function expandAllParts() {
  saveExpanded(allPartKeys())
}
function collapseAllParts() {
  saveExpanded([])
}
function cleanPartTitle(title: string, page: number): string {
  const t = title.trim()
  if (!t || !page) return t
  return t.replace(new RegExp('^P' + page + '[\\s·.、_\\-]+', 'i'), '')
}
async function ensurePartTitles(bvids: string[]) {
  const missing = [...new Set(bvids)].filter((b) => b && !partCache.value[b])
  if (!missing.length) return
  const next = { ...partCache.value }
  let changed = false
  for (const bvid of missing) {
    try {
      const pages = await bili.video.pages(bvid)
      const list: PartInfo[] = (pages || []).map((x: any) => ({
        page: Number(x.page) || 0,
        cid: String(x.cid || ''),
        // 有的视频分P名本身就带「P36 」前缀，去掉避免显示成「P36 · P36 L010 单词」
        part: cleanPartTitle(String(x.part || x.title || ''), Number(x.page) || 0),
      }))
      if (list.length) {
        next[bvid] = list
        changed = true
      }
    } catch {
      /* 离线 / 接口失败：该视频的分P标题暂时用保存时记下的 part，没有就只显示 P 号 */
    }
  }
  if (changed) {
    partCache.value = next
    try {
      localStorage.setItem(PARTS_KEY, JSON.stringify(next))
    } catch {
      /* 忽略 */
    }
  }
}

const counts = computed(() => notes.counts)
const trashCount = computed(() => notes.trash.length)
const allCount = computed(() => notes.live.length)

/** 当前视图下的独立笔记列表（已按搜索词过滤，按更新时间倒序） */
const docList = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  let rows = notes.docs
  if (folder.value === 'trash') rows = rows.filter((d) => !!d.deletedAt)
  else {
    rows = rows.filter((d) => !d.deletedAt)
    if (folder.value !== 'all') rows = rows.filter((d) => (d.folderId ?? null) === folder.value)
  }
  if (kw) {
    rows = rows.filter(
      (d) =>
        String(d.title || '').toLowerCase().includes(kw) ||
        String(d.content || '').toLowerCase().includes(kw),
    )
  }
  return [...rows].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
})

const selected = computed(() => notes.docs.find((d) => d.id === selectedId.value) || null)
const isTrashView = computed(() => folder.value === 'trash')

/** 视频笔记：视频 → 分P → 笔记（单P视频不显示分P标签） */
type VideoPart = { page: number; cid: string; title: string; rows: NoteRecord[] }
type VideoGroup = { bvid: string; title: string; parts: VideoPart[]; rows: NoteRecord[] }
const videoGroups = computed<VideoGroup[]>(() => {
  const map = new Map<string, VideoGroup>()
  for (const n of videoNotes.value) {
    const key = String(n.bvid || '')
    if (!key) continue
    let g = map.get(key)
    if (!g) {
      g = { bvid: key, title: String(n.title || ''), parts: [], rows: [] }
      map.set(key, g)
    }
    g.rows.push(n)
    if (n.title) g.title = String(n.title)
    const page = Number(n.page) || 0
    const cid = String(n.cid || '')
    let part = g.parts.find((p) => p.page === page && p.cid === cid)
    if (!part) {
      const info =
        (partCache.value[g.bvid] || []).find((x) => x.cid === cid) ||
        (partCache.value[g.bvid] || []).find((x) => x.page === page)
      part = { page, cid, title: info?.part || String(n.part || ''), rows: [] }
      g.parts.push(part)
    }
    part.rows.push(n)
  }
  const list = [...map.values()]
  for (const g of list) {
    g.rows.sort((a, b) => (a.sec || 0) - (b.sec || 0))
    for (const p of g.parts) p.rows.sort((a, b) => (a.sec || 0) - (b.sec || 0))
    g.parts.sort((a, b) => a.page - b.page)
  }
  return list.sort((a, b) => {
    const at = Math.max(...a.rows.map((r) => Number(r.at) || 0))
    const bt = Math.max(...b.rows.map((r) => Number(r.at) || 0))
    return bt - at
  })
})

function snippet(text: string): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > 46 ? s.slice(0, 46) + '…' : s || '（空白笔记）'
}

function timeText(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (sameDay) return `今天 ${hh}:${mm}`
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`
}

function openDoc(id: number | undefined | null) {
  if (id == null) return
  if (dirty.value) void saveDoc(true)
  selectedId.value = id
  const doc = notes.docs.find((d) => d.id === id)
  draftTitle.value = doc ? String(doc.title || '') : ''
  draftBody.value = doc ? String(doc.content || '') : ''
  dirty.value = false
}

async function newDoc() {
  const fid = folder.value === 'all' || folder.value === 'trash' ? null : folder.value
  const id = await notes.createDoc(fid)
  if (id != null) {
    await nextTick()
    openDoc(id)
    await nextTick()
    const el = document.querySelector<HTMLInputElement>('[data-note-title]')
    el?.focus()
  }
}

async function saveDoc(silent = false) {
  if (selectedId.value == null || saving.value) return
  saving.value = true
  try {
    await notes.saveDoc(selectedId.value, {
      title: draftTitle.value.trim().slice(0, 60),
      content: draftBody.value,
    })
    dirty.value = false
    if (!silent) ui.ok('笔记已保存')
  } finally {
    saving.value = false
  }
}

async function trashDoc() {
  if (selectedId.value == null) return
  const ok = await ui.confirm('删除这篇笔记？', '会先放进废纸篓，还能恢复。', '删除')
  if (!ok) return
  await notes.trashDoc(selectedId.value)
  selectedId.value = null
  draftTitle.value = ''
  draftBody.value = ''
  dirty.value = false
  ui.ok('已放进废纸篓')
}

async function restoreDoc(id: number) {
  await notes.restoreDoc(id)
  ui.ok('已恢复')
}

async function purgeDoc(id: number) {
  const ok = await ui.confirm('彻底删除？', '删除后无法恢复。', '彻底删除')
  if (!ok) return
  await notes.purgeDoc(id)
  if (selectedId.value === id) {
    selectedId.value = null
    draftTitle.value = ''
    draftBody.value = ''
  }
  ui.ok('已彻底删除')
}

async function emptyTrash() {
  if (!notes.trash.length) return
  const ok = await ui.confirm(`清空废纸篓（${notes.trash.length} 篇）？`, '删除后无法恢复。', '清空')
  if (!ok) return
  await notes.emptyTrash()
  selectedId.value = null
  ui.ok('废纸篓已清空')
}

async function moveDoc(folderId: number | null) {
  if (selectedId.value == null) return
  await notes.moveToFolder(selectedId.value, folderId)
  ui.ok(folderId == null ? '已移到未分类' : '已移动')
}

async function createFolder() {
  const name = folderDraft.value.trim()
  if (!name || folderBusy.value) return
  folderBusy.value = true
  try {
    const id = await notes.createFolder(name)
    if (id != null) {
      folderDraft.value = ''
      folder.value = id
      ui.ok(`已新建文件夹「${name}」`)
    }
  } finally {
    folderBusy.value = false
  }
}

async function renameFolder(id: number, cur: string) {
  const name = window.prompt('重命名文件夹', cur)
  if (name == null) return
  const clean = name.trim()
  if (!clean || clean === cur) return
  await notes.renameFolder(id, clean)
}

async function removeFolder(id: number, name: string) {
  const ok = await ui.confirm(`删除文件夹「${name}」？`, '里面的笔记会移到「未分类」，不会删除。', '删除')
  if (!ok) return
  await notes.removeFolder(id)
  if (folder.value === id) folder.value = 'all'
  ui.ok('文件夹已删除')
}

function pickFolder(value: number | null | 'all' | 'trash') {
  if (dirty.value) void saveDoc(true)
  mode.value = 'docs'
  folder.value = value
  selectedId.value = null
  draftTitle.value = ''
  draftBody.value = ''
  dirty.value = false
}

async function loadVideoNotes() {
  videoLoading.value = true
  try {
    videoNotes.value = await db.notes.toArray()
    void ensurePartTitles(videoNotes.value.map((n) => String(n.bvid || '')))
  } finally {
    videoLoading.value = false
  }
}

function switchMode(m: Mode) {
  if (m === mode.value) return
  if (dirty.value) void saveDoc(true)
  mode.value = m
  if (m === 'video') void loadVideoNotes()
}

function jumpToVideo(n: NoteRecord) {
  const query: Record<string, string> = { t: String(Math.max(0, Math.round(Number(n.sec) || 0))) }
  if (n.page) query.p = String(n.page)
  router.push({ name: 'video', params: { bvid: String(n.bvid) }, query })
}

async function removeVideoNote(n: NoteRecord) {
  if (n.id == null) return
  const ok = await ui.confirm('删除这条视频笔记？', '删除后无法恢复。', '删除')
  if (!ok) return
  await db.notes.delete(n.id)
  await loadVideoNotes()
  ui.ok('已删除视频笔记')
}

function onKeydown(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault()
    void saveDoc()
    return
  }
  if (mod && e.key.toLowerCase() === 'n' && mode.value === 'docs') {
    e.preventDefault()
    void newDoc()
  }
}

onMounted(async () => {
  await notes.init()
  window.addEventListener('keydown', onKeydown)
  if (docList.value.length) openDoc(docList.value[0].id)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (dirty.value) void saveDoc(true)
})
</script>

<template>
  <div class="notes-page">
    <div class="page-head">
      <div class="grow">
        <h1>笔记</h1>
        <p class="muted" style="margin: 4px 0 0">
          独立笔记存在本机（文件夹 + 标题 + 正文），播放页记的带时间戳笔记在「视频笔记」里；全部数据只在这个 App 里，不会上传。
        </p>
      </div>
      <div class="row" style="flex: none; gap: 8px">
        <button class="btn sm" :class="{ primary: mode === 'docs' }" data-note-tab-docs @click="switchMode('docs')">
          <Icon name="note" :size="14" /> 全部笔记
        </button>
        <button class="btn sm" :class="{ primary: mode === 'video' }" data-note-tab-video @click="switchMode('video')">
          <Icon name="film" :size="14" /> 视频笔记
        </button>
      </div>
    </div>

    <!-- 独立笔记：文件夹 / 列表 / 编辑器 -->
    <div v-if="mode === 'docs'" class="nt-wrap" data-note-docs>
      <aside class="nt-side">
        <div class="nt-side-head">文件夹</div>
        <button type="button" :class="['nt-folder', { on: folder === 'all' }]" data-note-view-all @click="pickFolder('all')">
          <span class="nt-folder-name">全部笔记</span>
          <span class="nt-folder-n">{{ allCount }}</span>
        </button>
        <div class="nt-folders">
          <div v-for="f in notes.folders" :key="f.id" class="nt-folder-row">
            <button type="button" :class="['nt-folder', { on: folder === f.id }]" @click="pickFolder(f.id as number)">
              <Icon name="folder" :size="13" />
              <span class="nt-folder-name">{{ f.name }}</span>
              <span class="nt-folder-n">{{ counts[String(f.id)] || 0 }}</span>
            </button>
            <span class="nt-folder-ops">
              <button type="button" title="重命名文件夹" @click.stop="renameFolder(f.id as number, f.name)">
                <Icon name="copy" :size="12" />
              </button>
              <button type="button" title="删除文件夹" @click.stop="removeFolder(f.id as number, f.name)">
                <Icon name="trash" :size="12" />
              </button>
            </span>
          </div>
          <button type="button" :class="['nt-folder', { on: folder === null }]" data-note-view-uncat @click="pickFolder(null)">
            <span class="nt-folder-name">未分类</span>
            <span class="nt-folder-n">{{ counts.null || 0 }}</span>
          </button>
        </div>
        <form class="nt-newfold" @submit.prevent="createFolder">
          <input v-model="folderDraft" class="input" placeholder="新建文件夹" maxlength="20" data-note-folder-input />
          <button class="btn sm" type="submit" :disabled="!folderDraft.trim() || folderBusy" data-note-folder-add>+</button>
        </form>
        <div class="nt-side-foot">
          <button type="button" :class="['nt-folder', { on: folder === 'trash' }]" data-note-view-trash @click="pickFolder('trash')">
            <Icon name="trash" :size="13" />
            <span class="nt-folder-name">废纸篓</span>
            <span class="nt-folder-n">{{ trashCount }}</span>
          </button>
          <button class="btn sm primary nt-new" data-note-new @click="newDoc">
            <Icon name="plus" :size="14" /> 新建笔记
          </button>
        </div>
      </aside>

      <section class="nt-list">
        <div class="nt-list-head">
          <input v-model="keyword" class="input" :placeholder="folder === 'trash' ? '搜索废纸篓…' : '搜索标题、正文…'" data-note-search />
        </div>
        <div class="nt-list-body">
          <button
            v-for="d in docList"
            :key="d.id"
            type="button"
            :class="['nt-item', { on: d.id === selectedId }]"
            :data-note-id="d.id"
            @click="openDoc(d.id)"
          >
            <div class="nt-item-title">{{ d.title || '无标题笔记' }}</div>
            <div class="nt-item-sub">{{ snippet(d.content) }}</div>
            <div class="nt-item-time">{{ timeText(d.updatedAt) }}</div>
          </button>
          <div v-if="!docList.length" class="nt-empty">
            <Icon name="note" :size="26" />
            <p v-if="keyword.trim()">没有匹配「{{ keyword.trim() }}」的笔记</p>
            <p v-else-if="folder === 'trash'">废纸篓是空的</p>
            <p v-else>这里还没有笔记，点左下角「新建笔记」写一篇。</p>
          </div>
        </div>
      </section>

      <section class="nt-edit">
        <template v-if="selected">
          <input v-model="draftTitle" class="input nt-title" placeholder="标题（可留空）" maxlength="60" data-note-title @input="dirty = true" />
          <textarea v-model="draftBody" class="input nt-body" placeholder="正文…（Ctrl/⌘+S 保存）" data-note-body @input="dirty = true" />
          <div class="nt-meta">
            <span>{{ timeText(selected.updatedAt) }} · {{ (selected.content || '').length }} 字</span>
            <span class="nt-meta-actions">
              <template v-if="isTrashView">
                <button class="btn sm" data-note-restore @click="restoreDoc(selected.id as number)">
                  <Icon name="refresh" :size="13" /> 恢复
                </button>
                <button class="btn sm danger" data-note-purge @click="purgeDoc(selected.id as number)">
                  <Icon name="trash" :size="13" /> 彻底删除
                </button>
              </template>
              <template v-else>
                <select
                  class="input nt-move"
                  :value="selected.folderId == null ? '' : String(selected.folderId)"
                  data-note-move
                  @change="moveDoc(($event.target as HTMLSelectElement).value === '' ? null : Number(($event.target as HTMLSelectElement).value))"
                >
                  <option value="">未分类</option>
                  <option v-for="f in notes.folders" :key="f.id" :value="String(f.id)">{{ f.name }}</option>
                </select>
                <button class="btn sm danger" data-note-trash @click="trashDoc">
                  <Icon name="trash" :size="13" /> 删除
                </button>
                <button class="btn sm primary" :disabled="saving" data-note-save @click="saveDoc()">
                  {{ dirty ? '保存' : '已保存' }}
                </button>
              </template>
            </span>
          </div>
        </template>
        <div v-else-if="isTrashView" class="nt-empty nt-empty-edit">
          <Icon name="trash" :size="26" />
          <p>从左边选一篇删掉的笔记，可以恢复或彻底删除。</p>
          <button v-if="trashCount" class="btn sm danger" data-note-empty-trash @click="emptyTrash">清空废纸篓（{{ trashCount }}）</button>
        </div>
        <div v-else class="nt-empty nt-empty-edit">
          <Icon name="note" :size="26" />
          <p>从左边选一篇笔记，或者新建一篇。</p>
          <button class="btn sm primary" @click="newDoc"><Icon name="plus" :size="14" /> 新建笔记</button>
        </div>
      </section>
    </div>

    <!-- 视频笔记：按视频分组 -->
    <div v-else class="nt-video" data-note-video>
      <div v-if="videoLoading" class="nt-empty"><p>正在读取视频笔记…</p></div>
      <template v-else-if="videoGroups.length">
        <div class="nt-vtools">
          <span class="nt-vtools-hint">按分P折叠：点分P标题展开/收起它的笔记</span>
          <div class="row" style="flex: none; gap: 6px">
            <button class="btn sm" :disabled="allExpanded" data-note-expand-all @click="expandAllParts">全部展开</button>
            <button class="btn sm" :disabled="!expandedKeys.length" data-note-collapse-all @click="collapseAllParts">全部收起</button>
          </div>
        </div>
        <div v-for="g in videoGroups" :key="g.bvid" class="nt-vgroup">
          <div class="nt-vgroup-head">
            <button class="nt-vgroup-title" @click="router.push({ name: 'video', params: { bvid: g.bvid } })">
              {{ g.title || g.bvid }}
            </button>
            <span class="nt-vgroup-bv mono">{{ g.bvid }}</span>
            <span class="nt-vgroup-n">{{ g.rows.length }} 条 · {{ g.parts.length }} 个分P</span>
          </div>
          <div v-for="p in g.parts" :key="p.page + ':' + p.cid" class="nt-vpart">
            <button
              type="button"
              class="nt-vpart-head"
              :aria-expanded="isPartOpen(g, p)"
              :data-note-part="g.bvid + '|' + p.page"
              @click="togglePart(g, p)"
            >
              <Icon :name="isPartOpen(g, p) ? 'down' : 'right'" :size="12" />
              <span class="nt-vpart-name">P{{ p.page }}<template v-if="p.title"> · {{ p.title }}</template></span>
              <span class="nt-vpart-n">{{ p.rows.length }} 条</span>
            </button>
            <template v-if="isPartOpen(g, p)">
              <div v-for="n in p.rows" :key="n.id" class="nt-vrow">
                <button class="mono nt-vtime" :title="'跳到 ' + formatClock(n.sec)" @click="jumpToVideo(n)">
                  <Icon name="play" :size="11" /> {{ formatClock(n.sec) }}
                </button>
                <div class="nt-vtext">{{ n.text }}</div>
                <div class="nt-vmeta">
                  <span>{{ timeText(Number(n.at)) }}</span>
                  <button class="btn sm danger" title="删除这条视频笔记" @click="removeVideoNote(n)">
                    <Icon name="trash" :size="13" />
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </template>
      <div v-else class="nt-empty">
        <Icon name="film" :size="26" />
        <p>还没有视频笔记：在播放页的「笔记」里记一条，就会出现在这里。</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notes-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.nt-wrap {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 208px 300px minmax(0, 1fr);
  gap: 12px;
}
.nt-side,
.nt-list,
.nt-edit {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.nt-side {
  padding: 10px;
  gap: 4px;
}
.nt-side-head {
  font-size: 11px;
  color: var(--t3);
  letter-spacing: 0.08em;
  padding: 2px 6px 6px;
}
.nt-folder {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--t2);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.nt-folder:hover {
  background: var(--card-hover);
  color: var(--t1);
}
.nt-folder.on {
  background: var(--brand-soft);
  color: var(--t1);
}
.nt-folder-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-folder-n {
  font-size: 11px;
  color: var(--t3);
  font-variant-numeric: tabular-nums;
}
.nt-folders {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 38vh;
  overflow: auto;
}
.nt-folder-row {
  display: flex;
  align-items: center;
  gap: 2px;
}
.nt-folder-row .nt-folder {
  flex: 1;
  min-width: 0;
}
.nt-folder-ops {
  display: none;
  gap: 2px;
}
.nt-folder-row:hover .nt-folder-ops {
  display: inline-flex;
}
.nt-folder-ops button {
  border: 0;
  background: transparent;
  color: var(--t3);
  padding: 3px;
  cursor: pointer;
  border-radius: 6px;
}
.nt-folder-ops button:hover {
  color: var(--t1);
  background: var(--card-hover);
}
.nt-newfold {
  display: flex;
  gap: 6px;
  padding: 8px 2px 2px;
}
.nt-newfold .input {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  padding: 6px 8px;
}
.nt-side-foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.nt-new {
  justify-content: center;
}
.nt-list-head {
  padding: 10px;
  border-bottom: 1px solid var(--line);
}
.nt-list-head .input {
  width: 100%;
  font-size: 12.5px;
  padding: 7px 9px;
}
.nt-list-body {
  flex: 1;
  overflow: auto;
  padding: 6px;
}
.nt-item {
  width: 100%;
  text-align: left;
  border: 0;
  border-radius: 9px;
  background: transparent;
  padding: 9px 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.nt-item:hover {
  background: var(--card-hover);
}
.nt-item.on {
  background: var(--brand-soft);
}
.nt-item-title {
  font-size: 13.5px;
  color: var(--t1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-item-sub {
  font-size: 12px;
  color: var(--t2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-item-time {
  font-size: 11px;
  color: var(--t3);
}
.nt-edit {
  padding: 12px;
  gap: 10px;
}
.nt-title {
  font-size: 16px;
  font-weight: 600;
  border: 0;
  background: transparent;
  padding: 4px 2px;
}
.nt-body {
  flex: 1;
  min-height: 220px;
  resize: none;
  line-height: 1.65;
  font-size: 13.5px;
  border: 0;
  background: transparent;
  padding: 4px 2px;
}
.nt-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--t3);
  border-top: 1px solid var(--line);
  padding-top: 9px;
}
.nt-meta-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.nt-move {
  width: 118px;
  font-size: 12px;
  padding: 5px 7px;
}
.nt-empty {
  margin: auto;
  padding: 26px 18px;
  text-align: center;
  color: var(--t3);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}
.nt-empty p {
  margin: 0;
  line-height: 1.6;
}
.nt-empty-edit {
  height: 100%;
  justify-content: center;
}
.nt-video {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.nt-vgroup {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
}
.nt-vgroup-head {
  display: flex;
  align-items: baseline;
  gap: 9px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}
.nt-vgroup-title {
  border: 0;
  background: transparent;
  color: var(--t1);
  font-size: 14px;
  font-weight: 600;
  padding: 0;
  cursor: pointer;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-vgroup-title:hover {
  color: var(--brand);
}
.nt-vgroup-bv {
  font-size: 11px;
  color: var(--t3);
}
.nt-vgroup-n {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--t3);
}
.nt-vtools {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 2px 8px;
}
.nt-vtools-hint {
  font-size: 11.5px;
  color: var(--t3);
}
.nt-vpart-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin: 6px 0 0;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--t2);
  font-size: 12.5px;
  cursor: pointer;
  text-align: left;
}
.nt-vpart-head:hover {
  background: var(--card-hover);
}
.nt-vpart-name {
  font-weight: 600;
  color: var(--t1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-vpart-n {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--t3);
  flex: none;
}
.nt-vrow {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr) auto;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px dashed var(--line);
  align-items: start;
}
.nt-vrow:last-child {
  border-bottom: 0;
}
.nt-vtime {
  border: 1px solid var(--line);
  background: var(--card-hover);
  color: var(--t2);
  border-radius: 999px;
  font-size: 11px;
  padding: 3px 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  justify-content: center;
}
.nt-vtime:hover {
  color: var(--brand);
  border-color: var(--brand-line);
}
.nt-vtext {
  font-size: 13px;
  color: var(--t1);
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
}
.nt-vmeta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--t3);
  white-space: nowrap;
}
@media (max-width: 980px) {
  .nt-wrap {
    grid-template-columns: 180px 240px minmax(0, 1fr);
  }
}
</style>

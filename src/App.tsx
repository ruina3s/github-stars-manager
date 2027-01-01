import { useEffect, useMemo, useRef, useState } from 'react'
import type { Repo } from './types'
import { useStore } from './store'
import { catOf, displayDesc, fmtDate } from './utils'
import { RepoCard } from './components/RepoCard'
import { TableView } from './components/TableView'
import { QuickClassify } from './components/QuickClassify'
import { RepoDrawer } from './components/RepoDrawer'
import { CategoryManager } from './components/CategoryManager'
import {
  IconArchive, IconGithub, IconGrid, IconInbox, IconList, IconMenu, IconMoon, IconRefresh,
  IconSearch, IconSettings, IconSun, IconTag, IconTree, IconType, IconX,
} from './icons'

type Mode = 'grid' | 'table'

export default function App() {
  const { repos, categories, loading, readonly, error, clearError, lastSync, mutate, saveCategories, reload } = useStore()
  const [view, setView] = useState('inbox')
  const [mode, setMode] = useState<Mode>('grid')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [quickItems, setQuickItems] = useState<Repo[] | null>(null)
  const [drawerId, setDrawerId] = useState<number | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [batchCat, setBatchCat] = useState('')
  const [batchSub, setBatchSub] = useState('')
  const [batchTag, setBatchTag] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')
  const lastIndex = useRef<number | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const [backupInfo, setBackupInfo] = useState<{
    enabled: boolean; repo: string; backed_up_at: string | null; repo_count: number; machine: string
  } | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)

  const loadBackup = async () => {
    try {
      const r = await fetch('/api/backup')
      if (r.ok) setBackupInfo(await r.json())
    } catch { /* 静态 Pages 模式没有本地服务 */ }
  }

  useEffect(() => { if (view === 'settings' && !readonly) void loadBackup() }, [view, readonly])

  const backupAction = async (action: 'push' | 'pull') => {
    setBackupBusy(true)
    try {
      const r = await fetch('/api/backup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const out = await r.json()
      if (!r.ok) throw new Error(out.error || '备份失败')
      await loadBackup()
      if (action === 'pull') {
        await reload(true)
        notify('已从私有备份恢复，数据已刷新')
      } else {
        notify(out.queued ? '备份任务已在队列中' : '已备份到私有仓库')
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : '备份失败')
    } finally { setBackupBusy(false) }
  }

  const importBackup = async (f: File) => {
    try {
      const text = await f.text()
      const r = await fetch('/api/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text,
      })
      const out = await r.json()
      if (!r.ok) throw new Error(out.error || '导入失败')
      localStorage.removeItem('gsm-cache-v1')
      notify(`已导入 ${out.count} 条，正在刷新…`)
      window.setTimeout(() => location.reload(), 600)
    } catch (e) {
      notify(e instanceof Error ? e.message : '导入失败')
    }
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', next)
    localStorage.setItem('gsm-theme', next)
    const u = new URL(location.href)
    if (u.searchParams.has('theme')) { u.searchParams.delete('theme'); history.replaceState(null, '', u) }
    setTheme(next)
  }

  const notify = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 3500)
  }

  useEffect(() => {
    if (!error) return
    notify(error)
    clearError()
  }, [error, clearError])

  const inbox = useMemo(() => repos.filter((r) => r.status === 'inbox'), [repos])

  const filtered = useMemo(() => {
    let list = repos
    if (view === 'inbox') list = list.filter((r) => r.status === 'inbox')
    else if (view === 'all') list = list.filter((r) => r.status !== 'archived')
    else if (view === 'archived') list = list.filter((r) => r.status === 'archived')
    else if (view.startsWith('cat:')) {
      const id = view.slice(4)
      list = list.filter((r) => r.category_id === id && r.status !== 'archived')
    } else if (view.startsWith('sub:')) {
      const [cid, sid] = view.slice(4).split(':')
      list = list.filter((r) => r.category_id === cid && r.subcategory_id === sid && r.status !== 'archived')
    }
    const q = search.trim().toLowerCase()
    if (q) list = list.filter((r) => (r.full_name + ' ' + displayDesc(r) + ' ' + (r.language || '') + ' ' + r.topics.join(' ')).toLowerCase().includes(q))
    return [...list].sort((a, b) => (b.starred_at || '').localeCompare(a.starred_at || ''))
  }, [repos, view, search])

  const title = useMemo(() => {
    if (view === 'inbox') return '待分类'
    if (view === 'all') return '全部项目'
    if (view === 'archived') return '已归档'
    if (view === 'categories') return '分类管理'
    if (view === 'settings') return '设置'
    if (view.startsWith('cat:')) return catOf(categories, view.slice(4))?.name || '大类'
    if (view.startsWith('sub:')) {
      const [cid, sid] = view.slice(4).split(':')
      return catOf(categories, cid)?.subs.find((s) => s.id === sid)?.name || '小类'
    }
    return ''
  }, [view, categories])

  const go = (v: string) => { setView(v); setSelected(new Set()); setSidebarOpen(false) }

  const toggle = (id: number, shift = false) => {
    setSelected((prev) => {
      const next = new Set(prev)
      const idx = filtered.findIndex((r) => r.id === id)
      if (shift && lastIndex.current !== null && idx >= 0) {
        const [a, b] = [lastIndex.current, idx].sort((x, y) => x - y)
        for (let i = a; i <= b; i++) next.add(filtered[i].id)
      } else if (next.has(id)) next.delete(id)
      else next.add(id)
      lastIndex.current = idx
      return next
    })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelected(new Set(filtered.map((r) => r.id)))
      }
      if (e.key === 'Escape') { setDrawerId(null); setQuickItems(null); setSelected(new Set()) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered])

  const update = async (fn: (rs: Repo[]) => Repo[], ok = '已保存') => {
    try { await mutate(fn); notify(ok) } catch (e) { notify(e instanceof Error ? e.message : String(e)) }
  }

  const setCategory = (ids: number[], catId: string, subId: string | null) => {
    void update((rs) => rs.map((r) => ids.includes(r.id) ? {
      ...r,
      category_id: catId || null,
      subcategory_id: catId ? subId : null,
      status: catId ? 'classified' : r.status === 'archived' ? 'archived' : 'inbox',
      classified_at: catId ? new Date().toISOString() : r.classified_at,
    } : r), catId ? '分类已更新' : '已移回待分类')
  }

  const syncNow = async () => {
    setBusy(true)
    try {
      const r = await fetch('/api/sync', { method: 'POST' })
      const out = await r.json()
      if (!r.ok) throw new Error(out.error || '同步失败')
      await reload()
      notify(`同步完成：${out.output?.split('\n').filter(Boolean).slice(-3).join(' / ') || ''}`)
    } catch (e) {
      notify(e instanceof Error ? e.message : '同步失败，请在终端运行 npm run sync')
    } finally { setBusy(false) }
  }

  const aiFor = async (repo: Repo) => {
    const r = await fetch('/api/ai-describe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: repo.full_name,
        description_github: repo.description_github,
        language: repo.language,
        topics: repo.topics,
      }),
    })
    const out = await r.json()
    if (!r.ok) throw new Error(out.error || '生成失败')
    return out.text as string
  }

  const aiBatch = async () => {
    setBusy(true)
    let done = 0
    for (const id of [...selected]) {
      const repo = repos.find((r) => r.id === id)
      if (!repo) continue
      try {
        const text = await aiFor(repo)
        await mutate((rs) => rs.map((r) => r.id === id ? { ...r, description_ai: text } : r))
        done += 1
      } catch (e) {
        notify(e instanceof Error ? e.message : 'AI 描述失败')
        break
      }
    }
    setBusy(false)
    notify(`已生成 ${done} 条 AI 描述`)
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ version: 1, meta: { last_sync: lastSync }, repos }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'repos-export.json'
    a.click()
    URL.revokeObjectURL(a.href)
    notify('已导出 JSON')
  }

  const drawerRepo = repos.find((r) => r.id === drawerId) || null
  const batchCats = categories.find((c) => c.id === batchCat)

  const sidebar = (
    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="sidebar-section">
        <div className="sidebar-label">收件箱</div>
        <button className={`nav-item warn ${view === 'inbox' ? 'active' : ''}`} onClick={() => go('inbox')}>
          <IconInbox size={16} /> 待分类
          <span className="nav-count">{inbox.length}</span>
        </button>
        <button className={`nav-item ${view === 'all' ? 'active' : ''}`} onClick={() => go('all')}>
          全部 <span className="nav-count">{repos.filter((r) => r.status !== 'archived').length}</span>
        </button>
        <button className={`nav-item ${view === 'archived' ? 'active' : ''}`} onClick={() => go('archived')}>
          已归档 <span className="nav-count">{repos.filter((r) => r.status === 'archived').length}</span>
        </button>
      </div>
      <div className="sidebar-section">
        <div className="sidebar-label">分类</div>
        {categories.map((c) => (
          <div key={c.id}>
            <button className={`nav-item ${view === `cat:${c.id}` ? 'active' : ''}`} onClick={() => go(`cat:${c.id}`)}>
              <span className="nav-dot" style={{ background: c.color }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
              <span className="nav-count">{repos.filter((r) => r.category_id === c.id && r.status !== 'archived').length}</span>
            </button>
            {c.subs.length > 0 && (
              <div className="sub-list">
                {c.subs.map((s) => (
                  <button key={s.id} className={`sub-item ${view === `sub:${c.id}:${s.id}` ? 'active' : ''}`} onClick={() => go(`sub:${c.id}:${s.id}`)}>
                    {s.name}
                    <span className="nav-count">{repos.filter((r) => r.subcategory_id === s.id && r.status !== 'archived').length}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  )

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button className="icon-btn sidebar-toggle" onClick={() => setSidebarOpen((v) => !v)}><IconMenu size={16} /></button>
          <div className="brand"><IconGithub size={20} /> GitHub 收藏分类<span className="brand-sub">stars manager</span></div>
          <div className="topbar-actions">
            <div className="search-box">
              <IconSearch size={15} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索项目 / 描述 / 标签" />
              {search && <button className="btn btn-ghost" style={{ padding: 0 }} onClick={() => setSearch('')}><IconX size={13} /></button>}
            </div>
            <div className="view-toggle">
              <button className={mode === 'grid' ? 'active' : ''} onClick={() => setMode('grid')} title="卡片视图"><IconGrid size={15} /></button>
              <button className={mode === 'table' ? 'active' : ''} onClick={() => setMode('table')} title="表格视图"><IconList size={15} /></button>
            </div>
            <button className="icon-btn" onClick={syncNow} disabled={busy} title="重新同步 GitHub 星标"><IconRefresh size={15} /> 同步</button>
            <button className={`icon-btn ${view === 'categories' ? 'primary' : ''}`} onClick={() => go('categories')} title="分类管理"><IconTree size={15} /></button>
            <button className={`icon-btn ${view === 'settings' ? 'primary' : ''}`} onClick={() => go('settings')} title="设置"><IconSettings size={15} /></button>
            <button className="icon-btn" onClick={toggleTheme} title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'} aria-label="切换深浅色模式">
              {theme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
          </div>
        </div>
      </header>

      <div className="layout">
        {sidebar}

        <main className="main">
          {inbox.length > 0 && view !== 'categories' && view !== 'settings' && (
            <div className="inbox-banner">
              <IconInbox size={17} />
              <span>有 <b>{inbox.length}</b> 个新收藏待分类</span>
              <span className="spacer" />
              <button className="btn btn-primary" onClick={() => setQuickItems(inbox)}>开始分类</button>
              <button className="btn" onClick={() => go('inbox')}>查看</button>
            </div>
          )}

          {selected.size > 0 && (
            <div className="batch-bar">
              <span className="count">已选 {selected.size} 项</span>
              <select value={batchCat} onChange={(e) => { setBatchCat(e.target.value); setBatchSub('') }}>
                <option value="">选择大类…</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className="btn" onClick={() => { if (batchCat) setCategory([...selected], batchCat, batchSub || null) }}>设为大类</button>
              <select value={batchSub} onChange={(e) => setBatchSub(e.target.value)} disabled={!batchCat}>
                <option value="">选择小类…</option>
                {batchCats?.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button className="btn" onClick={() => { if (batchCat && batchSub) setCategory([...selected], batchCat, batchSub) }}>设为小类</button>
              <span className="chip"><IconTag size={12} /></span>
              <input value={batchTag} onChange={(e) => setBatchTag(e.target.value)} placeholder="加标签" style={{ width: 90 }} />
              <button className="btn" onClick={() => { if (batchTag.trim()) void update((rs) => rs.map((r) => selected.has(r.id) ? { ...r, tags: [...new Set([...r.tags, batchTag.trim()])] } : r), '标签已添加') }}>加标签</button>
              <button className="btn" disabled={busy} onClick={aiBatch}><IconType size={13} /> AI 补描述</button>
              <button className="btn" onClick={() => void update((rs) => rs.map((r) => selected.has(r.id) ? { ...r, status: 'archived' } : r), '已归档')}><IconArchive size={13} /> 归档</button>
              <button className="btn" onClick={exportJson}>导出</button>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn btn-ghost" onClick={() => setSelected(new Set())}><IconX size={14} /> 取消</button>
            </div>
          )}

          {view === 'categories' ? (
            <CategoryManager
              categories={categories}
              repos={repos}
              notify={notify}
              onCancel={() => go('all')}
              onApply={async (cats, nextRepos) => { await saveCategories(cats); await mutate(() => nextRepos) }}
            />
          ) : view === 'settings' ? (
            <div>
              <div className="toolbar"><span className="title">设置</span></div>
              <div className="panel">
                <div className="section-title">运行状态</div>
                <div className="kv"><span className="chip">数据模式：{readonly ? '静态只读（Pages）' : '本地可编辑（dev）'}</span><span className="chip">上次同步：{fmtDate(lastSync) || '—'}</span><span className="chip">共 {repos.length} 条</span></div>
                <div className="hint" style={{ marginTop: 10 }}>
                  {readonly
                    ? '当前是 GitHub Pages 上的静态快照，只能浏览。要编辑、批量改分类，请在本地跑 npm run dev。'
                    : '本地开发服务可直接读写 data/repos.json，每次写盘前自动备份 .bak。'}
                </div>
              </div>
              <div className="panel">
                <div className="section-title">跨设备备份</div>
                <div className="kv">
                  <span className="chip">私有库：{backupInfo?.repo || '—'}</span>
                  <span className="chip">上次备份：{backupInfo?.backed_up_at ? fmtDate(backupInfo.backed_up_at) : '—'}</span>
                  <span className="chip">自动备份：{backupInfo?.enabled === false ? '关' : '开'}</span>
                  {backupInfo?.repo_count ? <span className="chip">备份 {backupInfo.repo_count} 条</span> : null}
                </div>
                <div className="kv" style={{ marginTop: 10 }}>
                  <button className="btn btn-primary" disabled={backupBusy || readonly} onClick={() => void backupAction('push')}>立即备份</button>
                  <button className="btn" disabled={backupBusy || readonly} onClick={() => void backupAction('pull')}>从备份恢复</button>
                  <button className="btn" onClick={exportJson}>导出 JSON</button>
                  <button className="btn" disabled={readonly} onClick={() => importRef.current?.click()}>导入 JSON</button>
                  <input ref={importRef} type="file" accept=".json,application/json" hidden
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBackup(f); e.target.value = '' }} />
                </div>
                <div className="hint" style={{ marginTop: 10 }}>
                  本地数据（分类、手写备注、AI 描述、标签、手动贴图）在改动落盘后自动推送到上面的私有仓库，不阻塞界面；换电脑 clone 公开库后点「从备份恢复」即可全部拿回。<br />
                  手写备注可以公开，已随 docs 脱敏快照一起发布，所以纯 clone 也能看到备注；标签与手动贴图只在私有库里。
                </div>
              </div>
              <div className="panel">
                <div className="section-title">常用命令</div>
                <div className="hint">
                  npm run dev — 启动本地可编辑界面<br />
                  npm run sync — 同步 GitHub 星标（公开端点，无需 PAT）<br />
                  npm run cache-images — 缓存项目缩略图<br />
                  npm run backup-push / backup-pull — 手动推送 / 恢复私有库备份<br />
                  npm run build &amp;&amp; npm run build-public — 生成 docs/ 供 Pages 发布
                </div>
              </div>
              <div className="panel">
                <div className="section-title">AI 生成描述</div>
                <div className="hint">
                  应用内「一键生成」按钮走本地服务的 /api/ai-describe，Key 从 .env.local 读取，不会进前端产物、不会进仓库。<br />
                  没配置的话，复制 .env.local.example 为 .env.local，填 LLM_API_KEY（OpenAI 兼容接口），重启 npm run dev。
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="toolbar">
                <span className="title">{title}</span>
                <span>{filtered.length} 条</span>
                <span className="spacer" style={{ flex: 1 }} />
                <span className="hint">Ctrl/⌘+A 全选 · Shift 连选</span>
              </div>
              {loading ? (
                <div className="empty">加载中…</div>
              ) : filtered.length === 0 ? (
                <div className="empty">{search ? '没有匹配的项目' : view === 'inbox' ? '待分类队列是空的，跑一次「同步」拉新收藏' : '这里还没有项目'}</div>
              ) : mode === 'grid' ? (
                <div className="grid">
                  {filtered.map((r) => (
                    <RepoCard key={r.id} repo={r} categories={categories} selected={selected.has(r.id)}
                      onToggle={(id, shift) => toggle(id, shift)} onOpen={(x) => setDrawerId(x.id)} />
                  ))}
                </div>
              ) : (
                <TableView repos={filtered} categories={categories} selected={selected}
                  onToggle={(id, shift) => toggle(id, shift)} onOpen={(x) => setDrawerId(x.id)}
                  onCategory={(id, cid, sid) => setCategory([id], cid, sid)} />
              )}
            </>
          )}
        </main>
      </div>

      {quickItems && (
        <QuickClassify
          items={quickItems}
          categories={categories}
          onClose={() => setQuickItems(null)}
          onSkip={() => {}}
          onDone={(id, cid, sid) => { void mutate((rs) => rs.map((r) => r.id === id ? {
            ...r, category_id: cid, subcategory_id: sid, status: 'classified', classified_at: new Date().toISOString(),
          } : r)) }}
        />
      )}

      {drawerRepo && (
        <RepoDrawer
          repo={drawerRepo}
          categories={categories}
          onClose={() => setDrawerId(null)}
          onAi={() => aiFor(drawerRepo)}
          onSave={(patch) => void update((rs) => rs.map((r) => r.id === drawerRepo.id ? { ...r, ...patch } : r))}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

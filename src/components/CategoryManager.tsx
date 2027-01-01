import { useState } from 'react'
import type { Category, Repo } from '../types'
import { uid } from '../utils'
import { IconPlus, IconTrash } from '../icons'

interface Props {
  categories: Category[]
  repos: Repo[]
  onApply: (cats: Category[], repos: Repo[]) => Promise<void>
  onCancel: () => void
  notify: (msg: string) => void
}

export function CategoryManager({ categories, repos, onApply, onCancel, notify }: Props) {
  const [draft, setDraft] = useState<Category[]>(() => JSON.parse(JSON.stringify(categories)))
  const [newSub, setNewSub] = useState<Record<string, string>>({})
  const [patches, setPatches] = useState<Map<number, Partial<Repo>>>(new Map())
  const [busy, setBusy] = useState(false)

  const countCat = (id: string) => repos.filter((r) => r.category_id === id).length
  const countSub = (id: string) => repos.filter((r) => r.subcategory_id === id).length

  const patch = (p: Partial<Repo>, filter: (r: Repo) => boolean) => {
    setPatches((prev) => {
      const next = new Map(prev)
      repos.filter(filter).forEach((r) => next.set(r.id, { ...next.get(r.id), ...p }))
      return next
    })
  }

  const update = (fn: (d: Category[]) => void) => setDraft((d) => { const copy = JSON.parse(JSON.stringify(d)); fn(copy); return copy })

  const move = (arr: any[], from: number, to: number) => {
    if (to < 0 || to >= arr.length) return
    const [x] = arr.splice(from, 1)
    arr.splice(to, 0, x)
    arr.forEach((v, i) => { v.order = i + 1 })
  }

  const addSub = (catId: string) => {
    const name = (newSub[catId] || '').trim()
    if (!name) return
    update((d) => {
      const c = d.find((x) => x.id === catId)
      if (c) c.subs.push({ id: uid(), name, order: c.subs.length + 1 })
    })
    setNewSub((s) => ({ ...s, [catId]: '' }))
  }

  const mergeSub = (catId: string, fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return
    patch({ subcategory_id: toId }, (r) => r.subcategory_id === fromId)
    update((d) => {
      const c = d.find((x) => x.id === catId)
      if (c) c.subs = c.subs.filter((s) => s.id !== fromId)
      d.forEach((x) => x.subs.forEach((s, i) => { s.order = i + 1 }))
    })
    notify(`已标记合并：${countSub(fromId)} 个项目将迁移，点「保存更改」生效`)
  }

  const save = async () => {
    setBusy(true)
    try {
      const nextRepos = repos.map((r) => patches.has(r.id) ? { ...r, ...patches.get(r.id)! } : r)
      await onApply(draft, nextRepos)
      notify('分类体系已保存')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="toolbar"><span className="title">分类管理</span><span className="spacer" />
        <button className="btn btn-primary" disabled={busy} onClick={save}>保存更改</button>
        <button className="btn" onClick={onCancel}>返回</button>
      </div>
      <div className="panel">
        <div className="section-title">大类</div>
        {draft.map((c, i) => (
          <div key={c.id}>
            <div className="manager-row">
              <span className="dot" style={{ width: 10, height: 10, borderRadius: '50%', background: c.color, flex: 'none' }} />
              <input value={c.name} onChange={(e) => update((d) => { d.find((x) => x.id === c.id)!.name = e.target.value })} style={{ width: 260 }} />
              <span className="chip">{countCat(c.id)} 个项目</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn" onClick={() => update((d) => move(d, i, i - 1))}>↑</button>
              <button className="btn" onClick={() => update((d) => move(d, i, i + 1))}>↓</button>
              <button className="btn btn-danger" onClick={() => {
                patch({ category_id: null, subcategory_id: null, status: 'inbox' }, (r) => r.category_id === c.id)
                update((d) => d.filter((x) => x.id !== c.id))
                notify(`删除大类后 ${countCat(c.id)} 个项目会回到待分类，点「保存更改」生效`)
              }}><IconTrash size={13} /> 删除</button>
            </div>
            <div className="manager-subs">
              {c.subs.map((s, si) => (
                <div key={s.id} className="chip" style={{ padding: '3px 6px' }}>
                  <input
                    value={s.name}
                    onChange={(e) => update((d) => { d.find((x) => x.id === c.id)!.subs.find((y) => y.id === s.id)!.name = e.target.value })}
                    style={{ border: 0, background: 'transparent', width: 90, padding: 0, fontSize: 12 }}
                  />
                  <span className="badge-num" style={{ color: 'var(--muted)' }}>{countSub(s.id)}</span>
                  <button className="btn btn-ghost" style={{ padding: 0 }} onClick={() => update((d) => move(d.find((x) => x.id === c.id)!.subs, si, si - 1))}>↑</button>
                  <button className="btn btn-ghost" style={{ padding: 0 }} onClick={() => update((d) => move(d.find((x) => x.id === c.id)!.subs, si, si + 1))}>↓</button>
                  <button className="btn btn-ghost" style={{ padding: 0, color: 'var(--danger)' }} onClick={() => {
                    patch({ subcategory_id: null }, (r) => r.subcategory_id === s.id)
                    update((d) => { const cc = d.find((x) => x.id === c.id)!; cc.subs = cc.subs.filter((y) => y.id !== s.id) })
                    notify(`删除小类后 ${countSub(s.id)} 个项目的小类会清空，点「保存更改」生效`)
                  }}><IconTrash size={12} /></button>
                </div>
              ))}
              <input
                className="input" style={{ width: 130, padding: '4px 7px', fontSize: 12 }}
                placeholder="新小类名称" value={newSub[c.id] || ''}
                onChange={(e) => setNewSub((s) => ({ ...s, [c.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') addSub(c.id) }}
              />
              <button className="btn" style={{ padding: '4px 8px' }} onClick={() => addSub(c.id)}><IconPlus size={13} /> 添加</button>
            </div>
            {c.subs.length > 1 && <MergeSubs cat={c} onMerge={(from, to) => mergeSub(c.id, from, to)} />}
          </div>
        ))}
        <div className="hint" style={{ marginTop: 10 }}>
          合并、删除、重命名都先记成草稿，点「保存更改」才写盘；写盘前会自动备份 data/repos.json.bak。
        </div>
      </div>
    </div>
  )
}

function MergeSubs({ cat, onMerge }: { cat: Category; onMerge: (from: string, to: string) => void }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  return (
    <div className="manager-row" style={{ marginLeft: 22, borderBottom: 0 }}>
      <span className="hint">合并小类：</span>
      <select className="select" style={{ width: 150, padding: '4px 7px', fontSize: 12 }} value={from} onChange={(e) => setFrom(e.target.value)}>
        <option value="">来源</option>{cat.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <span>→</span>
      <select className="select" style={{ width: 150, padding: '4px 7px', fontSize: 12 }} value={to} onChange={(e) => setTo(e.target.value)}>
        <option value="">目标</option>{cat.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <button className="btn" style={{ padding: '4px 8px' }} onClick={() => { onMerge(from, to); setFrom(''); setTo('') }}>合并</button>
    </div>
  )
}

import { useEffect, useState } from 'react'
import type { Category, Repo } from '../types'
import { displayDesc, initials } from '../utils'
import { IconX } from '../icons'

interface Props {
  items: Repo[]
  categories: Category[]
  onDone: (id: number, catId: string, subId: string | null) => void
  onSkip: (id: number) => void
  onClose: () => void
}

export function QuickClassify({ items, categories, onDone, onSkip, onClose }: Props) {
  const [index, setIndex] = useState(0)
  const [catId, setCatId] = useState<string | null>(null)
  const [subId, setSubId] = useState<string | null>(null)
  const repo = items[index]
  const cat = categories.find((c) => c.id === catId)

  const finish = (skip = false) => {
    if (!repo) return onClose()
    if (skip) onSkip(repo.id)
    else if (catId) onDone(repo.id, catId, subId)
    else return
    setIndex((i) => i + 1)
    setCatId(null)
    setSubId(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose()
      if (e.key.toLowerCase() === 's') return finish(true)
      if (e.key === 'Enter') return finish(false)
      const n = Number(e.key)
      if (!Number.isInteger(n) || n < 1 || n > 9) return
      if (!catId) {
        const c = categories[n - 1]
        if (c) { setCatId(c.id); setSubId(null) }
      } else if (cat?.subs[n - 1]) {
        setSubId(cat.subs[n - 1].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!repo) {
    return (
      <div className="modal-backdrop" onMouseDown={onClose}>
        <div className="quick" onMouseDown={(e) => e.stopPropagation()}>
          <div className="quick-head"><b>分类完成</b><span className="spacer" /><button className="icon-btn" onClick={onClose}><IconX size={15} /></button></div>
          <div className="hint">这一批 {items.length} 个新收藏已处理完。再跑一次同步可继续处理后续新增。</div>
          <div className="quick-foot"><button className="btn btn-primary" onClick={onClose}>关闭</button></div>
        </div>
      </div>
    )
  }

  const img = repo.image_override || repo.image

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="quick" onMouseDown={(e) => e.stopPropagation()}>
        <div className="quick-head">
          <b>新收藏分类</b>
          <span className="chip warn">{index + 1} / {items.length}</span>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose}><IconX size={15} /></button>
        </div>

        <div className="quick-card">
          {img ? <img src={img} alt="" /> : <div className="card-placeholder" style={{ width: 140, border: '1px solid var(--border)', borderRadius: 5 }}>{initials(repo.full_name)}</div>}
          <div>
            <div className="qc-title">{repo.full_name}</div>
            <div className="qc-desc">{displayDesc(repo)}</div>
            <div className="kv" style={{ marginTop: 6 }}>
              {repo.language && <span className="chip lang">{repo.language}</span>}
              <span className="chip">★ {repo.stargazers_count}</span>
              <a className="chip" href={repo.html_url} target="_blank" rel="noreferrer">GitHub ↗</a>
            </div>
          </div>
        </div>

        <div className="quick-label">{catId ? `选择小类（${cat?.name}），没有合适的小类可直接 Enter 确认` : '选择大类（按数字键）'}</div>
        {!catId ? (
          <div className="quick-options">
            {categories.map((c, i) => (
              <button key={c.id} className="quick-option" onClick={() => { setCatId(c.id); setSubId(null) }}>
                <span className="kbd">{i + 1}</span>
                <span className="dot" style={{ width: 8, height: 8, borderRadius: '50%', background: c.color, flex: 'none' }} />
                {c.name}
              </button>
            ))}
          </div>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={() => { setCatId(null); setSubId(null) }}>← 返回选大类</button>
            <div className="quick-sub">
              {cat?.subs.length ? cat.subs.map((s, i) => (
                <button key={s.id} className={`quick-option ${subId === s.id ? 'active' : ''}`} onClick={() => setSubId(s.id)}>
                  <span className="kbd">{i + 1}</span>{s.name}
                </button>
              )) : <span className="hint">这个大类还没有小类，先归类，之后到「分类管理」里补小类。</span>}
            </div>
          </>
        )}

        <div className="quick-foot">
          <button className="btn btn-primary" disabled={!catId} onClick={() => finish(false)}>确认分类 <span className="kbd">Enter</span></button>
          <button className="btn" onClick={() => finish(true)}>稍后处理 <span className="kbd">S</span></button>
          <span className="spacer" />
          <span className="hint">Esc 关闭</span>
        </div>
      </div>
    </div>
  )
}

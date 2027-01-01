import { useState } from 'react'
import type { Category, Repo } from '../types'
import { fmtDate, initials } from '../utils'
import { IconExternal, IconType, IconX } from '../icons'

interface Props {
  repo: Repo
  categories: Category[]
  onClose: () => void
  onSave: (patch: Partial<Repo>) => void
  onAi: () => Promise<string>
}

export function RepoDrawer({ repo, categories, onClose, onSave, onAi }: Props) {
  const [custom, setCustom] = useState(repo.description_custom || '')
  const [tags, setTags] = useState((repo.tags || []).join(', '))
  const [imageOverride, setImageOverride] = useState(repo.image_override || '')
  const [catId, setCatId] = useState(repo.category_id || '')
  const [subId, setSubId] = useState(repo.subcategory_id || '')
  const [aiText, setAiText] = useState(repo.description_ai || '')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const cat = categories.find((c) => c.id === catId)
  const img = imageOverride || repo.image

  const save = () => {
    onSave({
      description_custom: custom.trim(),
      tags: tags.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
      image_override: imageOverride.trim(),
      category_id: catId || null,
      subcategory_id: catId ? subId || null : null,
      description_ai: aiText,
      status: catId ? 'classified' : repo.status,
      classified_at: catId ? new Date().toISOString() : repo.classified_at,
    })
    onClose()
  }

  const generate = async () => {
    setAiBusy(true)
    setAiError('')
    try {
      setAiText(await onAi())
    } catch (e) {
      setAiError(e instanceof Error ? e.message : String(e))
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <>
      <div className="modal-backdrop" style={{ background: 'rgba(20,24,30,.25)' }} onMouseDown={onClose} />
      <aside className="drawer">
        <div className="drawer-head">
          <b>{repo.full_name}</b>
          <span className="spacer" />
          <a className="icon-btn" href={repo.html_url} target="_blank" rel="noreferrer" title="在 GitHub 打开"><IconExternal size={15} /></a>
          <button className="icon-btn" onClick={onClose}><IconX size={15} /></button>
        </div>
        <div className="drawer-body">
          {img ? (
            <img className="hero" src={img} alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden' }} />
          ) : (
            <div className="hero" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, color: 'var(--muted)' }}>{initials(repo.full_name)}</div>
          )}

          <div className="field">
            <label>图片地址（留空用自动缓存的 OG 卡；可贴自己的图，私有字段不会进 Pages）</label>
            <input className="input" value={imageOverride} onChange={(e) => setImageOverride(e.target.value)} placeholder="/thumbs/private/xxx.png 或 https://…" />
          </div>

          <div className="field">
            <label>大类 / 小类</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <select className="select" value={catId} onChange={(e) => { setCatId(e.target.value); setSubId('') }}>
                <option value="">未分类</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select className="select" value={subId} onChange={(e) => setSubId(e.target.value)} disabled={!catId}>
                <option value="">—</option>
                {cat?.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          <div className="field">
            <label>我的备注（私有，不进公共仓库）</label>
            <textarea className="textarea" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="写一句这个项目是干嘛的、为什么收藏…" />
          </div>

          <div className="field">
            <label>AI 生成描述</label>
            <div className="panel" style={{ margin: 0, padding: 10 }}>
              <div className="hint" style={{ color: 'var(--fg)' }}>{aiText || '尚未生成。需要 .env.local 里配置 LLM_API_KEY。'}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button className="btn" disabled={aiBusy} onClick={generate}><IconType size={14} />{aiBusy ? '生成中…' : '一键生成'}</button>
                {aiText && <button className="btn" onClick={() => setCustom(aiText)}>采用到备注</button>}
              </div>
              {aiError && <div className="hint" style={{ color: 'var(--danger)', marginTop: 8 }}>{aiError}</div>}
            </div>
          </div>

          <div className="field">
            <label>标签（逗号分隔，私有）</label>
            <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="工具, 效率, 待试" />
          </div>

          <div className="field">
            <label>GitHub 原始描述</label>
            <div className="hint" style={{ color: 'var(--fg)' }}>{repo.description_github || '（无）'}</div>
          </div>

          <div className="kv">
            {repo.language && <span className="chip lang">{repo.language}</span>}
            <span className="chip">★ {repo.stargazers_count}</span>
            {repo.topics.slice(0, 6).map((t) => <span className="chip" key={t}>{t}</span>)}
            {fmtDate(repo.starred_at) && <span className="chip">收藏于 {fmtDate(repo.starred_at)}</span>}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button className="btn btn-primary" onClick={save}>保存</button>
            <button className="btn" onClick={onClose}>取消</button>
          </div>
        </div>
      </aside>
    </>
  )
}

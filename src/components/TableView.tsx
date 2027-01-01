import type { Category, Repo } from '../types'
import { displayDesc, initials, starsText } from '../utils'
import { IconExternal } from '../icons'

interface Props {
  repos: Repo[]
  categories: Category[]
  selected: Set<number>
  onToggle: (id: number, shift?: boolean) => void
  onOpen: (repo: Repo) => void
  onCategory: (id: number, catId: string, subId: string | null) => void
}

export function TableView({ repos, categories, selected, onToggle, onOpen, onCategory }: Props) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: 34 }} />
            <th style={{ width: 62 }}>图</th>
            <th>项目</th>
            <th className="hide-sm">描述</th>
            <th>大类</th>
            <th>小类</th>
            <th className="hide-sm">语言</th>
            <th className="hide-sm">Star</th>
            <th style={{ width: 36 }} />
          </tr>
        </thead>
        <tbody>
          {repos.map((r) => {
            const cat = categories.find((c) => c.id === r.category_id)
            const img = r.image_override || r.image
            return (
              <tr key={r.id} className={selected.has(r.id) ? 'selected' : ''}>
                <td>
                  <input type="checkbox" checked={selected.has(r.id)} onChange={() => {}} onClick={(e) => onToggle(r.id, e.shiftKey)} aria-label="选择" />
                </td>
                <td>
                  {img ? (
                    <img className="table-img" src={img} alt="" loading="lazy" />
                  ) : (
                    <div className="table-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>{initials(r.full_name)}</div>
                  )}
                </td>
                <td className="name-cell">
                  <button className="btn-ghost" style={{ padding: 0, fontWeight: 600 }} onClick={() => onOpen(r)}>{r.full_name}</button>
                  {r.status === 'inbox' && <span className="chip warn" style={{ marginLeft: 6 }}>待分类</span>}
                </td>
                <td className="desc-cell hide-sm" title={displayDesc(r)}>{displayDesc(r)}</td>
                <td>
                  <select
                    value={r.category_id || ''}
                    onChange={(e) => onCategory(r.id, e.target.value, null)}
                  >
                    <option value="">未分类</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td>
                  <select
                    value={r.subcategory_id || ''}
                    onChange={(e) => onCategory(r.id, r.category_id || '', e.target.value || null)}
                    disabled={!r.category_id}
                  >
                    <option value="">—</option>
                    {cat?.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </td>
                <td className="hide-sm">{r.language || '—'}</td>
                <td className="hide-sm badge-num">{starsText(r.stargazers_count)}</td>
                <td><a href={r.html_url} target="_blank" rel="noreferrer" title="在 GitHub 打开"><IconExternal size={14} /></a></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

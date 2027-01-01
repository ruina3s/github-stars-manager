import type { Category, Repo } from '../types'
import { catOf, displayDesc, initials, starsText, subOf } from '../utils'
import { IconCheck, IconExternal } from '../icons'

interface Props {
  repo: Repo
  categories: Category[]
  selected: boolean
  onToggle: (id: number, shift?: boolean) => void
  onOpen: (repo: Repo) => void
}

export function RepoCard({ repo, categories, selected, onToggle, onOpen }: Props) {
  const cat = catOf(categories, repo.category_id)
  const sub = subOf(categories, repo.category_id, repo.subcategory_id)
  const img = repo.image_override || repo.image

  return (
    <div className={`card ${selected ? 'selected' : ''}`}>
      <button
        className={`card-check ${selected ? 'on' : ''}`}
        onClick={(e) => onToggle(repo.id, e.shiftKey)}
        title={selected ? '取消选择' : '选择'}
        aria-label={selected ? '取消选择' : '选择'}
      >
        <IconCheck size={13} />
      </button>
      {img ? (
        <img className="card-img" src={img} alt="" loading="lazy" decoding="async" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
      ) : (
        <div className="card-placeholder">{initials(repo.full_name)}</div>
      )}
      <div className="card-body">
        <div className="card-title">
          <button className="btn-ghost" style={{ padding: 0, textAlign: 'left', fontWeight: 620 }} onClick={() => onOpen(repo)}>
            {repo.full_name}
          </button>
        </div>
        <div className="card-desc" title={displayDesc(repo)}>{displayDesc(repo)}</div>
        <div className="card-meta">
          {repo.status === 'inbox' && <span className="chip warn">待分类</span>}
          {cat && (
            <span className="chip" title={cat.name}>
              <span className="dot" style={{ background: cat.color }} />
              {sub ? sub.name : cat.name.slice(0, 8)}
            </span>
          )}
          {repo.language && <span className="chip lang">{repo.language}</span>}
          <span className="chip">★ {starsText(repo.stargazers_count)}</span>
          <a className="icon-btn" style={{ marginLeft: 'auto', padding: '3px 6px' }} href={repo.html_url} target="_blank" rel="noreferrer" title="在 GitHub 打开">
            <IconExternal size={13} />
          </a>
        </div>
      </div>
    </div>
  )
}

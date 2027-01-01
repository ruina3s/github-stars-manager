/**
 * 同步 GitHub 星标仓库到 data/repos.json
 * 公开端点 GET /users/{username}/starred + application/vnd.github.star+json，无需 PAT。
 * 白名单式字段刷新：绝不覆盖分类、描述、图片与手写内容。
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const USER = process.env.GITHUB_USER || 'ruina3s'
const DATA_FILE = path.join(ROOT, 'data', 'repos.json')
const HEADERS = {
  Accept: 'application/vnd.github.star+json',
  'X-GitHub-Api-Version': '2026-03-10',
  'User-Agent': 'github-stars-manager',
}

async function fetchAll() {
  let url = `https://api.github.com/users/${USER}/starred?sort=created&direction=desc&per_page=100`
  const items = []
  let page = 0
  while (url) {
    const res = await fetch(url, { headers: HEADERS })
    if (!res.ok) {
      throw new Error(`GitHub API ${res.status}: ${(await res.text()).slice(0, 300)}`)
    }
    const batch = await res.json()
    if (!Array.isArray(batch)) throw new Error('响应不是数组')
    items.push(...batch)
    page += 1
    const link = res.headers.get('link') || ''
    const next = link.match(/<([^>]+)>;\s*rel="next"/)
    url = next ? next[1] : null
    const remaining = res.headers.get('x-ratelimit-remaining')
    console.log(`  第 ${page} 页：${batch.length} 条，剩余配额 ${remaining ?? '?'}`)
  }
  return items
}

function toRepo(entry) {
  const r = entry.repo || entry
  return {
    id: r.id,
    full_name: r.full_name,
    html_url: r.html_url,
    description_github: r.description || '',
    description_ai: '',
    description_custom: '',
    category_id: null,
    subcategory_id: null,
    tags: [],
    image: '',
    image_override: '',
    starred_at: entry.starred_at || '',
    added_at: new Date().toISOString(),
    classified_at: '',
    language: r.language || '',
    topics: r.topics || [],
    stargazers_count: r.stargazers_count || 0,
    archived: !!r.archived,
    status: 'inbox',
  }
}

const REFRESH = [
  'full_name',
  'html_url',
  'description_github',
  'language',
  'topics',
  'stargazers_count',
  'archived',
]

async function main() {
  let data = { version: 1, meta: { github_user: USER, last_sync: '', total: 0 }, repos: [] }
  if (fs.existsSync(DATA_FILE)) data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  const byId = new Map(data.repos.map((r) => [r.id, r]))

  console.log(`同步 ${USER} 的星标仓库（公开端点，无需 PAT）…`)
  {
    const entries = await fetchAll()
    let added = 0
    let refreshed = 0
    for (const entry of entries) {
      const r = entry.repo || entry
      if (!r?.id) continue
      const existing = byId.get(r.id)
      if (!existing) {
        const repo = toRepo(entry)
        data.repos.push(repo)
        byId.set(r.id, repo)
        added += 1
      } else {
        const fresh = toRepo(entry)
        let changed = false
        for (const k of REFRESH) {
          if (JSON.stringify(existing[k]) !== JSON.stringify(fresh[k])) {
            existing[k] = fresh[k]
            changed = true
          }
        }
        if (changed) refreshed += 1
      }
    }
    data.meta.github_user = USER
    data.meta.last_sync = new Date().toISOString()
    data.meta.total = data.repos.length

    if (fs.existsSync(DATA_FILE)) fs.copyFileSync(DATA_FILE, `${DATA_FILE}.bak`)
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true })
    fs.writeFileSync(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    const inbox = data.repos.filter((r) => r.status === 'inbox').length
    console.log(`\n完成：拉取 ${entries.length} 条，新增 ${added} 条，刷新 ${refreshed} 条`)
    console.log(`当前总计 ${data.repos.length} 条，Inbox 待分类 ${inbox} 条`)
    console.log(`备份：${DATA_FILE}.bak`)
  }
}

main().catch((e) => {
  console.error('同步失败：', e.message)
  process.exit(1)
})

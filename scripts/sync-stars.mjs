/**
 * 同步 GitHub 星标仓库到 data/repos.json
 * 公开端点 GET /users/{username}/starred + application/vnd.github.star+json，无需 PAT。
 * 白名单式字段刷新：绝不覆盖分类、描述、图片与手写内容。
 * 网络通道：优先 Node fetch；失败（常见于本机 TLS 中间证书不被 Node 内置 CA 信任）
 * 自动降级到系统 curl，curl 使用系统证书库，能过 MITM 代理。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const USER = process.env.GITHUB_USER || 'ruina3s'
const DATA_FILE = path.join(ROOT, 'data', 'repos.json')
const HEADERS = {
  Accept: 'application/vnd.github.star+json',
  'X-GitHub-Api-Version': '2026-03-10',
  'User-Agent': 'github-stars-manager',
}

function curlBin() {
  if (process.platform !== 'win32') return 'curl'
  const p = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe')
  return fs.existsSync(p) ? p : 'curl.exe'
}

/** 用系统 curl 请求，返回形状对齐 fetch Response 的最小对象 */
function curlGet(url) {
  const args = ['-sS', '-i', '--max-time', '30']
  for (const [k, v] of Object.entries(HEADERS)) args.push('-H', `${k}: ${v}`)
  args.push(url)
  let raw
  try {
    raw = execFileSync(curlBin(), args, {
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true,
    })
  } catch (e) {
    throw new Error(`curl 请求失败：${String(e.stderr || e.message || '').trim().slice(0, 300)}`)
  }
  const sep = raw.lastIndexOf('\r\n\r\n')
  if (sep < 0) throw new Error('curl 响应格式异常（找不到 header/body 分隔）')
  const head = raw.slice(0, sep)
  const body = raw.slice(sep + 4)
  const status = Number((head.match(/HTTP\/[\d.]+\s+(\d{3})/) || [])[1] || 0)
  const headers = {
    get: (name) =>
      (head.match(new RegExp(`^${name}:\\s*(.*)$`, 'im')) || [])[1]?.trim() || null,
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: () => body,
    json: () => JSON.parse(body),
  }
}

async function get(url) {
  try {
    return await fetch(url, { headers: HEADERS })
  } catch (e) {
    const reason = [e?.message, e?.cause?.code, e?.cause?.message].filter(Boolean).join(' / ')
    console.error(`  Node fetch 失败（${reason}），降级到系统 curl`)
    return curlGet(url)
  }
}

async function fetchAll() {
  let url = `https://api.github.com/users/${USER}/starred?sort=created&direction=desc&per_page=100`
  const items = []
  let page = 0
  while (url) {
    const res = await get(url)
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

    // 离线回填：本地已有缩略图就补上 image，避免同步后卡片退回首字母色块
    const thumbs = path.join(ROOT, 'assets', 'thumbs')
    let filled = 0
    for (const r of data.repos) {
      if (!r.image && fs.existsSync(path.join(thumbs, `${r.id}.jpg`))) {
        r.image = `/thumbs/${r.id}.jpg`
        filled += 1
      }
    }
    if (filled) console.log(`  离线回填 ${filled} 条已有缩略图`)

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
  const reason = [e?.message, e?.cause?.code, e?.cause?.message].filter(Boolean).join(' / ')
  console.error('同步失败：', reason)
  process.exit(1)
})

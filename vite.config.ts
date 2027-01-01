import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'

const root = process.cwd()

function sendJson(res: any, code: number, data: unknown) {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

function localApi(env: Record<string, string>): Plugin {
  const files: Record<string, string> = {
    '/api/data': path.join(root, 'data', 'repos.json'),
    '/api/categories': path.join(root, 'data', 'categories.json'),
    '/api/private': path.join(root, 'data', 'private.local.json'),
  }

  // ---- 跨设备备份：写盘后静默 debounce 推到私有库，不阻塞界面 ----
  const BACKUP_SCRIPT = path.join(root, 'scripts', 'backup.mjs')
  const autoBackup = env.BACKUP_AUTO !== '0' && env.BACKUP_AUTO !== 'false'
  const debounceMs = Math.max(2000, Number(env.BACKUP_DEBOUNCE_MS || 20000) || 20000)
  let backupTimer: ReturnType<typeof setTimeout> | null = null
  let backupRunning = false
  let backupPending = false
  let backupPendingAt: number | null = null

  function runBackup(action: 'push' | 'pull', cb?: (r: { ok: boolean; output?: string; error?: string; queued?: boolean }) => void) {
    if (backupRunning) {
      backupPending = true
      cb?.({ ok: true, queued: true })
      return
    }
    backupRunning = true
    execFile(
      process.execPath, [BACKUP_SCRIPT, action],
      { cwd: root, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' } },
      (err, stdout, stderr) => {
        backupRunning = false
        const output = `${stdout || ''}${stderr || ''}`.trim()
        if (err) console.warn(`[backup] ${action} 失败：`, output.slice(-400))
        else console.log(`[backup] ${action} 完成：`, output.split('\n').slice(-2).join(' | '))
        cb?.(err ? { ok: false, error: output.slice(-400) || String(err) } : { ok: true, output })
        if (backupPending) { backupPending = false; runBackup('push') }
      },
    )
  }

  function scheduleBackup() {
    if (!autoBackup) return
    if (backupTimer) clearTimeout(backupTimer)
    backupPendingAt = Date.now() + debounceMs
    if (env.BACKUP_DEBUG === '1') console.log(`[backup] 已排期，${debounceMs}ms 后自动备份`)
    backupTimer = setTimeout(() => {
      backupTimer = null
      backupPendingAt = null
      if (env.BACKUP_DEBUG === '1') console.log('[backup] 触发自动备份')
      runBackup('push')
    }, debounceMs)
  }

  function backupStatus() {
    const f = path.join(root, '.backup', 'repo', 'manifest.json')
    const repo = env.BACKUP_REPO || 'https://github.com/ruina3s/github-stars-manager-per.git'
    const base = {
      enabled: autoBackup, repo, backed_up_at: null as string | null, repo_count: 0, machine: '',
      pending_at: backupPendingAt ? new Date(backupPendingAt).toISOString() : null,
    }
    try {
      if (!fs.existsSync(f)) return base
      const m = JSON.parse(fs.readFileSync(f, 'utf8'))
      return { ...base, backed_up_at: m.backed_up_at || null, repo_count: m.repo_count || 0, machine: m.machine || '' }
    } catch { return base }
  }

  // 服务端内存缓存：文件没变就不重复读盘/解析；PUT 后主动更新
  const cache = new Map<string, { mtimeMs: number; text: string }>()
  function readCached(file: string): string | null {
    try {
      if (!fs.existsSync(file)) return null
      const { mtimeMs } = fs.statSync(file)
      const hit = cache.get(file)
      if (hit && hit.mtimeMs === mtimeMs) return hit.text
      const text = fs.readFileSync(file, 'utf8')
      cache.set(file, { mtimeMs, text })
      return text
    } catch { return null }
  }
  /** 内容 hash 作为数据版本，避免 mtime 精度导致的误判 */
  function version(): string {
    return Object.keys(files)
      .map((k) => {
        const text = readCached(files[k])
        return `${k}:${text ? createHash('sha1').update(text).digest('hex').slice(0, 12) : '0'}`
      })
      .join('|')
  }

  return {
    name: 'local-data-api',
    configureServer(server) {
      // clone 后首次启动：data/repos.json 被 gitignore，用 docs 里的脱敏快照引导一份本地数据
      const dataFile = path.join(root, 'data', 'repos.json')
      const seed = path.join(root, 'docs', 'data', 'repos.json')
      if (!fs.existsSync(dataFile) && fs.existsSync(seed)) {
        try {
          const snap = JSON.parse(fs.readFileSync(seed, 'utf8'))
          snap.repos = (snap.repos || []).map((r: any) => ({
            ...r,
            description_custom: r.description_custom || '',
            image_override: r.image_override || '',
            tags: r.tags || [],
          }))
          fs.mkdirSync(path.dirname(dataFile), { recursive: true })
          fs.writeFileSync(dataFile, `${JSON.stringify(snap, null, 2)}\n`, 'utf8')
          console.log(`[local-data-api] 已从脱敏快照初始化 data/repos.json（${snap.repos.length} 条）`)
        } catch (e) {
          console.warn('[local-data-api] 快照初始化失败：', String(e))
        }
      }
      // 离线图片回填：本地已有缩略图但 image 字段为空（例如同步脚本刚生成过数据）时补齐，不联网
      try {
        const cur = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
        let fixed = 0
        for (const r of cur.repos) {
          if (!r.image && fs.existsSync(path.join(root, 'assets', 'thumbs', `${r.id}.jpg`))) {
            r.image = `/thumbs/${r.id}.jpg`
            fixed += 1
          }
        }
        if (fixed) {
          fs.writeFileSync(dataFile, `${JSON.stringify(cur, null, 2)}\n`, 'utf8')
          console.log(`[local-data-api] 已离线回填 ${fixed} 条图片路径`)
        }
      } catch { /* 数据文件不存在或格式异常时交给后续接口处理 */ }
      const readBody = (r: any): Promise<string> => new Promise((resolve) => {
        let b = ''
        r.on('data', (c: Buffer) => { b += c })
        r.on('end', () => resolve(b))
      })

      server.middlewares.use(async (req, res, next) => {
        const url = (req.url || '').split('?')[0]

        if (url === '/api/backup' && req.method === 'GET') {
          sendJson(res, 200, backupStatus())
          return
        }

        if (url === '/api/backup' && req.method === 'POST') {
          let action: 'push' | 'pull' = 'push'
          try { action = JSON.parse(await readBody(req)).action === 'pull' ? 'pull' : 'push' } catch { /* 默认 push */ }
          if (backupTimer) { clearTimeout(backupTimer); backupTimer = null }
          backupPendingAt = null
          runBackup(action, (r) => {
            if (r.ok) sendJson(res, 200, { ok: true, output: r.output || '', queued: !!r.queued, status: backupStatus() })
            else sendJson(res, 500, { ok: false, error: r.error || '备份失败' })
          })
          return
        }

        // 从「导出 JSON」恢复：写 data/repos.json 并重建私有备注映射
        if (url === '/api/import' && req.method === 'POST') {
          try {
            const parsed = JSON.parse(await readBody(req))
            if (!Array.isArray(parsed?.repos)) throw new Error('文件里没有 repos 数组，不是本项目的导出格式')
            const file = files['/api/data']
            fs.mkdirSync(path.dirname(file), { recursive: true })
            if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`)
            const payload = {
              version: parsed.version ?? 1,
              meta: {
                github_user: parsed.meta?.github_user || '',
                last_sync: parsed.meta?.last_sync || '',
                total: parsed.repos.length,
              },
              repos: parsed.repos,
            }
            fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
            const pm: Record<string, unknown> = {}
            for (const r of parsed.repos) {
              pm[r.id] = {
                description_custom: r.description_custom || '',
                tags: r.tags || [],
                image_override: r.image_override || '',
              }
            }
            fs.writeFileSync(files['/api/private'], `${JSON.stringify(pm, null, 2)}\n`, 'utf8')
            cache.delete(file)
            cache.delete(files['/api/private'])
            scheduleBackup()
            sendJson(res, 200, { ok: true, count: parsed.repos.length })
          } catch (e) {
            sendJson(res, 400, { error: String(e) })
          }
          return
        }

        if (url === '/api/version' && req.method === 'GET') {
          sendJson(res, 200, { version: version() })
          return
        }

        if (url === '/api/sync' && req.method === 'POST') {
          execFile(
            process.execPath,
            [path.join(root, 'scripts', 'sync-stars.mjs')],
            { cwd: root, env: { ...process.env, ...env } },
            (err, stdout, stderr) => {
              if (err) sendJson(res, 500, { error: stderr || err.message })
              else sendJson(res, 200, { ok: true, output: stdout })
            },
          )
          return
        }

        if (url === '/api/ai-describe' && req.method === 'POST') {
          let body = ''
          req.on('data', (c) => (body += c))
          req.on('end', async () => {
            try {
              if (!env.LLM_API_KEY) {
                sendJson(res, 400, { error: '未配置 LLM_API_KEY，参见 .env.local.example' })
                return
              }
              const input = JSON.parse(body)
              const base = (env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
              const resp = await fetch(`${base}/chat/completions`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${env.LLM_API_KEY}`,
                },
                body: JSON.stringify({
                  model: env.LLM_MODEL || 'gpt-4o-mini',
                  temperature: 0.3,
                  messages: [
                    {
                      role: 'system',
                      content:
                        '你是技术项目摘要助手。用一句简体中文（不超过 40 字）说明这个 GitHub 项目是做什么的、有什么用。只输出这一句话，不要 markdown、不要引号、不要额外解释。',
                    },
                    {
                      role: 'user',
                      content: `项目：${input.full_name || ''}\n原描述：${input.description_github || ''}\n语言：${input.language || ''}\n主题：${(input.topics || []).join(', ')}`,
                    },
                  ],
                }),
              })
              const out = await resp.json()
              const text = out?.choices?.[0]?.message?.content?.trim()
              if (!text) {
                sendJson(res, 502, { error: 'LLM 未返回内容', detail: out })
                return
              }
              sendJson(res, 200, { text })
            } catch (e) {
              sendJson(res, 500, { error: String(e) })
            }
          })
          return
        }

        const file = files[url]
        if (!file) return next()

        if (req.method === 'GET') {
          try {
            const text = readCached(file)
            if (text === null) {
              sendJson(res, 200, url === '/api/private' ? {} : null)
              return
            }
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            res.end(text)
          } catch (e) {
            sendJson(res, 500, { error: String(e) })
          }
          return
        }

        if (req.method === 'PUT') {
          let body = ''
          req.on('data', (c) => (body += c))
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body)
              const text = `${JSON.stringify(parsed, null, 2)}\n`
              if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`)
              fs.writeFileSync(file, text, 'utf8')
              cache.set(file, { mtimeMs: fs.statSync(file).mtimeMs, text })
              scheduleBackup()
              sendJson(res, 200, { ok: true, version: version() })
            } catch (e) {
              sendJson(res, 400, { error: String(e) })
            }
          })
          return
        }

        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), localApi(env)],
    publicDir: 'assets',
    build: { outDir: 'dist' },
    server: { host: '127.0.0.1', port: 5173 },
  }
})

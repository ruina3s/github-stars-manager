import { useCallback, useEffect, useRef, useState } from 'react'
import type { Category, PrivateData, Repo, RepoData } from './types'

export interface Store {
  repos: Repo[]
  categories: Category[]
  loading: boolean
  readonly: boolean
  error: string
  clearError: () => void
  lastSync: string
  /** 乐观更新：立即渲染，后台串行落盘 */
  mutate: (fn: (repos: Repo[]) => Repo[]) => Promise<void>
  saveCategories: (next: Category[]) => Promise<void>
  reload: (force?: boolean) => Promise<void>
}

const EMPTY: RepoData = { version: 1, meta: { github_user: '', last_sync: '', total: 0 }, repos: [] }
const CACHE_KEY = 'gsm-cache-v1'

interface Cache {
  version: string
  data: RepoData
  categories: Category[]
  private: PrivateData
  readonly: boolean
}

function readCache(): Cache | null {
  try {
    const s = localStorage.getItem(CACHE_KEY)
    if (!s) return null
    const c = JSON.parse(s) as Cache
    return c && Array.isArray(c.data?.repos) ? c : null
  } catch { return null }
}

function writeCache(c: Cache) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)) } catch { /* 超限时放弃缓存即可 */ }
}

/** 模块加载时只读一次，供各 useState 初始化复用，避免重复解析 200KB JSON */
const BOOT = readCache()

async function getJson(url: string) {
  try {
    const r = await fetch(url, { cache: 'no-store' })
    if (!r.ok) return null
    return await r.json()
  } catch { return null }
}

function privateFrom(repos: Repo[]): PrivateData {
  const out: PrivateData = {}
  for (const r of repos) {
    out[r.id] = {
      description_custom: r.description_custom || '',
      tags: r.tags || [],
      image_override: r.image_override || '',
    }
  }
  return out
}

function mergePrivate(repos: Repo[], pm: PrivateData): Repo[] {
  return repos.map((r) => ({ ...r, ...(pm[r.id] || {}) }))
}

export function useStore(): Store {
  const [raw, setRaw] = useState<RepoData>(BOOT?.data || EMPTY)
  const [categories, setCategories] = useState<Category[]>(BOOT?.categories || [])
  const [privateMap, setPrivateMap] = useState<PrivateData>(BOOT?.private || {})
  const [loading, setLoading] = useState(!BOOT)
  const [readonly, setReadonly] = useState(BOOT?.readonly ?? false)
  const [error, setError] = useState('')

  const rawRef = useRef<RepoData>(BOOT?.data || EMPTY)
  const pmRef = useRef<PrivateData>(BOOT?.private || {})
  const catsRef = useRef<Category[]>(BOOT?.categories || [])
  const versionRef = useRef<string>(BOOT?.version || '')
  const lastPmRef = useRef<string>('')
  const queue = useRef<Promise<void>>(Promise.resolve())

  const snapshot = useCallback((version = versionRef.current): Cache => ({
    version,
    data: rawRef.current,
    categories: catsRef.current,
    private: pmRef.current,
    readonly,
  }), [readonly])

  const apply = useCallback((data: RepoData, cats: Category[], pm: PrivateData, isLocal: boolean, v: string) => {
    rawRef.current = data
    pmRef.current = pm
    catsRef.current = cats
    versionRef.current = v
    lastPmRef.current = JSON.stringify(pm)
    setRaw(data)
    setCategories(cats)
    setPrivateMap(pm)
    setReadonly(!isLocal)
    setLoading(false)
    writeCache({ version: v, data, categories: cats, private: pm, readonly: !isLocal })
  }, [])

  const reload = useCallback(async (force = false) => {
    // 一个极轻量的 /api/version 决定是否需要拉全量数据
    const ver = await getJson('/api/version')
    const v = typeof ver?.version === 'string' ? ver.version : ''
    const isLocal = !!ver
    if (!force && v && v === versionRef.current && rawRef.current.repos.length > 0) {
      setReadonly(false)
      setLoading(false)
      return
    }
    // 三个请求并行，省掉两次串行往返
    const [local, catsLocal, pmRes] = await Promise.all([
      getJson(isLocal ? '/api/data' : './data/repos.json'),
      getJson(isLocal ? '/api/categories' : './data/categories.json'),
      isLocal ? getJson('/api/private') : Promise.resolve({} as PrivateData),
    ])
    const data: RepoData = local && Array.isArray(local.repos) ? local : EMPTY
    const cats: Category[] = catsLocal?.categories || []
    const pm: PrivateData = pmRes || {}
    apply(data, cats, pm, isLocal, v)
  }, [apply])

  useEffect(() => { void reload() }, [reload])

  /** 把当前最新状态写盘；队列串行保证不会互相覆盖 */
  const flush = useCallback(async () => {
    const payload: RepoData = {
      ...rawRef.current,
      repos: rawRef.current.repos,
      meta: { ...rawRef.current.meta, total: rawRef.current.repos.length },
    }
    const pm = pmRef.current
    const r = await fetch('/api/data', { method: 'PUT', body: JSON.stringify(payload) })
    if (!r.ok) throw new Error(`保存失败：${await r.text()}`)
    const out = await r.json().catch(() => ({}))
    const pmStr = JSON.stringify(pm)
    if (pmStr !== lastPmRef.current) {
      const rp = await fetch('/api/private', { method: 'PUT', body: JSON.stringify(pm) })
      if (!rp.ok) throw new Error('私有备注保存失败')
      lastPmRef.current = pmStr
    }
    const v = typeof out?.version === 'string' ? out.version : versionRef.current
    versionRef.current = v
    // 缓存写「落盘那一刻」的状态，不覆盖用户正在编辑的界面
    writeCache({ version: v, data: payload, categories: catsRef.current, private: pm, readonly: false })
  }, [])

  const mutate = useCallback((fn: (repos: Repo[]) => Repo[]) => {
    if (readonly) {
      setError('静态只读模式：编辑请在本地 npm run dev 里进行')
      return Promise.resolve()
    }
    const base = mergePrivate(rawRef.current.repos, pmRef.current)
    const next = fn(base)
    const pm = privateFrom(next)

    // 1) 立即渲染 + 立即写浏览器缓存，按钮点了就有效果
    rawRef.current = { ...rawRef.current, repos: next, meta: { ...rawRef.current.meta, total: next.length } }
    pmRef.current = pm
    setRaw(rawRef.current)
    setPrivateMap(pm)
    writeCache(snapshot())

    // 2) 后台串行落盘；失败则从磁盘恢复并提示
    const job = queue.current.then(async () => {
      try { await flush() } catch (e) {
        setError(`${e instanceof Error ? e.message : String(e)}（已从磁盘恢复）`)
        versionRef.current = ''
        await reload(true)
      }
    })
    queue.current = job
    return Promise.resolve()
  }, [readonly, flush, reload, snapshot])

  const saveCategories = useCallback(async (next: Category[]) => {
    if (readonly) throw new Error('静态只读模式不能改分类')
    const prev = catsRef.current
    catsRef.current = next
    setCategories(next)
    writeCache(snapshot())
    try {
      const r = await fetch('/api/categories', {
        method: 'PUT',
        body: JSON.stringify({ version: 1, categories: next }),
      })
      if (!r.ok) throw new Error(`保存分类失败：${await r.text()}`)
      const out = await r.json().catch(() => ({}))
      if (typeof out?.version === 'string') versionRef.current = out.version
      writeCache(snapshot(versionRef.current))
    } catch (e) {
      catsRef.current = prev
      setCategories(prev)
      writeCache(snapshot())
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [readonly, snapshot])

  const clearError = useCallback(() => setError(''), [])

  return {
    repos: mergePrivate(raw.repos, privateMap),
    categories,
    loading,
    readonly,
    error,
    clearError,
    lastSync: raw.meta.last_sync,
    mutate,
    saveCategories,
    reload,
  }
}

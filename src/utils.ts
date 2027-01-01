import type { Category, Repo } from './types'

export function displayDesc(r: Repo): string {
  return r.description_custom || r.description_ai || r.description_github || '（暂无描述）'
}

export function catOf(categories: Category[], id: string | null) {
  return categories.find((c) => c.id === id)
}

export function subOf(categories: Category[], catId: string | null, subId: string | null) {
  return catOf(categories, catId)?.subs.find((s) => s.id === subId)
}

export function initials(name: string): string {
  const n = name.split('/').pop() || name
  return n.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '').slice(0, 2).toUpperCase() || '#'
}

export function fmtDate(s: string): string {
  if (!s) return ''
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

export function uid(prefix = 'sub'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function starsText(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0)
}

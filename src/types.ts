export type Status = 'inbox' | 'classified' | 'archived'

export interface Repo {
  id: number
  full_name: string
  html_url: string
  description_github: string
  description_ai: string
  description_custom: string
  category_id: string | null
  subcategory_id: string | null
  tags: string[]
  image: string
  image_override: string
  starred_at: string
  added_at: string
  classified_at: string
  language: string
  topics: string[]
  stargazers_count: number
  archived: boolean
  status: Status
}

export interface SubCategory {
  id: string
  name: string
  order: number
}

export interface Category {
  id: string
  name: string
  order: number
  color: string
  subs: SubCategory[]
}

export interface RepoData {
  version: number
  meta: { github_user: string; last_sync: string; total: number }
  repos: Repo[]
}

export interface CategoryData {
  version: number
  categories: Category[]
}

/** 私有层：不入库、不上传 Pages，只在本地跑 dev 时合并 */
export interface PrivateData {
  [repoId: string]: {
    description_custom?: string
    tags?: string[]
    image_override?: string
  }
}

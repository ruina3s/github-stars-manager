/**
 * 生成 docs/ 供 GitHub Pages 发布：构建产物 + 脱敏数据快照 + 公开缩略图。
 * 私有字段（tags / image_override / 私有贴图）绝不进入 docs/。
 * v1.0：用户确认手写备注 description_custom 可以公开，改为随快照发布以便跨设备自动同步。
 * 用法：npm run build && npm run build-public
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const DIST = path.join(ROOT, 'dist')
const DOCS = path.join(ROOT, 'docs')
const DATA_FILE = path.join(ROOT, 'data', 'repos.json')
const CATS_FILE = path.join(ROOT, 'data', 'categories.json')
const THUMBS = path.join(ROOT, 'assets', 'thumbs')

const PUBLIC_FIELDS = [
  'id', 'full_name', 'html_url', 'description_github', 'description_ai', 'description_custom',
  'category_id', 'subcategory_id', 'starred_at', 'language', 'topics',
  'stargazers_count', 'archived', 'status', 'image',
]

function sanitize(repo) {
  const out = {}
  for (const k of PUBLIC_FIELDS) out[k] = repo[k] ?? null
  out.tags = []
  out.image_override = ''
  if (typeof out.image === 'string' && out.image.includes('/private/')) out.image = ''
  return out
}

async function main() {
  if (!fs.existsSync(DIST)) throw new Error('请先运行 npm run build')
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))

  fs.mkdirSync(DOCS, { recursive: true })
  // 覆盖式复制，不整目录删除（避免误删与沙箱删除限制）；旧 hash 资产残留不影响站点
  fs.cpSync(DIST, DOCS, { recursive: true, force: true })

  // 清掉上一次构建的旧 hash 资产（单个文件删除，失败不影响构建）
  const distAssets = path.join(DIST, 'assets')
  const docsAssets = path.join(DOCS, 'assets')
  if (fs.existsSync(distAssets) && fs.existsSync(docsAssets)) {
    const keep = new Set(fs.readdirSync(distAssets))
    for (const f of fs.readdirSync(docsAssets)) {
      if (!keep.has(f)) {
        try { fs.unlinkSync(path.join(docsAssets, f)) } catch { /* 忽略清理失败 */ }
      }
    }
  }

  const docsData = path.join(DOCS, 'data')
  fs.mkdirSync(docsData, { recursive: true })
  fs.writeFileSync(
    path.join(docsData, 'repos.json'),
    `${JSON.stringify({ version: data.version, meta: data.meta, repos: data.repos.map(sanitize) }, null, 2)}\n`,
    'utf8',
  )
  fs.copyFileSync(CATS_FILE, path.join(docsData, 'categories.json'))

  const docsThumbs = path.join(DOCS, 'thumbs')
  fs.mkdirSync(docsThumbs, { recursive: true })
  if (fs.existsSync(THUMBS)) {
    const files = fs.readdirSync(THUMBS).filter((f) => /\.(jpg|png|webp)$/i.test(f))
    for (const f of files) fs.copyFileSync(path.join(THUMBS, f), path.join(docsThumbs, f))
  }

  fs.writeFileSync(path.join(DOCS, '.nojekyll'), '')
  console.log(`docs/ 已生成：${data.repos.length} 条脱敏记录，${fs.readdirSync(docsThumbs).length} 张公开缩略图`)
  console.log('私有字段已剥离；提交 docs/ 到公共仓库即可发布 Pages')
}

main().catch((e) => {
  console.error('构建失败：', e.message)
  process.exit(1)
})

/**
 * 缓存项目缩略图到 assets/thumbs/，并回填 repo.image。
 * 默认用官方自动生成的 OG 卡（无需 PAT）；GraphQL 自定义社交预览图需要 PAT，见脚本末尾开关。
 * 用法：npm run cache-images [-- --limit=50]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const DATA_FILE = path.join(ROOT, 'data', 'repos.json')
const THUMBS = path.join(ROOT, 'assets', 'thumbs')
const LIMIT = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1] || Infinity)
const CONCURRENCY = 6
const USE_CUSTOM_OG = !!process.env.GITHUB_TOKEN // 仅当配置了 PAT 才启用第 1 级

function ogUrl(repo) {
  return `https://opengraph.githubassets.com/${repo.id}/${repo.full_name}`
}

async function download(url, dest) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: { 'User-Agent': 'github-stars-manager' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 500) throw new Error('图片过小，疑似占位响应')
  fs.writeFileSync(dest, buf)
}

async function main() {
  if (!fs.existsSync(DATA_FILE)) throw new Error('请先运行 npm run sync')
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  fs.mkdirSync(THUMBS, { recursive: true })

  const targets = data.repos.filter((r) => !r.image || !fs.existsSync(path.join(THUMBS, `${r.id}.jpg`)))
  const queue = targets.slice(0, LIMIT)
  console.log(`待缓存 ${queue.length} 张（共 ${targets.length} 张缺失），并发 ${CONCURRENCY}`)
  if (USE_CUSTOM_OG) console.log('检测到 GITHUB_TOKEN：第 1 级自定义社交预览图可在后续版本启用')

  let ok = 0
  let fail = 0
  let cursor = 0

  async function worker() {
    while (cursor < queue.length) {
      const repo = queue[cursor++]
      const dest = path.join(THUMBS, `${repo.id}.jpg`)
      try {
        await download(ogUrl(repo), dest)
        repo.image = `/thumbs/${repo.id}.jpg`
        ok += 1
      } catch (e) {
        repo.image = '' // 前端回退到首字母色块
        fail += 1
        console.warn(`  ! ${repo.full_name}: ${e.message}`)
      }
      if ((ok + fail) % 25 === 0) console.log(`  进度 ${ok + fail}/${queue.length}（成功 ${ok}）`)
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  if (fs.existsSync(DATA_FILE)) fs.copyFileSync(DATA_FILE, `${DATA_FILE}.bak`)
  fs.writeFileSync(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  console.log(`\n完成：成功 ${ok}，失败 ${fail}（失败项前端显示首字母色块）`)
}

main().catch((e) => {
  console.error('缓存失败：', e.message)
  process.exit(1)
})

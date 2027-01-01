/**
 * 跨设备备份：把本地全量数据同步到私有 GitHub 仓库。
 *
 *   node scripts/backup.mjs push   把 data/*.json 提交并推送到私有库
 *   node scripts/backup.mjs pull   从私有库拉取并覆盖本地 data/*.json
 *   node scripts/backup.mjs status 打印最近一次备份信息（不联网）
 *
 * 配置（.env.local，可选）：BACKUP_REPO=https://github.com/<user>/<repo>.git
 * 凭据沿用 git / Windows 凭据管理器，token 绝不写进任何文件。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const DATA = path.join(ROOT, 'data')
const WORK = path.join(ROOT, '.backup', 'repo')
const DEFAULT_REPO = 'https://github.com/ruina3s/github-stars-manager-per.git'
const BRANCH = 'main'

function envLocal() {
  const out = {}
  const f = path.join(ROOT, '.env.local')
  if (!fs.existsSync(f)) return out
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}

const REPO = envLocal().BACKUP_REPO || DEFAULT_REPO
const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' }

function git(args, cwd = WORK, allowFail = false) {
  try {
    return execFileSync('git', args, {
      cwd, encoding: 'utf8', windowsHide: true, env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch (e) {
    if (allowFail) return ''
    const detail = `${e.stderr || ''} ${e.message || ''}`.trim().slice(0, 600)
    throw new Error(`git ${args[0]} 失败：${detail}`)
  }
}

/** 保证 .backup/repo 是私有库的工作克隆；空仓库也能 clone */
function ensureRepo() {
  if (fs.existsSync(path.join(WORK, '.git'))) return
  fs.mkdirSync(path.dirname(WORK), { recursive: true })
  if (fs.existsSync(WORK) && fs.readdirSync(WORK).length) {
    throw new Error(`.backup/repo 已存在但不是 git 仓库，请手动处理后重试：${WORK}`)
  }
  console.log(`首次使用，克隆私有备份库 ${REPO}`)
  try {
    execFileSync('git', ['clone', REPO, WORK], {
      cwd: ROOT, encoding: 'utf8', windowsHide: true, env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (e) {
    throw new Error(`克隆私有备份库失败（确认仓库存在且本机 git 已登录）：${String(e.stderr || e.message).trim().slice(0, 400)}`)
  }
}

function remoteHasBranch() {
  const out = git(['ls-remote', '--heads', 'origin', BRANCH], WORK, true)
  return out.length > 0
}

function syncFromRemote() {
  if (!remoteHasBranch()) return false
  git(['fetch', 'origin', BRANCH, '--quiet'])
  // 工作克隆里只有备份文件，ff-only 足够；有冲突时明确报错而不是覆盖
  try {
    git(['pull', '--ff-only', '--quiet', 'origin', BRANCH])
  } catch (e) {
    throw new Error(`拉取备份失败（本地 .backup/repo 可能有未提交改动）：${e.message}`)
  }
  return true
}

function doPush() {
  ensureRepo()
  syncFromRemote()

  const reposFile = path.join(DATA, 'repos.json')
  if (!fs.existsSync(reposFile)) throw new Error('data/repos.json 不存在，没有可备份的数据')
  const data = JSON.parse(fs.readFileSync(reposFile, 'utf8'))
  if (!Array.isArray(data.repos)) throw new Error('data/repos.json 格式异常（缺少 repos 数组）')

  const copy = (name, dest = name) => {
    const src = path.join(DATA, name)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(WORK, dest))
  }
  copy('repos.json')
  copy('categories.json')
  // private.local.json 可能不存在（没写过手写备注/标签/贴图），此时写入空对象保持一致性
  const priv = path.join(DATA, 'private.local.json')
  fs.writeFileSync(
    path.join(WORK, 'private.local.json'),
    fs.existsSync(priv) ? fs.readFileSync(priv, 'utf8') : '{}\n',
    'utf8',
  )
  // 兜底：别让备份库里的临时文件被误提交
  const gi = path.join(WORK, '.gitignore')
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '*.bak\n.DS_Store\n', 'utf8')

  // 先只暂存数据文件：内容没变就不要产生只有时间戳变化的空提交
  git(['add', '-A'])
  const staged = git(['diff', '--cached', '--name-only'])
  const manifestFile = path.join(WORK, 'manifest.json')
  if (!staged) {
    console.log(`备份无变更（${data.repos.length} 条，与私有库一致）`)
    let prev = null
    try { prev = JSON.parse(fs.readFileSync(manifestFile, 'utf8')).backed_up_at } catch { /* 无历史 manifest */ }
    return { changed: false, backed_up_at: prev, repo_count: data.repos.length }
  }

  const manifest = {
    backed_up_at: new Date().toISOString(),
    machine: os.hostname(),
    repo_count: data.repos.length,
    source: 'github-stars-manager',
  }
  fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  git(['add', '-A'])
  const final = git(['diff', '--cached', '--name-only'])
  if (!final) {
    console.log(`备份无变更（${data.repos.length} 条，与私有库一致）`)
    return { changed: false, ...manifest }
  }
  const msg = `backup: ${data.repos.length} repos, ${manifest.backed_up_at.slice(0, 19).replace('T', ' ')} (${manifest.machine})`
  git(['-c', 'user.name=github-stars-manager', '-c', 'user.email=backup@local', 'commit', '-q', '-m', msg])
  git(['push', '-u', 'origin', `HEAD:${BRANCH}`, '--quiet'])
  console.log(`备份完成：${data.repos.length} 条 → ${REPO} (${BRANCH})`)
  console.log(`本次变更：${final.split('\n').join(', ')}`)
  return { changed: true, ...manifest }
}

function doPull() {
  ensureRepo()
  if (!syncFromRemote()) throw new Error('私有备份库里还没有备份，先在原电脑点「立即备份」')
  const src = path.join(WORK, 'repos.json')
  if (!fs.existsSync(src)) throw new Error('备份库里缺少 repos.json')
  const data = JSON.parse(fs.readFileSync(src, 'utf8'))
  if (!Array.isArray(data.repos)) throw new Error('备份文件 repos.json 格式异常')

  fs.mkdirSync(DATA, { recursive: true })
  const target = path.join(DATA, 'repos.json')
  if (fs.existsSync(target)) fs.copyFileSync(target, `${target}.bak`)
  fs.copyFileSync(src, target)
  for (const name of ['categories.json', 'private.local.json']) {
    const f = path.join(WORK, name)
    if (fs.existsSync(f)) fs.copyFileSync(f, path.join(DATA, name))
  }
  let when = '未知'
  try { when = JSON.parse(fs.readFileSync(path.join(WORK, 'manifest.json'), 'utf8')).backed_up_at } catch { /* 老备份无 manifest */ }
  console.log(`已从私有库恢复：${data.repos.length} 条，备份时间 ${when}`)
  console.log('旧数据已存为 data/repos.json.bak；刷新页面即生效')
  return { count: data.repos.length, backed_up_at: when }
}

function doStatus() {
  const f = path.join(WORK, 'manifest.json')
  if (!fs.existsSync(f)) return { configured: REPO, backed_up_at: null, repo_count: 0 }
  try {
    const m = JSON.parse(fs.readFileSync(f, 'utf8'))
    return { configured: REPO, backed_up_at: m.backed_up_at || null, repo_count: m.repo_count || 0, machine: m.machine || '' }
  } catch { return { configured: REPO, backed_up_at: null, repo_count: 0 } }
}

const action = process.argv[2] || 'status'
try {
  if (action === 'push') doPush()
  else if (action === 'pull') doPull()
  else if (action === 'status') console.log(JSON.stringify(doStatus()))
  else throw new Error(`未知操作：${action}（可用 push / pull / status）`)
} catch (e) {
  console.error(`备份${action}失败：${e.message}`)
  process.exit(1)
}

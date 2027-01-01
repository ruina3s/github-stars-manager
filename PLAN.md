# GitHub 收藏项目分类管理 —— 项目计划书 v1.0


> 状态：**已上线并持续迭代**；本文档是方案分析与设计基线，实现代码在 `src/` 与 `scripts/`。  
> 约定：下文用「**该项目**」指代要做的这个东西。  
> v0.2 变更：补充响应式布局约束（大屏居中留白）与视觉风格约束（简洁、非 AI 风、少量色彩），见第 4.1 / 4.2 节。  
> v0.3 变更：第 8 节 6 项决策已确认；新增 2.7 节「公共 GitHub 仓库托管与数据分层的保密性设计」。  
> v0.4 变更：实测确认**不需要 PAT**，公开端点即可拉全部 star 与 `starred_at`；账号 `ruina3s`、共 315 条。见 2.1.1 节，第 8 节待补项同步更正。  
> v0.5 变更：视觉风格改为 **GitHub 官方 Primer 风格**，并新增顶栏浅色/深色切换按钮；4.2 节重写，验收点 11 同步更新。  
> v0.6 变更：修复详情抽屉被遮罩盖住的层级错误，新增两层缓存与乐观更新以消除按钮延迟；见 4.3 节，验收点增至 12 条。  
> v0.7 变更：**已首次上传到公共仓库** `ruina3s/github-stars-manager`，提交 `64a6c45`；远程文件树核对无私有文件泄漏；第 8 节改为上线状态与剩余待办。  
> v0.8 变更：修复 clone 后首次运行「同步失败: fetch failed」——Node 内置 CA 不认本机 MITM 根证书；同步脚本降级系统 curl，dev server 从脱敏快照引导本地数据；新增 4.4 节。  
> v0.9 变更：修复卡片图退回首字母色块（`image` 字段被同步脚本写成空）；三处离线回填防护 + 缓存脚本下载降级 curl；见 4.4 节。  
> v1.0 变更：新增**私有仓库跨设备备份**（写盘后自动 push、一键 pull、导入/导出），用户确认**手写备注可以公开**并加入脱敏快照；新增 4.5 节，验收点增至 13 条，2.7 节数据分层与风险表同步更正。

---

## 0. 结论（先看这段）

**做成本地静态 Web 应用：Vite + React + TypeScript + 一份 `data/repos.json` 数据文件 + 一个 GitHub 同步脚本。不要后端、不要数据库、不要 OAuth、不要直接用 GitHub Lists。**

四个核心机制，直接对应你提的四个痛点：

| 你的要求           | 该项目怎么满足                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| 打开后第一时间给新收藏分类  | **Inbox 待分类队列作为默认首屏**。同步脚本比对出新增 star → 写入 Inbox → 打开即置顶弹出分类向导，分类完才进正式库           |
| 分类有变化好调整、能批量选中 | **分类体系外置到 `categories.json`**（大类/小类都是数据不是代码）；卡片/表格视图支持多选，批量操作栏一次改大类、改小类、打标签、生成描述 |
| 每个项目有描述        | 三字段分层：GitHub 原描述（自动）、我帮你批量生成的 AI 描述、你自己写的备注互不覆盖；**推荐我离线批量生成好直接写进 JSON**，零接口依赖    |
| 有图片方便认出        | 三级降级取图 + **本地缓存缩略图**，另留一个 `image_override` 让你手动贴图                                |

**界面硬约束（v0.5 更新）**：响应式布局，大屏内容居中、两侧留白；视觉直接照 **GitHub 官方 Primer 风格**，并提供顶栏浅色/深色切换按钮，**依然禁止 AI 风**。这两条是验收项不是建议，细则见第 4.1 / 4.2 节。

**托管（v0.3 确认，v1.0 扩展）**：用你个人的 GitHub **公共仓库**托管与同步，另建**私有仓库** `ruina3s/github-stars-manager-per` 存全量本地数据的自动备份。公共仓库 = 谁都能看，所以必须做公开层/私有层数据分层，PAT 绝不入库，细则见第 2.7 节与 4.5 节。换电脑：clone 公开库 → `start.bat` → 点「从备份恢复」，分类、备注、标签、贴图全部回来。

**备选方案**：WorkBuddy 云端工作台（原生表 + 云端数据）。落地更快、天然支持批量选择和图片列，但数据锁在平台里、不好版本化和迁移，不算一个「项目」。除非你要多设备访问，否则不选。

---

## 1. 需求拆解与验收标准

**结论：把需求翻译成 13 个可验收功能点，避免做完发现「不好维护」。**

1. 预置 4 大类：①个人使用的软件程序或项目（含使用 AI 的项目）②学习参考用的项目 ③AI 学习相关的 ④纯娱乐项目（含完全无用或有趣的）
2. **每个大类下可自定义小类，小类独立增删改排序，不写死在代码里**
3. **首次打开自动/一键同步 GitHub 收藏**，新增项落入 Inbox
4. Inbox 支持快速分类：一步选大类、一步选小类（键盘数字键流），支持「跳过稍后处理」
5. 正式库支持卡片视图（看图片）和表格视图（批量改）
6. 多选：复选框、Shift 连选、Ctrl/Cmd+A 全选当前筛选结果
7. 批量操作栏：改大类 / 改小类 / 加标签 / 归档 / AI 补描述 / 导出
8. 分类管理页：重命名、合并（自动迁移已引用项目）、删除（带影响数量预览）
9. 每条记录含：图片、GitHub 原描述、AI 描述、手写备注、标签、星标时间、语言、topics、star 数、GitHub 链接
10. **响应式布局**：≥1440px 内容区居中、两侧留白；768~1439px 侧栏可折叠；≤767px 单列、无横向溢出，分类树收进抽屉/顶部标签
11. **视觉风格**：GitHub Primer 风格（深色顶栏、白/浅灰内容区、蓝色链接、绿色主按钮、1px 边框、6px 圆角、pill 标签），无渐变光晕、玻璃拟态、发光边框、装饰性 emoji 等 AI 风元素；**顶栏一键切换浅色/深色并记住选择**
12. **响应速度与弹层**：首屏可直接用浏览器缓存渲染，版本一致时不拉全量数据；按钮操作乐观更新立即见效、后台落盘；详情抽屉必须可看清、可输入、可点击（遮罩不得压在内容之上）
13. **跨设备备份**：本地数据改动落盘后自动推送到私有仓库（不阻塞界面）；新设备一键从私有库恢复；设置页提供状态、立即备份、恢复、导出/导入 JSON；手写备注随脱敏快照公开发布

**验收方式**：清空分类 → 跑同步 → 打开首屏必须看到 Inbox 提示 → 30 秒内完成一个新项目的分类；选中 10 条批量改小类 → 分类树计数同步更新；重命名某小类 → 已归类项目不丢。

---

## 2. 关键决策：结论、理由、信息源

### 2.1 数据源用 GitHub Stars API，不用 GitHub Lists

**结论：收藏 = 你 star 的仓库；官方 starring 端点提供完整列表与加星时间戳，实测用公开形式无认证即可拉取，PAT 非必需（见 2.1.1）。**

理由：

- 官方提供「列出已加星标仓库」端点 `GET /user/starred`，支持 `sort=created`（按加星时间）、`direction=desc`、`per_page` 最大 100、分页走 Link 响应头；认证用户 5000 次/小时，未认证只有 60 次/小时。  
  信息源：<https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10> 、<https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api> 、<https://docs.github.com/enterprise-server@2.22/rest/overview/resources-in-the-rest-api>
- 用 `Accept: application/vnd.github.star+json`（旧写法 `vnd.github.v3.star+json` 仍见于示例）可以拿到 **`starred_at` 加星时间戳**，这是判定「新收藏」最可靠的字段，不用靠本地时间猜。  
  信息源：<https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10> 、<https://gist.github.com/Mattlk13/developer.github.com/blob/8df50e95e9e3a25054bbe31eda37cbe8f9f3681e/content/v3/activity/starring.md>
- **GitHub Lists 不能当分类体系用**：官方明确写着 Lists 处于「公开预览，后续可能更改」，且只能建**公开列表**，只能逐个在 Starred 下拉菜单里加/删，没有描述字段、没有图片、没有批量操作的 API。  
  信息源：<https://docs.github.com/en/get-started/exploring-projects-on-github/saving-repositories-with-stars> 、<https://docs.github.com/zh/get-started/exploring-projects-on-github/saving-repositories-with-stars>

> 补充：GitHub Stars 页本身只支持按名称搜索、按语言/类型筛选、按 Recently starred / Recently active / Most stars 排序，做不了嵌套小类。所以该项目是有必要的，不是重复造轮子。（同上官方文档）

#### 2.1.1 实测结论：不需要 PAT（v0.4 新增，2027-01-01）

**结论：改用公开端点 `GET /users/{username}/starred` + `Accept: application/vnd.github.star+json`，无认证即可拿到完整 star 列表和 `starred_at`。PAT 从「必需」降为「可选」，2.7 节里 PAT 相关的泄露风险直接消失。**

本机实测（账号 `ruina3s`）：
- `GET /users/ruina3s/starred?per_page=100` 的 `Link` 头给出 `...&page=4; rel="last"`，最后一页 15 条 → **共 315 个 star**。第 8 节「暂按 <500 条假设」坐实，不做虚拟列表
- 带 `application/vnd.github.star+json` 时每项形如 `{ "starred_at": "...", "repo": {...} }`，加星时间戳可用，2.3 节的差集检测完全成立
- 未认证限额 60 次/小时，315 条按 `per_page=100` 只需 4 次请求，够用；**同步脚本跟随 `Link` 头而不是自己拼 URL**——实测 Link 头返回的是 `/user/43131268/starred?...` 这种用户 id 形式，官方文档也明确要求用 Link 头的值
- 实测返回体已含 `description`、`language`、`topics`、`stargazers_count`、`owner.avatar_url` 等，2.5 / 2.6 节所需字段一次拿齐

理由：官方在 starring 端点页注明「若只请求公共资源，该端点可以在没有认证或上述权限的情况下使用」；当前文档列出的自定义媒体类型是 `application/vnd.github.star+json`（`application/vnd.github.v3.star+json` 是旧写法，示例里仍可见）。
信息源：<https://docs.github.com/en/rest/activity/starring> 、<https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10>

**若以后确实要 PAT**（读私有仓库、需要 5000 次/小时限额），官方给的 fine-grained token 权限是 **`"Starring" user permissions (read)`**，别勾 `repo` 全权限；`get/user/starred` 只支持 GitHub App user access token 和 fine-grained PAT 两种细粒度令牌。同上信息源。

### 2.2 形态选本地静态应用 + JSON，不上后端

**结论：数据就是仓库里的两个 JSON 文件，同步逻辑是一个 Node 脚本，界面是纯前端。**

理由：

- 你是单人使用，上数据库/登录/部署纯属自找运维成本。JSON 文件可被 Git 版本化，分类体系怎么改、哪天改了什么，`git diff` 一目了然，改错了直接回滚——这正好是「后续分类有变化也能好调整」的兜底。
- WorkBuddy 本身支持本地文件操作和代码开发场景，我可以直接在工作区里读写、跑脚本、改数据。  
  信息源：<https://www.workbuddy.cn/docs/workbuddy/Overview>
- 同步脚本在**本地 Node 环境**跑，默认无需 PAT；若以后启用，PAT 只放 `.env.local`（gitignore），永远不会进前端产物，也就不存在浏览器里暴露 token 的问题。
- 代价说清楚：**不能多设备实时同步**。要同步就把这个文件夹放进你自己的私有 Git 仓库，或后续再接云端（第 8 节待确认项）。

### 2.3 新收藏第一时间分类 = Inbox 首屏 + 差集检测

**结论：以仓库数值 `id` 为主键（`full_name` 只用于展示），同步时做差集。**

流程：

```
sync-stars.mjs
  ├─ 分页 GET /users/{username}/starred?sort=created&direction=desc&per_page=100（公开端点，无需 PAT，跟随 Link 头）
  ├─ 与 data/repos.json 中已有 id 集合求差集
  ├─ 新增项写 category_id=null / subcategory_id=null / status=inbox
  ├─ 已存在项只刷新 stargazers_count / archived / language 等易变字段，绝不覆盖分类和手写内容
  └─ 更新 meta.last_sync；写文件前自动备份 repos.json.bak
```

理由：用 id 而非 `full_name` 做主键，仓库改名/换所有者不会导致分类丢失；只刷新易变字段，保证「我写过的描述和分类不会被同步冲掉」。加星时间戳 `starred_at` 让 Inbox 天然按「最近收藏」排，你要的第一时间分类就是顺手的事。

### 2.4 批量调整：分类外置 + 引用 id + 合并迁移

**结论：`categories.json` 与 `repos.json` 分离，项目只存 `category_id` / `subcategory_id`。**

理由：分类重命名、换顺序、合并只改配置文件，不用动几百条项目记录；合并小类时脚本批量把旧 id 替换成新 id 并备份，这就是「分类有变化也能好调整」的实现。批量选中改分类走前端一次性写回 JSON（导出覆盖/本地服务保存，见第 8 节待确认）。

### 2.5 描述：三字段分层，AI 由我离线批量生成

**结论：推荐「我帮你生成」而不是在应用里塞一个 AI 按钮。**

- `description_github`：同步脚本从 API 的 `description` + `topics` 带回来，原样保留
- `description_ai`：我读 README/仓库信息批量写中文一句话说明，直接落到 JSON
- `description_custom`：你自己写的备注，永远不被覆盖
- 界面里 AI 描述显示为「建议」，点「采用」才并入展示描述

理由：你要的是「方便」，不是「多一个要配置 API Key 的功能」。我离线批量生成零依赖、零成本、可反复重写；以后确实想要应用内一键生成，再加一个脚本入口即可，数据字段不用改。（API 返回的 `description` 字段见 <https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10> 的响应示例）

### 2.6 图片：三级降级 + 本地缓存 + 手动覆盖

**结论：按「自定义社交预览图 → 官方自动生成 OG 卡 → 头像/首字母占位」依次取，下载到 `assets/thumbs/` 缓存，另外允许你手动贴图。**

| 级别 | 取法                                                                  | 说明                                                                      |
| -- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1  | GraphQL `repository.openGraphImageUrl` / `usesCustomOpenGraphImage` | 仓库作者上传的社交预览图，最贴合项目形象；未设置时会回退成所有者头像，所以要用 `usesCustomOpenGraphImage` 判断真伪 |
| 2  | `https://opengraph.githubassets.com/<任意标识>/<owner>/<repo>`          | GitHub 官方自动渲染的仓库卡片，含名称、描述、star 数等；`<任意标识>` 可随便填，换字符串即可破缓存               |
| 3  | `owner.avatar_url` / README 首图 / 生成的首字母色块                           | 保底，保证卡片不会开天窗                                                            |

理由：级别 1/2 都有公开可查的取法；但外链可能失效、可能被防盗链、离线打不开，所以同步脚本顺手把图下载到本地缩略图目录，页面上只引用本地路径。  
信息源：<https://stackoverflow.com/questions/56691229/how-can-i-get-my-social-preview-image-link-of-my-github-repo-using-git-api> 、<https://www.volcengine.com/article/3342134> 、<https://github.com/michidk/readme-skill/blob/main/skills/social-preview/SKILL.md>

> `opengraph.githubassets.com` 是官方域名但**不是有 SLA 的公开 API**，属于「能用但别当契约」的做法。所以必须有本地缓存和第 3 级兜底——这点别偷懒。

### 2.7 托管形态：公共 GitHub 仓库 + 数据分层（v0.3 新增）

**结论：公共仓库可以托管和同步，但必须把「公开数据」和「私有字段」拆成两层；PAT 绝不入库（v0.4 起默认压根不用 PAT）；GitHub Pages 站点默认全网可访问，这点不能装作不知道。v1.0：用户确认手写备注可以公开，已把它移到公开层，私有层缩到 `tags` / `image_override` / 手动贴图，并用私有仓库做全量备份。**

先说清楚代价：GitHub Free 的 Pages 只支持**公共仓库**，私有仓库要 Pro / Team / Enterprise Cloud；而且官方明确警告「GitHub Pages 站点在互联网上公开可访问，即使站点仓库是私有的」，只有组织使用 Enterprise Cloud 才能私密发布。所以你选「个人公共仓库托管 + Pages」= 任何人都看得到这个分类页。
信息源：<https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/creating-a-github-pages-site> 、<https://docs.github.com/zh/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites>

但**star 列表本来就是公开的**——任何人打开 `github.com/USERNAME?tab=stars` 就能看到，所以仓库名、原描述、语言、star 数这些字段放进公共仓库没有新增泄露。原本认定的隐私增量是三样：中文备注、手动贴的截图、以及兴趣画像（分类体系 + AI 描述）。**v1.0 用户明确「手写备注可以公开」**，所以备注改列公开层；剩下真正要藏的只有 `tags` 与手动贴图，兴趣画像则按用户选择一并公开。
信息源：<https://docs.github.com/en/get-started/exploring-projects-on-github/saving-repositories-with-stars>

| 数据 | 归属 | 处理 |
| --- | --- | --- |
| `id` / `full_name` / `html_url` / `description_github` / `topics` / `language` / `stargazers_count` / `starred_at` | 公开层 | 可入公共仓库 |
| `categories.json`、`description_ai`、`description_custom`（v1.0 用户确认可公开）、OG 卡缩略图、分类结果 | 公开层 | 可入，但等于公开你的兴趣画像与手写备注，你自己接受即可 |
| `tags`、`image_override` 及手动贴图文件 | **私有层** | 放 `data/private.local.json`，**gitignore，不 commit**；另由 4.5 节的私有仓库备份 |
| `.env.local` 里的 PAT | **绝不入库** | 只写本地；公共仓库一旦 push 过即视为已泄露 |

落地方式：
- `scripts/build-public.mjs`：从本地 `data/repos.json` 剥离私有字段，生成 `docs/data/repos.json`（脱敏快照）供 Pages 使用；**只提交脱敏产物**，不提交完整 `repos.json`
- 页面启动时读脱敏快照；本地跑 `npm run dev` 时额外合并 `data/private.local.json`，私有的层永远不会出现在 Pages 上
- `.gitignore` 必须包含：`.env.local`、`data/private.local.json`、`data/repos.json.bak`、`assets/thumbs/private/*`；提交前跑一次检查脚本
- 在仓库设置里开启 **Secret scanning + Push protection**（公共仓库免费），作为 PAT 误提交的第二道闸
- v1.0 起跨设备同步走**私有仓库全量备份**（见 4.5 节）：`repos.json` / `categories.json` / `private.local.json` 提交到 `ruina3s/github-stars-manager-per`，不加密、不依赖密钥分发；公共仓库只留脱敏快照

PAT 的硬规则：官方文档写明，若敏感数据是 token 一类凭据，**第一步是先撤销/轮换**，之后通常没必要重写历史；且重写历史有「旧 clone 一 pull/push 就污染回来」「fork 里的 commit 仍可访问」等副作用。所以别指望"删掉文件就没事"。
信息源：<https://docs.github.com/zh/enterprise-server@3.23/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository>

---

## 3. 数据模型

**结论：两个 JSON 文件，字段一次定好，后面加功能只加字段不改结构。**

`data/categories.json`

```json
{
  "version": 1,
  "categories": [
    {
      "id": "personal",
      "name": "个人使用的软件程序或项目",
      "order": 1,
      "color": "#4f8cff",
      "subs": [{ "id": "personal-ai-tool", "name": "（待你填）", "order": 1 }]
    },
    { "id": "reference", "name": "学习参考用的项目", "order": 2, "subs": [] },
    { "id": "ai-learning", "name": "AI 学习相关的", "order": 3, "subs": [] },
    { "id": "fun", "name": "纯娱乐项目", "order": 4, "subs": [] }
  ]
}
```

`data/repos.json`

```json
{
  "version": 1,
  "meta": { "github_user": "", "last_sync": "", "total": 0 },
  "repos": [
    {
      "id": 1296269,
      "full_name": "octocat/Hello-World",
      "html_url": "https://github.com/octocat/Hello-World",
      "description_github": "",
      "description_ai": "",
      "description_custom": "",
      "category_id": null,
      "subcategory_id": null,
      "tags": [],
      "image": "assets/thumbs/1296269.png",
      "image_override": "",
      "starred_at": "",
      "added_at": "",
      "classified_at": "",
      "language": "",
      "topics": [],
      "stargazers_count": 0,
      "archived": false,
      "status": "inbox"
    }
  ]
}
```

`status`：`inbox`（待分类）→ `classified`（已分类）→ `archived`（归档，不删数据）。**删除一律软删除**，避免误操作丢数据。

---

## 4. 界面结构

**结论：首屏就是干活的地方，不是仪表盘。**

```
┌─ 顶栏：同步按钮 | 搜索 | 视图切换(卡片/表格) | 分类管理 | 设置 ─────┐
├─ 侧栏 ───────────┬─ 主区 ────────────────────────────────────────┤
│ ⚠ Inbox (3)     │  【Inbox 优先】有 3 个新收藏待分类 → [开始分类] │
│ 全部 (217)       │  ───────────────────────────────────────────── │
│ ▸ 个人使用 (80)  │  多选工具条：已选 10 项 [改大类▾][改小类▾]     │
│   ├ 小类A (20)   │              [加标签][AI补描述][归档][导出]     │
│   └ 小类B (12)   │  ───────────────────────────────────────────── │
│ ▸ 学习参考 (60)  │  ┌────┐ ┌────┐ ┌────┐   （卡片：图 + 名称 +   │
│ ▸ AI学习 (50)    │  │图  │ │图  │ │图  │    一句话描述 + 小类标签）│
│ ▸ 纯娱乐 (27)    │  └────┘ └────┘ └────┘                          │
│ 已归档           │  表格视图：复选框 + 可编辑分类下拉 + 描述 + 图片 │
└──────────────────┴─────────────────────────────────────────────────┘
```

- **快速分类向导**：一次一个项目，展示大图 + 名称 + 描述，按 `1`~`4` 选大类、再按数字选小类、`Enter` 确认并自动跳下一个、`S` 跳过。这是「第一时间让我分类」的关键，别做成要点五次鼠标的表单。
- **分类管理页**：拖拽排序、重命名、合并（预览影响多少条）、删除（预览影响多少条）、导入/导出分类配置。
- **详情抽屉**：大图、三种描述可编辑、手动贴图/上传、标签、原始 GitHub 信息、跳转按钮。
- **设置**：GitHub 用户名、同步策略、图片策略、备份开关。token 不出现在界面里。

### 4.1 响应式布局（v0.2 新增，必做）

**结论：整体内容容器 `max-width: 1440px; margin-inline: auto`，大屏居中、两侧留白；卡片用 `grid-template-columns: repeat(auto-fill, minmax(220px, 1fr))` 自动决定列数，不靠断点硬数格子。**

| 断点 | 布局 |
| --- | --- |
| ≤767px | 单列；侧栏分类树收进抽屉或顶部横向标签；卡片 1~2 列；批量操作栏吸底；表格视图转卡片列表或横向滚动并隐藏次要列 |
| 768~1439px | 侧栏固定约 220px、可折叠；卡片 2~4 列；工具栏允许换行但不遮挡内容 |
| ≥ 1440px | **内容区固定最大宽度 1440px 并水平居中**，页面背景与内容区做轻微色差，两侧留白；侧栏 240px；卡片 4~6 列 |

细则：
- 顶栏、Inbox 提示横幅、批量操作栏用 `position: sticky`，滚动时始终可见——直接服务「第一时间分类」和「批量选中」两个核心动作
- 尺寸用 rem / % / fr，间距走 4/8px 基线；除最大容器宽度和侧栏宽度外不写死 px
- 图片固定 `aspect-ratio` + `object-fit: cover`，保证三级降级取来的不同尺寸图片在卡片里对齐
- 表格视图窄屏只保留图片、名称、描述、分类四列，语言 / star 数 / 时间折叠进详情抽屉
- 尊重 `prefers-reduced-motion`；不做花哨入场动画

理由：卡片数量会随收藏增长，用 `minmax()` + `auto-fill` 的自动放置可以用**零媒体查询**实现列数自适应，断点只负责侧栏和工具栏这类结构性变化；媒体查询用 `min-` / `max-width` 范围特性即可覆盖上述三档。
信息源：<https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Realizing_common_layouts_using_grids> 、<https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Using_media_queries>

### 4.2 视觉风格（v0.2 新增，v0.5 改为 GitHub 官方风格，必做）

**结论：直接采用 GitHub 自己的设计语言 Primer —— 深色顶栏、白/浅灰内容区、1px 边框的 Box 卡片、蓝色链接、绿色主按钮、pill 标签；顶栏加一个浅色/深色切换按钮。**

色彩 token 全部取自 Primer 官方色板，浅色 / 深色各成套：
- 浅色：`canvas #ffffff`、`subtle #f6f8fa`、`border #d1d9e0`、`fg #1f2328`、`muted #59636e`、`accent #0969da`、`accent-muted #ddf4ff`、`success #1f883d`、`attention #9a6700 / #fff8c5`、`danger #d1242f`、`header #25292e`
- 深色：`canvas #0d1117`、`subtle #151b23`、`border #3d444d`、`fg #f0f6fc`、`muted #9198a1`、`accent #4493f8`、`success #238636`、`attention #d29922`、`danger #f85149`、`header #010409`
- 组件形态：圆角 6px、按钮带 `0 1px 0` 极轻阴影、表格头用 subtle 底色、计数器/标签用 `border-radius: 2em`、侧栏选中为 subtle 底 + 左侧 2px 强调条、字体走 GitHub 系统字体栈、顶栏放 Octicon 猫标
- 原 v0.2 的「禁止 AI 风」条款**全部保留**：无渐变紫蓝/霓虹光晕、玻璃拟态、发光边框、粒子背景、装饰性 emoji、营销式大标题
- 色彩仍只服务状态与分类：四大类 `categories.json` 的 `color` 色点、Inbox 的 attention 黄、选中/链接蓝、危险红，不做整卡着色

**主题切换（v0.5 新增）**：顶栏最右一个太阳/月亮按钮，点击切换 `<html data-theme="light|dark">`，写 `localStorage['gsm-theme']`；首次访问无存储时跟随 `prefers-color-scheme`；`index.html` 内联脚本在渲染前设置属性避免首屏闪烁；`color-scheme` 同步声明让原生 select/滚动条一起变。支持 `?theme=light|dark` 临时覆盖（可分享指定主题链接），点击按钮会清掉该参数。Pages 静态快照同样生效。

理由：Primer 官方色板直接给出了 GitHub 的功能色 token，连 `button-default` / `button-primary` 各自的 rest/hover 值都有，照抄比自己调色更贴近目标，而且官方自带成套 dark 主题，切换不用另配一套色。配色跟 `categories.json` 数据走的逻辑不变，改小类/加大类仍不用改样式代码。
信息源：<https://primer.style/foundations/color> 、<https://primer.style/product/primitives/color/>

### 4.3 响应速度与弹层层级（v0.6 新增，必做）

**结论：数据分两层缓存 + 写操作乐观更新；弹层按 z-index 明确分层，遮罩绝不能压在内容之上。**

缓存与写盘：
- 浏览器层：`localStorage['gsm-cache-v1']` 存完整快照（repos / categories / private / version），模块加载时只读一次并直接渲染首屏，不等网络
- 服务端层：Vite 插件对三份 JSON 做内存缓存，按 mtime 判断是否重复读盘；`/api/version` 返回三份文件内容 hash 拼成的轻量版本号
- 首次加载并行拉 `/api/version` + 三份数据（原为串行 3 次 await）；之后每次打开只发一次 `/api/version`，版本一致直接用浏览器缓存，**不拉约 418KB 的全量数据**
- 写操作：`mutate` 立即算新状态并渲染 + 写 localStorage，再放进串行队列后台落盘；失败则强制从磁盘 reload 并提示。私有备注只在内容变化时才写 `/api/private`，省掉一半 PUT
- 分类保存同样乐观更新；API 响应统一 `Cache-Control: no-store`，一致性由前端版本号负责，不让 HTTP 缓存插手

弹层层级（z-index）：

| 层 | 值 |
| -- | -- |
| 顶栏 / Inbox 横幅 / 批量栏 | 40 / 25 / 24 |
| 遮罩 `.modal-backdrop` | 60 |
| 快速分类弹窗 `.quick` | 61（相对遮罩） |
| 详情抽屉 `.drawer` | **70**，必须高于遮罩 |
| toast | 90 |

- 旧实现抽屉 55 < 遮罩 60，遮罩全屏半透明且带 `onMouseDown={onClose}`，导致抽屉发灰、所有点击被吃掉
- `.icon-btn` 拆成「顶栏反色」与「面板默认按钮」两套，避免深色顶栏专用样式复用到白色抽屉/卡片时出现白字白底
- 清掉 v0.5 换色后残留的 `var(--text)`（已改 `--fg`）；卡片图片加 `decoding="async"`

实测：缓存命中后重载只发 `/api/version`，无 `/api/data`；抽屉 `z-index:70`、命中测试落在抽屉内容上、输入框可 focus。
信息源：<https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching> 、<https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context>

### 4.4 首次运行与网络兼容（v0.8 新增，必做）

**结论：clone 后首次打开不该是空界面；同步按钮也不能因为本机 TLS 中间证书而挂掉。**

问题复现（另一台目录 `F:\workspace\git_code\github-stars-manager` clone 后首次运行，点同步 toast 显示「同步失败: fetch failed」）：
1. `data/repos.json` 被 gitignore，clone 后不存在 → `/api/data` 返回 null → 界面空白，只能点「同步」
2. 点同步触发 `scripts/sync-stars.mjs`，Node 内置 fetch 抛 `TypeError: fetch failed`，底层 cause 是 **`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`**。本机 HTTPS 走本地 MITM 代理，其根 CA 只装在 Windows 系统证书库；Node 用自带的 CA bundle，不认这张根证书，证书链校验就失败。curl 在 Windows 上走 Schannel / 系统原生 CA store，所以同一网络下能通
3. 这也解释了「为什么只有双击 start.bat 时出错」：那样启动的进程继承用户级环境变量，没有 `NODE_EXTRA_CA_CERTS`；而带代理与 CA bundle 的开发会话里跑脚本一直成功

修复：
- `vite.config.ts` 的 `configureServer` 在 `data/repos.json` 缺失时，从 `docs/data/repos.json`（脱敏快照）引导一份本地数据，并补全私有字段为空。clone 后首次启动直接有 315 条，不必先同步
- `sync-stars.mjs` 加双通道：`get()` 先试 Node fetch，失败自动降级系统 `curl.exe`（Windows 取 `%SystemRoot%\System32\curl.exe`），用 `-i` 分离 header/body，Link 头分页照旧
- 错误信息带上 `e.cause.code`，toast 不再只显示含糊的 "fetch failed"
- **不采用** `NODE_TLS_REJECT_UNAUTHORIZED=0`：等于关掉证书校验，curl 官方明确强烈建议别这么做。用系统证书库才是正解
- **卡片图片字段（v0.9）**：`sync-stars.mjs` 的 `toRepo()` 固定 `image: ''`，一旦由它新建 `data/repos.json`，315 条图片字段全空，卡片退回首字母色块（截图里 `tonhowtf/omniget` 显示 "OM"）。脱敏快照与 `assets/thumbs/` 里其实都有 `/thumbs/<id>.jpg`。三处离线回填（零网络请求、幂等）：`configureServer` 启动前、`sync-stars.mjs` 写盘前、`cache-images.mjs` 下载前；`cache-images.mjs` 的 `download()` 也加 curl 降级，且 targets 改为只挑真正缺文件的项，不再因 `image` 为空就重下 315 张

实测：去掉代理与 CA bundle 的干净环境下跑脚本，4 页各降级到 curl、拉到 315 条；临时移走 `data/repos.json` 后新建 dev server，`/api/data` 直接返回 315 条；端到端 `POST /api/sync` 返回 `ok: true`。v0.9 追加实测：把 315 条 `image` 全清空后启动 dev server，自动回填 315/315；干净环境再跑同步与 `cache-images`，`image` 保持 315/315、缓存脚本显示「待缓存 0 张」；无头浏览器截图确认卡片恢复为 OG 卡。
信息源：<https://nodejs.org/api/cli.html#node_extra_ca_certsfile> 、<https://curl.se/docs/sslcerts.html> 、<https://vite.dev/guide/assets.html#the-public-directory>

### 4.5 跨设备备份与公开备注（v1.0 新增，必做）

**结论：`data/repos.json` 不进公共仓库，但会自动进私有仓库；手写备注改为公开字段。换电脑的正常路径是「clone 公开库 → start.bat → 从备份恢复」，不需要手动搬文件。**

用户决策（v1.0）：选私有库备份方案，仓库 `ruina3s/github-stars-manager-per`；手写备注 `description_custom` 可以公开，也要自动同步。

数据分层最终形态：

| 位置 | 内容 | 跨设备方式 |
| --- | --- | --- |
| 公共仓库 `data/categories.json` | 分类体系 | clone 自带 |
| 公共仓库 `docs/data/repos.json` | 脱敏快照：分类结果、AI 描述、**手写备注**、OG 图 | clone 自带；clone 后首次启动由它引导本地数据 |
| 私有仓库 `repos.json` / `categories.json` / `private.local.json` / `manifest.json` | **全量本地数据**（含 `tags`、`image_override`） | `backup pull` 一键恢复 |
| `.env.local`、PAT | 绝不入库 | — |

实现：
- `scripts/backup.mjs` 支持 `push` / `pull` / `status`。在 `.backup/repo`（gitignore）维护私有库克隆；push 先 `git pull --ff-only` 再复制三份数据 + 写 `manifest.json`（备份时间、机器名、条数），有变更才 commit / push；pull 先 `git pull --ff-only`，把远程文件覆盖到 `data/`，旧文件另存 `repos.json.bak`
- **自动同步**：`vite.config.ts` 在 `/api/data`、`/api/private`、`/api/categories` 的 PUT 以及 `/api/import` 成功后调用 `scheduleBackup()`，debounce 20 秒合并连续改动，用 `execFile` 后台跑脚本，不阻塞响应，界面照旧乐观更新；`BACKUP_AUTO=0` 可关，`BACKUP_DEBOUNCE_MS` / `BACKUP_REPO` 可配，均在 `.env.local`
- **手动通道**：`/api/backup` GET 返回状态（含 `pending_at` 待备份时间），POST `{action:'push'|'pull'}` 立即执行；`/api/import` 接收「导出 JSON」，写 `data/repos.json` 并从 repos 重建 `private.local.json`
- **设置页「跨设备备份」面板**：私有库地址、上次备份时间、自动备份开关状态；「立即备份」「从备份恢复」「导出 JSON」「导入 JSON」四个按钮。导入成功后清 `localStorage['gsm-cache-v1']` 并刷新，避免旧缓存盖住新数据
- `npm run backup-push` / `backup-pull` / `backup-status` 三个命令；凭据沿用 git 凭据管理器（GCM），**token 不写进任何项目文件**
- `build-public.mjs` 白名单加入 `description_custom` 且不再强制清空；`tags` / `image_override` / 私有贴图路径仍剥离

实测：首次 push 把 315 条全量数据提交到私有库 `main`；写盘后 debounce 触发自动 push（私有库提交数 +1，测试备注同步可见）；`POST /api/backup {pull}` 恢复后与原始数据逐字段一致；`POST /api/import` 返回 `{ok:true,count:315}` 且 315 张图片字段完好；临时备注经 `build-public` 出现在 `docs/data/repos.json`，同轮检查 `tags` / `image_override` 仍为 0 条非空；无头浏览器点开设置页确认备份面板与四个按钮可看清可操作。测试数据均已还原。

信息源：<https://docs.github.com/zh/repositories/creating-and-managing-repositories/creating-a-private-repository> 、<https://docs.github.com/zh/get-started/getting-started-with-git/ignoring-files> 、<https://docs.github.com/zh/enterprise-server@3.10/get-started/getting-started-with-git/caching-your-github-credentials-in-git>

---

## 5. 目录结构（预计）

```
github-stars-manager/
├─ PLAN.md                      # 本计划书
├─ start.bat                    # Windows 一键启动：装依赖 → 起 dev 服务 → 开浏览器
├─ package.json                 # vite + react + ts
├─ .env.local.example           # LLM Key、BACKUP_REPO / BACKUP_AUTO 等模板；实际 .env.local 被 gitignore
├─ scripts/
│  ├─ sync-stars.mjs            # 拉 star、差集入 Inbox、刷元数据、缓图
│  ├─ cache-images.mjs          # 增量缓存缩略图
│  ├─ build-public.mjs          # 剥离私有字段，产出 docs/data/repos.json 脱敏快照
│  └─ backup.mjs                # v1.0：私有库全量备份 push / pull / status
├─ .backup/repo/                # v1.0：私有库工作克隆，gitignore
├─ data/
│  ├─ categories.json           # 入库（分类体系）
│  ├─ repos.json                # 完整数据，gitignore，不提交
│  └─ private.local.json        # 标签/贴图覆盖，gitignore
├─ docs/                        # GitHub Pages 发布源：构建产物 + 脱敏数据
├─ assets/thumbs/               # 本地缩略图（私有贴图子目录 gitignore）
└─ src/
   ├─ App.tsx
   ├─ views/InboxView.tsx / GridView.tsx / TableView.tsx / CategoryManager.tsx
   ├─ components/RepoCard.tsx / BatchBar.tsx / QuickClassify.tsx / RepoDrawer.tsx
   └─ store/useRepoStore.ts     # 读写 JSON、多选状态、undo 栈
```

**一键启动（v0.5 补）**：Windows 双击 `start.bat` 即可。脚本先检查 Node.js，缺 `node_modules` 时自动 `npm install`，然后新开一个窗口跑 `npm run dev`，3 秒后用默认浏览器打开 `http://127.0.0.1:5173/`；关掉那个 dev server 窗口即停止。命令行用户也可用 `npm start`（`vite --open`，服务就绪后自动开浏览器）。若 5173 被占用，Vite 会自选端口，以终端里显示的地址为准。脚本内容全 ASCII，避免中文在 cmd 默认代码页下乱码；系统命令一律写 `%SystemRoot%\System32\` 绝对路径，延迟用 `ping -n` 而非 `timeout`（`timeout` 会被 Git Bash 的 GNU coreutils 抢走，且 `timeout.exe` 在输出重定向时拒绝运行），保证双击和从 Git Bash 调用都能跑通。

---

## 6. 开发阶段

| 阶段 | 内容                                               | 完成标志                                    |
| -- | ------------------------------------------------ | --------------------------------------- |
| P0 | 数据模型 + `categories.json` 四个大类 + `sync-stars.mjs` | 跑一次脚本，`repos.json` 有你的全部 star，Inbox 有数据 |
| P1 | Inbox 首屏 + 快速分类向导（键盘流）                           | 打开就能分类，不用点菜单                            |
| P2 | 卡片/表格视图 + 多选 + 批量操作栏 + 侧栏分类树 + **响应式布局与视觉规范落地**                     | 能一次改 20 条的小类                            |
| P3 | 图片三级降级与本地缓存 + 三种描述 + 详情抽屉 + 手动贴图                 | 每条都有图和一句话说明                             |
| P4 | 分类管理（合并/重命名/排序）+ 迁移脚本 + 备份/导出/撤销 + **公共仓库脱敏发布与 AI 描述通道**                 | 分类体系改了不丢数据                              |

**P0~P2 是必须先做的最小闭环**，P3/P4 可以边用边加。

---

## 7. 风险与对策（别踩）

| 风险                                    | 对策                                                                                                                                                                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PAT 泄露                                | 只放 `.env.local`，加 `.gitignore`，不进构建产物；用只读 fine-grained token                                                                                                                                                                                       |
| 速率限制                                  | 认证 5000 次/小时，`per_page=100`，几百个 star 只需几次请求；支持 `304 Not Modified` 条件请求减少消耗。信息源：<https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10> 、<https://docs.github.com/enterprise-server@2.22/rest/overview/resources-in-the-rest-api> |
| 图片外链失效/防盗链                            | 同步时下载到 `assets/thumbs/`，页面只用本地路径；第 3 级占位兜底                                                                                                                                                                                                         |
| `opengraph.githubassets.com` 非契约式 API | 不当唯一来源，允许 `image_override` 手动贴图覆盖                                                                                                                                                                                                                  |
| GitHub Lists 公开预览可能变更                 | 完全不依赖 Lists                                                                                                                                                                                                                                        |
| 分类改名/合并导致数据错乱                         | 全用 id 引用；迁移脚本执行前自动 `repos.json.bak`                                                                                                                                                                                                                |
| 同步覆盖手写内容                              | 白名单式字段刷新，分类/描述/图片覆盖字段永不自动改                                                                                                                                                                                                                         |
| AI 描述不准/乱写                            | 独立字段 + 「采用」确认，不覆盖手写；批量生成后你抽检                                                                                                                                                                                                                       |
| 数据全在一个 JSON，写坏就完                      | 每次写前备份 + 提供导出 CSV/JSON + 前端 undo 栈                                                                                                                                                                                                                 |
| **公共仓库泄露 PAT / 标签 / 手动截图**             | 按 2.7 节做公开层/私有层分离；`.env.local`、`.backup/`、`private.local.json`、`*.bak`、私有贴图全部 gitignore；`build-public.mjs` 只产出脱敏快照（`tags` / `image_override` 强制清空、私有贴图路径清空）；开启 Secret scanning + Push protection。**v1.0 用户确认手写备注可公开**，已加入白名单随快照发布 |
| **私有库备份落后或覆盖新设备本地改动**           | 自动 push 用 debounce 合并写盘、失败只打日志不阻塞界面；pull 采用 `--ff-only` 且先把本地 `repos.json` 另存 `.bak`；设置页显示上次备份时间与 `pending_at`，可手动「立即备份」；`manifest.json` 带机器名与时间便于判断新旧 |
| **PAT 一旦 push 到公共仓库**                    | 视为已泄露，**第一步立即撤销/轮换**，不要靠删文件或重写历史补救；官方文档明确重写历史有旧 clone 回填、fork 残留等副作用                                                                                                                                                                                          |
| **Pages 站点误以为私有**                        | GitHub Free 的 Pages 只能来自公共仓库，且站点默认全网可访问；私有发布需要组织用 Enterprise Cloud。私有字段绝不进 Pages 发布目录                                                                                                                                                                       |

---

## 8. 已确认的决策（v0.3，2027-01-01 通过选项确认）

| # | 决策项 | 你的选择 | 对方案的影响 |
| --- | --- | --- | --- |
| 1 | 收藏口径 | **GitHub Stars**（v0.4 实测 **315 条**，不做虚拟列表；超过 1500 条再补） | 走 2.1 / 2.1.1 节的公开端点同步方案 |
| 2 | 同步凭证 | 原选「现在提供 PAT + 用户名」→ **v0.4 更正：无需 PAT** | 账号 `ruina3s` 已确认，公开端点无认证即可同步；PAT 降为可选，见 2.1.1 |
| 3 | 小类清单 | **先留空，界面里随时加** | `categories.json` 四个大类 `subs: []`，分类管理页必须做扎实 |
| 4 | 描述来源 | **两者都要** | 我离线批量生成 + 应用内一键生成；`description_ai` 独立字段不变 |
| 5 | 图片偏好 | **OG 卡优先 + 允许贴图** | 采用 2.6 三级降级，保留 `image_override` |
| 6 | 部署 / 同步 | **通过个人 GitHub 公共仓库托管及同步**，要求考虑保密性 | 采用 2.7 数据分层；界面方案不重做 |

**新增约束说清楚**：第 4 项「应用内一键生成」和「纯本地零后端」有冲突，别装作没矛盾。默认走**本地脚本调 LLM API、Key 放 `.env.local`**（界面上的按钮调本地开发服务的一个接口），Key 不进前端产物、不进仓库；若改走云端免密钥调用，等于引入云依赖，届时再单独确认。

### 8.1 上线记录（v0.7，2027-01-01）

**结论：已上传完成，代码与脱敏产物都在远程 `main` 分支上；认证走 GCM 弹窗 OAuth，token 未落任何文件。**

| 项 | 实测结果 |
| --- | --- |
| 远程 | `https://github.com/ruina3s/github-stars-manager`，Public，默认分支 `main`，此前为空仓库 |
| 首次提交 | `64a6c45`，661 个文件（315 张源图 + 315 张 Pages 图 + 31 个代码/文档/数据文件） |
| 认证 | 全局 `http.sslverify=false` 触发 GCM 的 TLS 警告；桌面弹出 "Connect to GitHub" 完成 OAuth，凭据进 Windows 凭据管理器。已在项目内 `git config --local http.sslVerify true` 覆盖并实测 `git ls-remote` 正常 |
| 保密核对 | 远程文件树 671 条目，`truncated: false`；`.env.local`、`data/private.local.json`、`data/repos.json`、`*.bak` 均不存在；`docs/data/repos.json` 为脱敏快照，`docs/.nojekyll` 存在 |
| Pages | `GET /repos/.../pages` 返回 **404（未启用）**，需手动开启 |
| v1.0 备份 | 私有库 `ruina3s/github-stars-manager-per` 已建（公开 API 返回 404 证实为私有），首次备份 315 条全量数据；本地写盘自动 push 已实测生效 |

**剩余待办**
1. **开 Pages**：仓库 Settings → Pages → Deploy from a branch → `main` / `docs` → Save，地址 `https://ruina3s.github.io/github-stars-manager/`。Pages 是静态只读快照，编辑与批量改分类仍在本地 `npm run dev`
2. 建议开启仓库 **Secret scanning + Push protection**（见 2.7 节）
3. 应用内 AI 描述通道确认：默认「本地脚本 + 自己的 Key」，要换就现在说

**日常发布流程**：本地改完分类/描述 → `npm run build && npm run build-public` → `git add docs data/categories.json && git commit && git push` → Pages 自动更新。`data/categories.json` 是本地应用读的分类体系文件，必须一起提交，否则新设备 clone 后分类体系是旧的（v1.0 更正了早期只 `git add docs` 的写法）。本地全量数据另有 4.5 节的自动备份，不需要手动发布。

---


## 9. 信息源汇总

- GitHub 标星 REST API 端点（列出已加星仓库、star+json 时间戳、304 响应、fine-grained token 需 `Starring: read`、公共资源可免认证）：<https://docs.github.com/zh/rest/activity/starring?apiVersion=2026-03-10> 、<https://docs.github.com/en/rest/activity/starring>
- GitHub 使用星标保存仓库（Stars 页搜索/排序/筛选、Lists 公开预览、只能建公开列表）：<https://docs.github.com/en/get-started/exploring-projects-on-github/saving-repositories-with-stars> 、<https://docs.github.com/zh/get-started/exploring-projects-on-github/saving-repositories-with-stars>
- REST API 分页、Link 头、5000/小时速率限制、条件请求：<https://docs.github.com/enterprise-server@2.22/rest/overview/resources-in-the-rest-api>
- `application/vnd.github.v3.star+json` 返回加星时间戳：<https://gist.github.com/Mattlk13/developer.github.com/blob/8df50e95e9e3a25054bbe31eda37cbe8f9f3681e/content/v3/activity/starring.md>
- GraphQL `openGraphImageUrl` 与社交预览图回退行为：<https://stackoverflow.com/questions/56691229/how-can-i-get-my-social-preview-image-link-of-my-github-repo-using-git-api>
- `opengraph.githubassets.com` 官方自动 OG 卡拼接规则：<https://www.volcengine.com/article/3342134>
- 社交预览图尺寸规格与 `usesCustomOpenGraphImage` 查询示例：<https://github.com/michidk/readme-skill/blob/main/skills/social-preview/SKILL.md>
- CSS Grid 自动放置与 `minmax()` 自适应卡片列、响应式三栏布局：<https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Realizing_common_layouts_using_grids>
- 媒体查询断点、`min-`/`max-width` 范围特性、`prefers-reduced-motion`：<https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Using_media_queries>
- GitHub 官方 Primer 色板（浅/深两套功能色 token、button-primary / button-default 各状态色）：<https://primer.style/foundations/color> 、<https://primer.style/product/primitives/color/>
- HTTP 缓存、`Cache-Control` 与 ETag 条件请求：<https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching>
- CSS 堆叠上下文与 z-index 覆盖顺序：<https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context>
- GitHub Pages 可用范围（Free 仅公共仓库、站点默认公开、私密发布需 Enterprise Cloud）：<https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/creating-a-github-pages-site> 、<https://docs.github.com/zh/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites>
- 仓库敏感数据处置（token 先撤销/轮换、历史重写的副作用）：<https://docs.github.com/zh/enterprise-server@3.23/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository>
- Git 凭据缓存（认证成功后凭据存 Windows 凭据管理器）：<https://docs.github.com/zh/enterprise-server@3.10/get-started/getting-started-with-git/caching-your-github-credentials-in-git>
- Fine-grained PAT 管理（最小仓库范围与最小权限）：<https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens>
- Node CLI 的 `NODE_EXTRA_CA_CERTS`（用额外证书扩展内置 CA）：<https://nodejs.org/api/cli.html#node_extra_ca_certsfile>
- curl TLS 证书校验（Windows 走 Schannel 系统原生 CA store、默认校验、勿用 `-k`）：<https://curl.se/docs/sslcerts.html>
- Vite `public` 目录（dev 时以根路径 `/` 提供、构建原样复制到 dist）：<https://vite.dev/guide/assets.html#the-public-directory>
- 私有仓库的可见性与创建：<https://docs.github.com/zh/repositories/creating-and-managing-repositories/creating-a-private-repository>
- `.gitignore` 忽略规则（被忽略的文件不会随 clone 下发）：<https://docs.github.com/zh/get-started/getting-started-with-git/ignoring-files>
- WorkBuddy 本地文件操作与代码开发能力：<https://www.workbuddy.cn/docs/workbuddy/Overview>

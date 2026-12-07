# Homepage 2.0：在线内容管理改造计划

- 状态：核心功能已实现，开发分支待真实服务联调
- 日期：2026-12-07
- 项目：`Jaxon1216/homepage`
- 正式站点：https://jiangxu.net

## 1. 目标与取舍

将 Homepage 从依赖 Git 提交发布内容的个人网站，升级为可在手机、iPad 和电脑上在线编辑、预览、发布的个人内容平台。管理后台同时预留仅本人可见的 OKR 管理模块，支持个人目标、进度跟踪和周期复盘。

优先级依次为：

1. 利用 AI 快速开发和迭代真实功能，降低日常内容更新成本。
2. 保留现有公开页面的视觉效果、SEO、访问性能和稳定性。
3. 控制资金、维护时间与架构复杂度，尽量利用托管服务免费额度。
4. 保持可测试、可追溯、可迁移的工程习惯。

不以学习运维或展示技术栈为目的重构现有网站。不为尚未出现的业务需求提前购买服务器。

## 2. 现状与技术决策

当前仓库使用 Next.js 16.1.6、React 19、TypeScript、Tailwind CSS，采用根目录 `app/`、`components/`、`lib/` 结构和 npm（保留 package-lock.json）。博客由 `lib/posts.ts` 从 `content/posts/*.md` 读取；文章发布依赖 GitHub 提交和 Vercel 部署。项目、友链位于 `lib/site-config.ts`，评论使用 Giscus，埋点使用 Umami 和 Vercel Analytics。

| 模块 | 决策 | 备注 |
| --- | --- | --- |
| 应用与部署 | Next.js 单仓 + Vercel | 保留现有 Git 集成；不拆 Express / Gin 服务 |
| 数据库 | Neon PostgreSQL | 托管数据库，优先同地域部署 |
| 数据访问 | Drizzle ORM + Zod | 版本化 SQL migration，服务端校验 |
| 身份认证 | Better Auth + GitHub OAuth | 仅允许指定 GitHub 账号，禁止公开注册 |
| 管理后台 | `/admin` | 复用现有组件和样式，移动端可用 |
| 编辑器 | CodeMirror（初始选择） | Markdown 源文与预览，按需加载 |
| 文件存储 | Vercel Blob（优先）或 Cloudflare R2（备用） | 新图片存公开对象存储，既有静态图片保留 |
| 缓存 | Next.js 缓存 / ISR | 公开内容缓存、发布按需失效 |
| CI / CD | GitHub Actions + Vercel Git 集成 | PR 验收后合并发布 |
| 暂缓 | VPS、Docker、Redis、pgvector、Worker、微服务 | 实际需求出现再评估 |

托管优先，按需自建。如果未来项目确实需要常驻进程、长时间后台任务、特殊运行环境，或托管成本持续偏高，可独立评估 VPS 或容器托管；不要求所有项目使用同一部署方式。

## 3. 版本范围

### P0：核心写作闭环

- [ ] 创建单管理员登录与会话管理，未授权访问和写入均被拒绝。
- [ ] 建立文章数据模型，迁移现有 Markdown（含草稿和元数据）。
- [ ] 在线新建、编辑、预览、保存草稿、发布、撤回文章。
- [ ] 支持 Markdown 现有能力，包括 GFM、代码高亮、目录、Mermaid、图片和折叠内容。
- [ ] 支持选择文件、粘贴图片及上传进度、失败反馈。新图片优先保存到当前环境的公开 Blob store，未配置 Blob 时可使用 R2。
- [ ] 支持手机、iPad、桌面编辑；避免编辑器在公开页面增加 JS 体积。
- [ ] 保证新文章上线后无需重新部署，原文章 URL、SEO 和评论关联保持不变。
- [ ] 接入开发、预览、生产的数据隔离、CI 和安全迁移流程。
- [ ] 完成数据备份、恢复演练和性能验收后发布。

### P1：内容管理与体验增强

- [ ] 项目、友链、书架等内容逐步在线管理；简历按实际更新频率决定是否迁移。
- [ ] 文章版本快照与回退，清楚区分草稿修改和已发布版本。
- [ ] Markdown 单篇与批量导入、导出 ZIP（包括 YAML frontmatter）。
- [ ] 根据真实写作体验优化移动端编辑、草稿自动保存、预览和上传。
- [ ] 新增私人 OKR 管理模块（周期、O、KR、进度记录、周/月复盘），复用已有鉴权和 PostgreSQL；详细计划见第 12 节。

### P2：按实际需求开发

- [ ] AI 写作辅助、博客 RAG 问答。
- [ ] 需要语义检索时再启用 pgvector，使用文章分块与独立向量记录，维度按实际模型选择。
- [ ] 长耗时任务、异步处理、缓存或独立服务在出现需求后评估，不提前扩展。

## 4. 数据模型与迁移

P0 初步模型（具体字段、约束、索引在实施时确定）：

| 实体 | 主要内容 |
| --- | --- |
| posts | 稳定 slug、标题、描述、标签、封面、状态、Markdown、阅读时长所需元数据、发布时间、更新时间 |
| assets | 对象 key、文件类型、大小、关联文章、创建时间 |
| Auth 表 | 由 Better Auth 管理用户、账号绑定、会话等 |

设计约束：

- 保留现有 slug、日期、描述、tags、cover（包括显式禁用封面）及 published/draft 语义。
- tags 继续使用现有白名单：大前端、agent、学生思维、服务端。
- 文章正文仍为标准 Markdown；已发布文章编辑保存为草稿时，不应意外覆盖公开版本。P0 可用独立草稿字段或版本记录，具体实现先确定。
- 公开查询只能返回已发布数据，后台预览使用独立鉴权路径，不进入共享 CDN 缓存。
- 导入脚本支持预检、重复运行和结果报告，严禁覆盖未经确认的线上编辑内容。
- 保留旧图片路径与当前文章文件，正式迁移验收并完成数据库备份之后，才考虑清理冗余内容；避免长期维持双写。
- 公开 Git 历史不是私人草稿存储。迁移后的私人内容不再提交公共仓库；历史已公开内容不会因迁移自动消失。

需要专项验证：

- `lib/posts.ts` 改为异步数据访问时，检查博客列表、详情和 layout 中依赖的位置。
- `app/blog/[slug]/page.tsx` 原有 `dynamicParams = false` 需按新路由策略调整，确保上线后创建的 slug 可访问。
- 沿用 `components/markdown/Markdown.tsx` 的渲染能力，但重新评估当前允许可信 HTML 的策略，在线输入必须经过适当的清理与安全校验。
- Giscus 的评论关联、站点 metadata、Umami 的文章路径识别、事件口径必须通过回归验证。

## 5. 访问性能与缓存

- 公开博客列表、文章详情优先采用可缓存的服务端渲染、静态化或 ISR；不要默认每个访客每次访问都查数据库。
- 仅共享缓存公开内容，管理员草稿、会话和个性化内容不得进入公开缓存。
- Next.js 16 采用一套明确且一致的缓存实现。根据实际版本与构建验证，选择对应的数据缓存 API，避免混用造成缓存失效遗漏。
- 列表和单篇文章分别使用稳定缓存 tag；发布、撤回或删除时同步处理列表、详情、相关 metadata 等依赖。
- Server Action 中按需使用 `updateTag(tag)` 处理需要立即一致的写入，`revalidateTag(tag, 'max')` 用于可短暂返回旧内容的场景；必要时结合 `revalidatePath`。首次访问或缓存未命中可能查询数据库，不能承诺永远零查询。
- Neon 与 Vercel Functions 尽量选择同一或相近地域；使用适合 Serverless 的连接方式。
- R2 公开图片使用稳定对象 key 和自定义域名，浏览器直传采用短时授权；不保存会过期的上传 URL。不批量迁移已有静态图片作为 P0 前置条件。

### 性能验收

改造前在现有线上版本记录首页、博客列表和典型详情页的 TTFB、LCP、CLS、JS 体积及缓存表现；Preview 和上线后以相同设备、网络条件及页面进行对照，分别记录冷请求、暖缓存请求并重复测量。目标是不引入持续的明显回归；若主指标出现明显劣化，先定位原因再合并/上线。后台操作速度单独测量，不与公开阅读性能混为一谈。

## 6. 目录与 AI 协作约定

沿用现有目录，不为引入数据库整体移动文件。

~~~text
app/
  admin/                  # 后台页面及布局
  blog/                   # 保留公开页面
  api/                    # 认证、必要的 HTTP 接口
components/
  admin/                  # 管理后台组件
  markdown/               # 现有 Markdown 渲染
lib/
  auth.ts                 # 身份认证与管理员检查
  db/                     # 数据库连接、schema
  services/               # 业务逻辑、数据查询与缓存
  validations/            # 输入校验
  analytics/              # 保留埋点
actions/                  # Server Actions
drizzle/                  # 版本化 SQL migrations
scripts/                  # 导入、备份等工具
tests/                    # 业务与回归测试
~~~

- 所有后台读取和写入均在服务端校验权限。写操作遵循「鉴权 → 校验 → 业务逻辑/持久化 → 缓存更新」，密钥与数据库客户端不进入浏览器 bundle。
- GitHub OAuth 按稳定的 provider account ID 放行指定管理员；可靠区分认证和授权，不依赖前端隐藏按钮或 Proxy 独立完成授权。
- R2 上传授权在服务端生成，限制类型和大小，使用最小权限及独立环境配置；私有备份不与公开图片共享访问策略。
- 明确数据所有权与输入边界，不重复实现数据库访问、鉴权或缓存逻辑。
- 让 AI 每次只完成一个有明确验收标准的功能，先检查现有代码再生成。保持既有 AGENTS.md 协作约定，不在本计划中覆盖其原有内容。

## 7. 开发与发布流程

| 环境 | 应用 | 数据 |
| --- | --- | --- |
| Local | npm run dev | Neon dev 分支或独立开发库 |
| Preview / CI | Vercel Preview / GitHub Actions | 独立测试库或预览分支，使用测试数据 |
| Production | Vercel Production | Neon 生产分支 |

数据库地址、认证密钥、R2 凭证按环境独立配置。开发或预览不得获得生产写权限；预览环境不直接复制含私人草稿等敏感信息的生产数据。生产 OAuth 回调地址和 Cookie 配置须与正式域名匹配。

~~~mermaid
flowchart LR
    A[本地功能分支] --> B[GitHub PR]
    B --> C[CI 检查与 Preview]
    C --> D[验收并合并]
    D --> E[迁移与正式部署]
~~~

CI 最小门禁：

- `npm ci`、`npm run lint`、`npx tsc --noEmit`、`npm run build`。
- 核心单测与已存在测试；覆盖管理员权限、文章状态和数据校验。
- Preview 验证真实编辑、上传、发布、撤回及原有博客页面。
- 通过 required checks 或等效发布门禁阻止未经验证的代码上线。

数据库迁移：

1. 修改 schema 后生成 SQL migration，与代码一起提交。
2. 在开发/测试数据库执行迁移并验证，生产数据库不执行任意 push/reset。
3. 生产迁移与 Vercel 部署需要明确顺序及门禁，不能假设 merge 自动保证迁移先于部署。优先使用向后兼容的迁移，必要时受控执行并完成后再正式发布。
4. 生产迁移失败时禁止继续上线；涉及删除字段或数据的迁移先备份、单独确认。应用回滚并不自动回滚数据库。
5. 记录本次版本、迁移版本、备份及回滚操作方式。

代码发布仍走 GitHub → Vercel；后台发布文章仅写数据库并更新缓存，不触发应用重新构建。

## 8. 开发顺序与验收门槛

| 阶段 | 工作 | 验收标准 |
| --- | --- | --- |
| 0：基线 | 确认功能范围、性能记录、环境方案、数据导入映射 | 现有页面和内容有可比较的基线 |
| 1：数据底座 | Neon、Drizzle、OAuth、迁移脚本、现有博客取数改造 | 测试库迁移完整；原文章 URL 和内容无回归 |
| 2：写作闭环 | 后台列表、编辑预览、草稿/发布/撤回、R2 图片 | 手机与电脑均可登录并发布新文章，不重新部署 |
| 3：稳定上线 | 缓存、权限、迁移门禁、CI、Preview、备份及恢复 | 性能对照可接受；测试通过；恢复与回滚方案可执行 |
| 4：体验增强 | 按 P1 优先级逐项实现，优先考虑私人 OKR | 各功能独立验收，不阻塞 P0；OKR 可在鉴权及数据库底座稳定后独立开发 |

P0 以 4–7 个专注开发日作为 AI 辅助下的初始目标，不作为固定承诺；若迁移、性能或移动端体验超预期，优先缩小 P1 范围，不跳过关键验收。

上线之前保留现有正式站点，先在 Preview 实现和验证完整功能；确认生产迁移和数据恢复方案后切换数据源。首次上线后观察日志、缓存指标、功能反馈和托管用量，再决定扩展。

## 9. 成本与长期维护

目标为尽量零新增固定月费，不承诺永久免费：

- 现有个人非商业 Vercel Hobby 继续使用，关注构建、函数、流量及图片处理额度。
- Neon 优先免费档，关注计算、存储、连接、流出流量与空闲唤醒延迟。
- R2 标准存储优先免费额度，关注容量和 API 操作次数；费用以实际账单及续费政策为准。
- 不提前购买 VPS；仅在业务需求或实际账单证明有必要时评估。
- AI 模型 API 在进入 P2 或其他项目实际调用时单独设置预算。

数据保护包括标准 Markdown 内容导出，以及独立的 PostgreSQL 数据备份。私有定期备份应限制访问并实际验证恢复；不能将内容 ZIP 当成整个数据库的备份，也不能依赖 Vercel 应用回滚恢复业务数据。

## 10. 官方参考

- [Next.js 缓存重新验证（ISR）](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
- [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- [Next.js updateTag](https://nextjs.org/docs/app/api-reference/functions/updateTag)
- [Next.js generateStaticParams](https://nextjs.org/docs/app/api-reference/functions/generate-static-params)
- [Vercel 部署环境](https://vercel.com/docs/deployments/environments)
- [Vercel Functions 地域配置](https://vercel.com/docs/functions/configuring-functions/region)
- [Neon 文档](https://neon.com/docs)
- [Drizzle ORM 文档](https://orm.drizzle.team/docs/overview)
- [Better Auth 文档](https://www.better-auth.com/docs/introduction)
- [Cloudflare R2 预签名 URL](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- [Cloudflare R2 计费说明](https://developers.cloudflare.com/r2/pricing/)

## 11. 实施记录

### 2026-12-07：第一阶段数据底座（本地）

- [x] 添加 Drizzle + Neon 数据访问基础和首个 SQL migration。
- [x] 文章以独立 draft / published JSON 快照存储，公开数据访问仅选择 published。
- [x] 保留原 Markdown 数据源，使用 `CMS_ENABLED=true` 显式选择数据库。
- [x] 新增导入预检和非覆盖式迁移脚本。首次预检识别 19 篇文章（15 篇已发布、4 篇草稿），没有写入数据库。
- [x] 迁移读取、草稿不可见性和路径边界测试；现有测试通过。
- [ ] Neon 测试数据库执行 migration、导入并核对内容。
- [ ] Better Auth、后台编辑器、发布写入、R2、完整上线验收。

本地运行仍默认使用 Markdown，不需云服务账号。导入脚本使用 Node.js 24（原生 TypeScript 类型擦除）。真实数据库联调前，应由项目所有者创建独立开发数据库，并通过环境变量配置连接凭据。不要将真实密钥提交到 Git。

- `npm run cms:import`：仅预检，输出文章数量、状态与 slug。
- `npm run cms:import -- --apply`：仅在显式配置 `CMS_IMPORT_DATABASE_URL` 并完成目标数据库迁移后运行；已有 slug 不覆盖。
- `npm run db:generate`：生成版本化迁移。
- `npm test`：执行现有和新增单元测试。

本阶段不部署、不修改生产数据库。下一阶段先完善认证和权限，再引入后台写操作。文章动态路由暂保留原配置，待发布链路实现时一起验证新增 slug、撤回、404 HTTP 状态与 noindex，避免影响现有 SEO。

验证结果：33 项单元测试通过，TypeScript 无错误，ESLint 无错误（既有 `lib/utils.ts` 未使用导入警告 1 项）。本地开发服务验证博客列表、已发布文章 HTTP 200，草稿与不存在的 slug HTTP 404。正式构建因执行环境无法获取 Google Fonts 未通过；使用模拟字体的额外构建尝试亦未成功，暂不宣称生产构建已验证。真实 Neon 查询及迁移尚未执行。


## 12. 私人 OKR 管理模块（P1，独立迭代）

### 12.1 使用场景与范围

用于个人学习与生活管理，而非面向公众的展示功能。围绕月度、季度目标设定 Objective（O），使用可验证的 Key Result（KR）衡量结果，每周更新进度并定期复盘。第一版先支持单管理员，目标与复盘默认私有。

适用方向：后端学习、作品集、英语、健康、阅历等；分类可自定义，不将个人目标内容写死在代码中。示例：O「提升 Go 后端实战能力」，KR「独立完成并验证 1 个 REST API 项目」。实际目标及目标值由管理员自行填写。

- [ ] 按一个或多个连续自然月创建周期，支持编辑、关闭、归档和查看历史。
- [ ] 创建 Objective，设置分类、描述、所属周期和状态。目标默认沿用周期，也可在周期内单独选择连续月份。
- [ ] 为 Objective 添加多个 KR，支持数值型、完成型，定义衡量口径、单位、起始值、目标值和截止日。
- [ ] 通过 check-in 更新 KR 当前值，记录时间与成果证据、阻塞或下一步；保留历史，不覆盖旧记录。
- [ ] 展示当前周期总览、每个 O 和 KR 的进度、最近更新、截止日期与逾期提示。
- [ ] 每周复盘与周期总结：完成情况、偏差原因、下周动作、待调整目标；支持历史回顾。
- [ ] 手机端可快速更新 KR 和进行简单复盘；桌面/iPad 便于编辑整个周期。
- [ ] 导出 OKR 和 check-in 数据为 JSON（可选 Markdown/CSV），便于备份或后续迁移。

第一版不做多人协同、复杂 RBAC、团队审批、甘特图、独立任务管理、提醒推送、与第三方笔记/日历/健身平台自动同步。以后确有需求再考虑 AI 复盘或自动化提醒；AI 只能辅助总结，不自动修改目标或虚构进度。公开展示不是本次需求，若未来增加公开分享，须单独设计显式发布及字段筛选。

### 12.2 技术栈与依赖

直接复用 Homepage CMS 的 Next.js、TypeScript、Tailwind、Drizzle、Neon、Better Auth、Zod，不创建独立后端、数据库实例、服务器或存储服务。

| 组件或依赖 | 决策 | 用途 |
| --- | --- | --- |
| Next.js / React / Tailwind | 复用 | 页面、交互、表单、响应式布局、进度条 |
| Neon + Drizzle | 复用 | 目标、KR、进度历史、复盘及版本化 SQL migration |
| Better Auth | 复用 CMS 鉴权（尚待实现） | 仅管理员访问 |
| Zod | 复用 CMS 参数校验（尚待引入） | 数值、日期、关联关系及服务端输入校验 |
| React 内置 state / Server Actions | 复用 | 表单、数据写入、更新反馈 |
| 日期处理 | 原生 Date / Intl 与 PostgreSQL date | 周期边界、时区与截止日期 |
| Framer Motion / React Icons | 已有，可选复用 | 轻量交互和图标，不新增必需依赖 |
| 图表库（如 Recharts） | 暂缓 | 只有历史趋势图成为实际需求时再引入 |
| React Hook Form / 拖拽库 | 暂缓 | 第一版采用普通表单和明确排序控件 |

第一版不必增加任何 OKR 专属 npm 依赖；也不需要 Redis、R2、pgvector 或外部模型 API。R2 仍用于 CMS 图片，OKR 第一版的成果证据使用文本或链接。使用现有 GitHub Actions / Vercel Preview 开发与验收，预期无新增固定基础设施月费；实际 Neon、Vercel 用量仍需关注免费额度。

### 12.3 数据模型（初稿）

在同一 PostgreSQL 数据库中增加独立的 OKR 表，通过 Drizzle migration 管理；不改变文章表结构。具体字段名及约束在开工时确定。

| 表名 | 核心字段与含义 |
| --- | --- |
| okr_cycles | id、owner_id、title、period_type（month/quarter/multi_month）、start_date、end_date、status、created_at |
| okr_objectives | id、cycle_id、title、category、description、status、start_date、end_date、created_at |
| okr_key_results | id、objective_id、title、metric_type（number/boolean）、direction（increase/decrease，数值型）、unit、baseline_value、target_value、current_value / completed、due_date、sort_order |
| okr_check_ins | id、key_result_id、recorded_at、value / completed、note、evidence_url（可选） |
| okr_reviews | id、cycle_id、period_start、period_end、summary、blockers、next_actions、created_at、updated_at |

- 通过外键关联周期、O 和 KR，写入时验证管理员归属。目标的起止日期都为空时沿用所属周期。自选月份时取月初到月末，KR 截止日必须落在目标的有效范围内。
- 进度记录与当前值应保持一致；在同一原子写入中添加 check-in 并更新状态，失败不得只写入一半。
- 保留历史 check-in 的实际值与时间，后续修改指标定义不得静默篡改旧进度。变更核心衡量口径时记录变更原因，必要时新建 KR。
- 归档优先于删除。删除有下属记录的周期或 O 时明确影响范围并确认；默认不自动硬删除历史。
- 日期区间按管理员配置的时区（初始 Asia/Shanghai）和日历日期处理，时间戳统一保存带时区的数据库类型；避免 UTC 与本地日期混淆。

### 12.4 进度与状态规则

KR 的进度应来自实际填报的结果，而不是日历流逝或 AI 推测。

- 数值型：完成比例 = (当前值 - 起始值) / (目标值 - 起始值)，兼容增长与下降指标；起始值等于目标值时禁止使用数值型，改为完成型。数据库保留原始值，UI 进度限制在 0%–100%，超过目标仍可展示真实完成值。
- 完成型：未完成为 0%，完成为 100%。阶段性较复杂的任务可拆为多个可验证 KR，暂不新增里程碑子表。
- Objective 进度为其有效 KR 进度的等权平均；没有 KR 时显示「未设置」，而不是自动判为零分。周期总览可展示各 O 的进度，若提供总体进度，应说明按 O 等权聚合，避免 KR 数量较多的 O 获得隐性高权重。
- 健康状态（正常 / 需关注 / 受阻）由本人显式维护；日期到期但未达成显示逾期，不自动判定目标失败。目标关闭、归档与进度计算分开。
- 周复盘建议主动对齐「本周发生了什么、哪些 KR 偏离目标、下周 1–3 个行动」；月/季度结束后保留完成与未完成的真实结果。

### 12.5 页面与工程边界

在管理后台新增 OKR 导航入口，使用独立路由和业务模块。

~~~text
app/admin/okr/                     # 周期总览及历史周期
app/admin/okr/[cycleId]/           # 周期详情、O / KR 编辑、复盘
components/admin/okr/              # 目标卡片、表单、进度视图
lib/services/okr.ts                # 私人数据访问和业务操作
lib/validations/okr.ts             # 验证 schema
actions/okr.ts                     # 创建、编辑、check-in、归档、复盘
drizzle/                           # OKR 专属版本化迁移
tests/                             # 进度计算、权限、数据与功能回归
~~~

OKR 是本人私人数据：所有读取、写入、导出均在服务端鉴权；不加入公开站点导航、sitemap、公开搜索、公共 ISR/tag 缓存或访客端 JS。禁止将目标正文、复盘、证据链接等敏感内容发送到 Umami/Vercel Analytics 或不必要的日志；Preview 使用虚构测试数据。私有页面响应不得被共享 CDN 缓存，robots/noindex 仅为补充措施而非鉴权。

### 12.6 实施顺序与验收

| 阶段 | 工作 | 验收条件 |
| --- | --- | --- |
| OKR-0 | 确认最小字段、导航和移动端交互 | 能清晰区分周期、O、KR、check-in、review |
| OKR-1 | 表结构、migration、鉴权、CRUD | 目标及 KR 仅本人可读写，跨关联校验正确 |
| OKR-2 | 周期总览、详情、进度记录 | 数值/完成型计算正确，历史更新可追溯，移动端可操作 |
| OKR-3 | 周复盘、周期总结、归档、导出 | 可回顾历史，导出数据可核对且不暴露私人信息 |
| OKR-4 | 测试、Preview、正式发布 | 功能/权限/性能回归验收通过，不影响公开博客 |

依赖前置：Neon 数据底座和 Better Auth 权限链路稳定后，即可独立实现 OKR；不必等待 R2 图床或 CMS 的全部 P1/P2 功能。作为 P1 中优先考虑的实际使用功能，避免扩大博客 P0 发布范围。第一版以 1–3 个专注开发日作为粗略估计，视鉴权、测试和移动端优化情况调整。

验收测试覆盖：正确计算增减指标、完成型、零 KR、超目标、无效目标值；记录 check-in 历史、归档、周期日期边界、无权限读取/写入/导出、刷新后数据一致、移动端操作以及公开页面不能浏览到私人 OKR。

### 12.7 OKR 模块复用方式决策

首选 **同仓内自研独立业务模块（模块化单体）**。OKR 使用独立路由、组件、验证器、服务及数据库表，但和 Homepage 共享 Next.js 部署、管理员登录及 PostgreSQL。使用 PostgreSQL 标准数据及 JSON 导出保持迁移能力。

| 选项 | 适用情形 | 本项目取舍 |
| --- | --- | --- |
| 同仓模块 | 单人使用、与管理后台集成、快速调整交互 | 当前选择；无需额外发布 npm 包、额外鉴权或部署 |
| 独立 npm package / workspace 包 | 已有两个以上应用真实复用同一组组件或业务规则 | 暂缓；先保留纯进度计算与验证逻辑的清晰边界，待复用成立再提取 |
| 独立 OKR Web 服务 | 多人协作、独立发布节奏、多个客户端 | 暂缓；增加应用部署、API、登录和数据同步成本 |
| 第三方现成 OKR 工具 | 只追求立即可用、不要求集成或自定义 | 可作为替代；若将来更换，应考虑隐私、功能适配、数据导出及使用成本 |

不将本项目扩展为通用 OKR 开源平台，也不自行发布和维护额外包。当前先满足实际个人使用需求；图表、日期和表单采用已有基础能力，仅在确有必要时引入成熟的小型依赖。

## 13. 第二阶段实施记录

状态：核心 CMS 与私人 OKR、站点内容管理代码已实现，尚未接入线上密钥或正式发布。

- 文章后台：草稿与公开版本隔离，新建、编辑、发布、撤回、仅从未发布且无历史的草稿可确认删除；在线 Markdown 轻量预览和已保存草稿完整预览；发布快照回退、批量 Markdown 导入与 ZIP 导出。
- R2：授权签名、直接上传、文件确认与元数据；真实上传、CORS、移动端粘贴体验尚待联调。
- 鉴权：Better Auth GitHub OAuth，单管理员 provider account ID 白名单，所有后台读写及导出服务端校验。真实 OAuth 登录尚未验证。
- OKR：同仓独立模块，支持自选连续月份的周期和目标、数值及完成型 KR、Check-in、进度计算、历史、复盘、归档、JSON 导出。
- 项目、友链和书架：在线表单与公开数据源；简历管理按原计划暂缓，自动保存及其他体验增强以实际使用反馈决定。
- 工程：两份版本化 SQL migration、显式目标的事务化迁移脚本、数据库备份脚本、GitHub Actions CI、生产 HTTP smoke 测试。
- 37 项测试通过；包含嵌入式 PostgreSQL（PGlite）迁移和原子发布/Check-in 权限条件验证、输入校验和 Markdown 清理测试。TypeScript 通过，ESLint 无错误（既有警告 1 项）。
- 使用测试字体的 Next.js 生产构建通过；生产模式本地 HTTP smoke 验证公开页面 200、草稿和未知文章 404、未登录管理页重定向及私有 API 拒绝访问。真实字体、真实 Neon、OAuth、R2及登录后浏览器端到端、线上性能/备份恢复验收仍待完成。
- 原本的 Markdown 数据源仍是默认。开发成果通过独立分支 `feat/homepage-cms` 交付；不合并 main、不修改生产数据或 Vercel 正式站点。暂缓 P2 AI 功能与额外基础设施。

上线配置及验收见 [Homepage CMS 接入和上线手册](./homepage-cms-setup.md)。

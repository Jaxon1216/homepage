# 私人 OKR 环境配置与验收

## 本地运行和文章发布

用 Node.js 24 执行 `npm ci`、`npm run dev`，打开 [本地首页](http://localhost:3000)。仅开发博客时可使用默认的 `CMS_ENABLED=false`。首页、博客、友链及书架都读取仓库文件。

在 `content/posts/` 下新增或修改 `.md` 文件，按同类文章填写 frontmatter。`status: published` 的文章会出现在博客列表，`status: draft` 或缺省状态的文章不对访客开放。插图可放在 `public/images/`，在正文用 `![描述](/images/文件名.png)` 引用。提交到分支后先看 Vercel Preview，正式分支完成部署后，文章才会在正式站更新。已有文章沿用原文件名即可保留原链接。

## 配置私人 OKR

从 `.env.example` 取需要的字段写入本机忽略的 `.env.local`。在 Vercel 项目设置中单独配置 Preview 和 Production。Preview 做 OAuth 测试时使用固定的分支别名，浏览器访问、应用基址和回调地址都使用同一个 HTTPS 域名。

| 运行时变量 | 填写内容 |
| --- | --- |
| `CMS_ENABLED` | 数据库与 OAuth 就绪后设为 `true`。沿用这个变量名以兼容已有部署，它只控制私人后台 |
| `DATABASE_URL` | 本环境的 Neon PostgreSQL 连接串，运行时账号能读写鉴权表和 OKR 表 |
| `BETTER_AUTH_URL` | 用户实际访问的应用基址，例如本地的 `http://localhost:3000` |
| `BETTER_AUTH_SECRET` | 为本环境独立生成的高熵密钥，长度至少 32 字符 |
| `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` | 对应环境的 GitHub OAuth App 凭据 |
| `ADMIN_GITHUB_ID` | 允许使用私人 OKR 的 GitHub 用户数字 ID |

在 GitHub Developer Settings 创建对应环境的 OAuth App。Homepage URL 填应用基址，Authorization callback URL 在基址后加 `/api/auth/callback/github`。例如，本机默认端口的回调是 `http://localhost:3000/api/auth/callback/github`。本地、Preview 和正式环境各自使用独立凭据及数据库。密钥只放在环境配置里。

### 创建或升级数据库

1. 为当前环境准备专用数据库。Preview 可用空库和测试身份验证完整流程。已有私人目标的环境要保留原库和数据。
2. 在执行迁移的机器上准备 `CMS_MIGRATE_DATABASE_URL`，指向同一个目标库，使用有建表、修改表和建触发器权限的账号。日常应用连接使用权限较小的 `DATABASE_URL`。
3. 运行 `npm run db:migrate` 查看仓库内的迁移版本。此命令不连接数据库。另行核对管理连接与应用连接的目标库，然后执行 `npm run db:migrate -- --apply`。迁移程序会校验已执行版本的时间和哈希，每个新版本与对应的迁移记录在同一事务内提交。
4. 启用私人后台后重启本地服务。更改 Vercel Preview 环境变量后重新部署对应分支。打开 `/admin/login`，用指定 GitHub 账号登录后进入 `/admin/okr`。

历史迁移会创建曾用于文章、图片和站点内容的表。保留这些迁移文件和现有数据，无需向新库导入仓库文章，也无需配置 R2 或 Blob。`0004_standalone_okr` 给旧分组目标补齐所有者，保留周期、O、KR 的关联和已有日期。

如果旧后台里有想继续公开的文章或改稿，切换前将相应版本保存为 `content/posts/<原 slug>.md`。把需要随仓库发布的插图放进 `public/images/`，更新正文引用，并在 Preview 核对原文章地址。

## 环境验收

先在无云凭据的环境执行自动化检查。`test:smoke` 使用上一步的构建产物。

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
npm run test:smoke
```

在配置好测试数据库和 OAuth 的 Preview 上，按下面的顺序操作。

1. 匿名打开首页、`/blog` 和一篇已发布文章，确认正文与仓库一致，草稿和未知 slug 返回 404。打开 `/admin/okr` 应转到登录页，匿名访问 `/api/admin/okr/export` 应返回 401。访问旧文章后台 `/admin/posts`、站点编辑页 `/admin/content` 以及上传接口 `/api/admin/assets` 应返回 404。
2. 管理员登录后进入「我的 OKR」，点「新建 OKR」，选起止月份，一次填写一个数值型和一个完成型 KR。保存后返回列表，确认两个 KR 的顺序。打卡并刷新，核对当前值、打卡备注和历史。
3. 编辑独立目标的月份，确认可跨月扩展。尝试将结束月提前到已有 KR 截止日之前，确认保存被拒绝。查看旧周期下的 O，核对原分组及有效日期。找一个测试周期填写复盘，然后导出 JSON，核对独立目标、分组和打卡记录。
4. 在窄屏或手机上完成一次打卡，确认按钮、月份选择与结果反馈均可用。登出后再次访问刚才的详情和导出链接，确认读不到私人内容。

## 备份与正式部署

OKR 页的 JSON 导出便于管理员查阅和迁移自己的记录。要备份整个数据库，在有 PostgreSQL 客户端的环境设置 `CMS_BACKUP_DATABASE_URL`，运行 `bash scripts/backup-db.sh`。脚本将 `pg_dump` 自定义格式备份写入忽略的 `backups/` 目录。用 `pg_restore` 恢复到独立空测试库，核对身份、目标、KR、打卡及周期复盘。

正式部署前核对生产数据库、OAuth 回调和应用基址，备份后执行该版本所需的兼容迁移。迁移和 Preview 验收通过后，按项目原有 Git 流程发布。应用版本回滚后数据库仍保留已执行的迁移。完整功能范围见[开发计划](./homepage-cms-plan.md)。

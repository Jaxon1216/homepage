# Homepage CMS 接入与上线手册

当前代码可在不开通任何云服务的情况下运行原 Markdown 网站；真实 CMS 需完成以下配置后验收。请勿将任何密钥、私人 OKR 或数据库备份提交到公开仓库。

## 1. 本地和 CI

使用 Node.js 24。

- `npm ci`
- `npm test`
- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`
- `npm run test:smoke`

`CMS_ENABLED=false` 为默认模式。此时公开页面仍读原 Markdown/配置文件，后台拒绝登录并显示未配置提示。

CI 工作流在无密钥模式检查代码和公开页面。GitHub 的保护规则需另外配置 required checks；Vercel Git 生产发布与生产数据库 migration 必须人工明确协调，不应直接合并未经验证的不兼容 schema 变更。

## 2. Neon 独立开发环境

创建独立开发数据库或开发分支，复制 `.env.example` 的字段到忽略的 `.env.local`（已有文件则保留原配置，手动补充）。运行环境连接使用 DATABASE_URL；迁移和导入另设 CMS_MIGRATE_DATABASE_URL、CMS_IMPORT_DATABASE_URL，防止误操作运行中的数据库。

确认三个目标指向同一开发数据库后：

1. `npm run db:migrate`（预检）
2. `npm run db:migrate -- --apply`（显式确认目标后执行）
3. `npm run cms:import`（预检仓库文章与状态）
4. `npm run cms:import -- --apply`（已有 slug 不覆盖）

迁移和导入完成后核对文章数量、草稿状态、原有 slug。不要在未迁移/导入的正式部署上设 CMS_ENABLED=true。

## 3. GitHub OAuth

在 GitHub Developer Settings 创建 OAuth App；开发、Preview、正式环境使用隔离凭据和固定回调地址。回调路径为 `/api/auth/callback/github`，例如本地 `http://localhost:3000/api/auth/callback/github`。配置：

- BETTER_AUTH_URL：本环境应用的准确基址。
- BETTER_AUTH_SECRET：至少 32 字符的高熵随机值，服务端保存。
- GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET：对应环境 OAuth App 的凭据。
- ADMIN_GITHUB_ID：允许登录的 GitHub 稳定数字用户 ID（不是用户名）。
- CMS_ENABLED=true：数据库和鉴权配置就绪后才启用。

确认 `/admin/login` 能登录指定账号，其他账号被拒绝。验证登出后的后台页面、文章/OKR 导出、写入和上传接口均无权限。Preview 如需 OAuth 联调，应选择稳定的预览域名并配置对应回调，不能用正式数据库与正式 OAuth 密钥。

## 4. Cloudflare R2（图片上传独立于 OKR）

创建图片 Bucket，设置对应环境的 R2_ACCOUNT_ID、R2_ACCESS_KEY_ID、R2_SECRET_ACCESS_KEY、R2_BUCKET、R2_PUBLIC_URL。密钥只允许服务端通过签名访问所需 Bucket；公开读取使用 HTTPS 图片域名。浏览器直传需配置允许当前应用准确 Origin 的 CORS（PUT、必要的请求头）；测试真实图片上传、读取、失败反馈、手机粘贴。

图片 Bucket 是公开读取资源，不适合私人资料；数据库备份不要存放在公开图片 Bucket。

## 5. Preview 与正式验收

- 文章：已有内容一致、草稿不可见、发布新 slug 不用重新部署、撤回返回 404、旧 slug 与评论关联保留；测试两设备并发编辑、历史版本恢复及导入导出。
- OKR：创建周期、O、数值/完成型 KR、Check-in、复盘、归档和导出；确认私有内容不进入公共缓存和分析系统。
- 内容：项目、友链、书架变更发布后可被访客看到，原有页面样式、站点统计功能保持。
- 性能：真实字体和原网站基线对照，检查移动端、冷暖缓存及关键指标。
- 数据：完成真实数据库备份与独立测试库恢复演练。确认无误后按环境设置正式变量、在合并发布前执行兼容生产迁移并导入；失败即停止。

本地备份脚本：先安装 PostgreSQL 客户端，显式设置 CMS_BACKUP_DATABASE_URL（不要将凭据写入命令历史或 Git），执行 `bash scripts/backup-db.sh`。产物默认放在忽略的 `backups/` 目录，权限受限。用 pg_restore 恢复到专门创建的空测试数据库，核对文章、OKR、站点内容及账户，勿覆盖正式库。

完整上线必须通过真实账号和服务联调；本地模拟字体构建及匿名 HTTP smoke 不能代替线上验收。

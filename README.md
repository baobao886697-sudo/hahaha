# TPS Helper Backend v7.5.0

TPS Search Helper Pro 后端服务 - 集成 Scrape.do 代理功能

## 功能特性

### 原有功能（来自 v7.4.x）
- ✅ 用户认证系统（登录、注册、Token 验证）
- ✅ 100 积分阈值安全机制
- ✅ 团队（线路）管理系统
- ✅ 积分扣除和统计
- ✅ 管理员后台
- ✅ 版本控制

### 新增功能（v7.5.0）
- ✅ **Scrape.do 代理集成** - 绕过地理限制和反爬虫保护
- ✅ **姓名搜索 API** - 通过代理搜索 TruePeopleSearch
- ✅ **电话搜索 API** - 通过代理反查电话号码
- ✅ **详情提取 API** - 获取个人详情页信息
- ✅ **批量处理 API** - 批量获取多个详情页

## API 端点

### 认证相关
- `POST /api/auth?action=register` - 用户注册
- `POST /api/auth?action=login` - 用户登录
- `POST /api/auth?action=verify` - 验证 Token
- `POST /api/auth?action=check` - 检查用户状态

### 积分相关
- `POST /api/export?action=deduct` - 扣除积分（提取标签）
- `POST /api/export?action=report` - 报告导出（导出 CSV）

### Scrape.do 代理（新增）
- `POST /api/scrape?action=search&token=xxx` - 姓名搜索
- `POST /api/scrape?action=searchPhone&token=xxx` - 电话搜索
- `POST /api/scrape?action=detail&token=xxx` - 获取详情
- `POST /api/scrape?action=batch&token=xxx` - 批量获取

### 管理相关
- `GET/POST /api/admin?action=xxx` - 管理员操作
- `GET /api/version-check?v=xxx` - 版本检查
- `GET /api/status` - 服务状态

## 部署指南

### 1. 环境变量

在 Vercel 中配置以下环境变量：

| 变量名 | 说明 | 示例 |
|--------|------|------|
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST URL | `https://xxx.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST Token | `AXxx...` |
| `SCRAPEDO_API_TOKEN` | Scrape.do API Token | `c89c43afa...` |

### 2. 部署步骤

1. 将代码上传到 GitHub 仓库
2. 在 Vercel 导入仓库
3. 配置环境变量
4. 部署

### 3. 初始化管理员

在 Upstash Console 的 CLI 中执行：

```
HSET user:admin username admin password YOUR_PASSWORD role admin credits 999999 status active enabled true adminForceGuest false personalQuota 999999 exportCount 0 expireAt 0 line "" maxDevices 1 currentToken "" tokenCreatedAt 0 lastActiveAt 0 createdAt 1704067200000
SADD users admin
```

### 4. 验证部署

访问 `https://your-project.vercel.app/api/status`

## 文件结构

```
TPS_Backend_Fixed/
├── api/
│   ├── _db.js              # 数据库连接（Upstash Redis）
│   ├── auth.js             # 认证 API
│   ├── export.js           # 积分扣除 API
│   ├── scrape.js           # Scrape.do 代理 API（新增）
│   ├── admin.js            # 管理员 API
│   ├── status.js           # 状态检查 API
│   ├── version-check.js    # 版本检查 API
│   └── utils/
│       ├── helpers.js      # 辅助函数
│       └── scrapedo.js     # Scrape.do 集成模块（新增）
├── public/
│   ├── admin.html          # 管理后台页面
│   └── images/
├── package.json
├── vercel.json
└── README.md
```

## 版本历史

### v7.5.0 (2025-01-03)
- 修复模块语法不一致问题（统一使用 CommonJS）
- 新增 Scrape.do 代理集成
- 新增 `/api/scrape` 端点
- 与 v7.4.x 认证系统完全兼容

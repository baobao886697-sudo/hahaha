# Changelog

## v7.16.4 (2025-01-04)

### 紧急修复：Scrape.do Pro Plan 兼容性

### 问题原因
升级 Scrape.do Pro Plan ($99/月) 后，API 返回错误：
```
"Super Proxy is not included in your plan."
```

Pro Plan 不包含 Super Proxy 功能，但代码中使用了 `super=true` 参数。

### 修复内容
- 移除 `api/utils/scrapedo.js` 中的 `super=true` 参数
- API 调用从 `&super=true&geoCode=us` 改为 `&geoCode=us`

### 修改的文件
- `api/utils/scrapedo.js` - 第 43 行

---

## v7.16.0 (2025-01-04)

### 重大更新：跨页并发搜索
针对 Scrape.do Pro Plan (15 并发) 全面优化，实现真正的跨页并发搜索。

### 新增功能
- ⚡ **跨页并发搜索** - 同时搜索 2 页，收集约 20 个详情页 URL 后批量处理
- ⚡ **批量详情获取** - 每批 15 个并发请求，匹配 Pro Plan 限制
- ⚡ **智能批次处理** - 收集足够数据后立即处理，减少等待时间

### 配置变更

| 配置项 | v7.15.x | v7.16.0 |
|--------|---------|---------|
| 并发搜索页数 | 1 | 2 |
| 详情页并发数 | 10-20 | 15 |
| 每批处理数量 | 10-20 | 15 |

### 修改的文件
- `api/scrape.js` - handleBatch 并发限制调整为 15
- `api/utils/scrapedo.js` - CONFIG.CONCURRENCY 和 BATCH_SIZE 调整为 15

### 配套插件版本
- TPS Helper v7.16.0 - 跨页并发版

### 工作流程
```
搜索 "John Smith"
    ↓
⚡ 并发搜索第 1, 2 页（2 个请求同时发出）
    ↓
收集约 20 个人员详情页 URL
    ↓
⚡ 批量获取详情（每批 15 个并发）
    ↓
继续搜索第 3, 4 页...
```

---

## v7.15.9 (2025-01-04)

### 性能优化
- ⚡ **并发数提高到 20** - 从 10 提高到 20，提升批量处理速度
- ⚡ **请求超时调整** - 从 12s 调整到 15s，减少超时失败
- ⚡ **批量处理优化** - BATCH_SIZE 从 10 提高到 20

---

## v7.5.0 (2025-01-03)

### 新增功能
- ✅ **Scrape.do 代理集成** - 绕过地理限制和反爬虫保护
- ✅ **姓名搜索 API** (`/api/scrape?action=search`) - 通过代理搜索 TruePeopleSearch
- ✅ **电话搜索 API** (`/api/scrape?action=searchPhone`) - 通过代理反查电话号码
- ✅ **详情提取 API** (`/api/scrape?action=detail`) - 获取个人详情页信息
- ✅ **批量处理 API** (`/api/scrape?action=batch`) - 批量获取多个详情页

### 修复
- 🔧 修复模块语法不一致问题（统一使用 CommonJS）
- 🔧 修复 Scrape.do API URL 格式
- 🔧 修复电话搜索 URL 端点（使用 /resultphone）

### 技术改进
- 📦 所有 API 文件统一使用 CommonJS 语法
- 📦 与 v7.4.x 认证系统完全兼容
- 📦 添加详细的日志输出便于调试

---

## v7.4.3

### 修复
- 修复 userUsedCount 字段缺失问题

---

## v7.4.2

### 新增
- 添加时间模式使用量统计
- 添加号码总提取数统计

---

## v7.4.1

### 重要更新
- 恢复 100 积分阈值机制
- 积分 < 100 自动变为访客模式
- 登录/验证时检查阈值并返回状态

---

## v7.4.0

### 新增
- 团队（线路）管理系统
- 管理员后台
- 版本控制

---

## v7.0.0

### 初始版本
- 用户认证系统（登录、注册、Token 验证）
- 积分扣除和统计
- Upstash Redis 数据存储

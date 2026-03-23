# AI 热点监控工具技术方案

## 1. 方案概览

项目采用前后端分离架构。

1. 前端负责关键词管理、热点展示、趋势图、实时状态和通知订阅。
2. 后端负责调度抓取、数据归一化、去重聚合、AI 识别、通知分发和数据持久化。
3. SQLite 负责本地持久化，适合第一版快速落地。
4. OpenRouter 负责统一调用大模型做热点研判。
5. WebSocket 与 Web Push 负责实时通知。

## 2. 技术选型

### 2.1 前端

1. React 19。
2. Vite 7。
3. Tailwind CSS 4。
4. 原生 WebSocket 客户端。
5. Service Worker + Push API。

### 2.2 后端

1. Node.js 24 运行时。
2. Express 5。
3. better-sqlite3 作为 SQLite 驱动。
4. web-push 用于浏览器推送。
5. nodemailer 用于 SMTP 邮件发送。

## 3. 系统架构

```text
React Web
  -> REST API
  -> WebSocket

Express Server
  -> Source Connectors
     -> twitterapi.io
     -> Bing / 搜索页面抓取
     -> Hacker News
     -> GitHub / arXiv / B 站 / 搜狗
  -> Dedup + Scoring Pipeline
  -> OpenRouter AI Analyzer
  -> Notification Dispatcher
     -> WebSocket
     -> Web Push
     -> SMTP Mail
  -> SQLite
```

## 4. 模块划分

### 4.1 前端模块

1. dashboard：热点总览、趋势、数据源状态。
2. monitors：关键词管理。
3. feed：热点流列表与详情。
4. notifications：通知订阅状态与历史。
5. realtime：WebSocket 管理。

### 4.2 后端模块

1. api：REST 接口。
2. schedulers：定时采集任务。
3. sources：多源抓取适配器。
4. pipeline：归一化、去重、聚合、规则过滤。
5. ai：OpenRouter 分析服务。
6. notifications：WebSocket、Web Push、邮件分发。
7. db：SQLite 连接与表结构初始化。

## 5. 数据流程

1. 用户创建关键词监控项。
2. 调度器按频率拉起多个数据源采集器。
3. 采集器返回统一格式的原始候选内容。
4. 管道对内容做标准化、去重和多源合并。
5. 对高潜力内容调用 OpenRouter 进行 AI 分析。
6. 将分析结果写入数据库。
7. 命中新热点后，触发 WebSocket、浏览器推送和邮件通知。
8. 前端通过 REST 拉取历史，通过 WebSocket 接收增量。

## 6. 数据模型

### 6.1 monitor_keywords

1. id
2. keyword
3. category
4. enabled
5. created_at
6. updated_at

### 6.2 source_items

1. id
2. source
3. source_item_id
4. title
5. content
6. author
7. url
8. published_at
9. fetched_at
10. raw_payload

### 6.3 hotspot_events

1. id
2. monitor_id
3. canonical_hash
4. title
5. summary
6. score
7. credibility_score
8. relevance_score
9. labels
10. should_notify
11. rationale
12. created_at

### 6.4 hotspot_sources

1. hotspot_id
2. source_item_id

### 6.5 push_subscriptions

1. id
2. endpoint
3. p256dh
4. auth
5. user_agent
6. created_at

### 6.6 notification_logs

1. id
2. hotspot_id
3. channel
4. status
5. message
6. sent_at

## 7. AI 分析策略

### 7.1 分析输入

输入包含：

1. 监控关键词。
2. 聚合后的标题和正文摘要。
3. 多个来源的链接和来源名称。
4. 发布时间和抓取时间。

### 7.2 分析输出

后端要求 OpenRouter 返回统一 JSON：

1. relevanceScore
2. heatScore
3. credibilityScore
4. labels
5. summary
6. shouldNotify
7. rationale

### 7.3 降本与稳定性

1. 先用规则预筛选，减少 AI 调用次数。
2. 对相同 canonical_hash 结果做缓存。
3. 对低价值内容只做轻量分析，对高价值候选做完整分析。

## 8. 多源采集策略

### 8.1 Twitter X

通过 twitterapi.io 获取关键词搜索结果和重点账号最新推文。

### 8.2 搜索类来源

通过搜索结果页抓取获取 Bing、搜狗等内容，加入限频和失败退避。

### 8.3 社区与开发者来源

Hacker News、GitHub、arXiv 等作为补充验证来源，提高热点可信度。

## 9. 通知方案

### 9.1 WebSocket

后端维护事件广播器，新热点入库后立即推送给在线客户端。

### 9.2 Web Push

前端注册 Service Worker 并订阅 Push，后端保存订阅信息，通过 VAPID 发消息。

### 9.3 邮件通知

后端通过 SMTP 发送热点摘要邮件。

## 10. 页面设计方向

采用情报控制台风格，而不是传统管理后台模板。

1. 以信号流和热点脉冲为视觉核心。
2. 大面积信息层次与时间轴组合。
3. 使用强辨识度排版和非模板化布局。
4. 强调实时感、可信度和多源交叉验证。

## 11. 实施阶段

### 阶段一

完成文档、项目骨架和基础页面。

### 阶段二

完成数据库、关键词管理和热点列表。

### 阶段三

完成多源采集和 AI 分析。

### 阶段四

完成 WebSocket、Web Push 和邮件通知。

### 阶段五

完成测试、自验和用户验收。

### 阶段六

在 Web 版稳定后开发 Agent Skills。
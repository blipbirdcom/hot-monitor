# MCP 最新接入调研记录

## 1. 说明

本项目在开始编码前，已通过 MCP 拉取当前可用的官方或权威文档信息，目的是避免采用过时的接入方式。调研主要使用两类能力：

1. Context7 文档检索，用于获取框架和库的最新推荐接法。
2. Firecrawl 页面抓取与搜索，用于获取 OpenRouter 与 twitterapi.io 的最新公开文档信息。

## 2. OpenRouter

### 2.1 当前接入结论

1. 基础地址可使用 https://openrouter.ai/api/v1。
2. 主聊天端点为 /chat/completions。
3. 认证头为 Authorization: Bearer <OPENROUTER_API_KEY>。
4. 请求体使用 OpenAI 风格 messages 数组。
5. 支持 stream: true 进行流式响应。
6. 可选增加 HTTP-Referer 和 X-OpenRouter-Title 作为应用标识。

### 2.2 对项目的落地方式

1. 后端统一封装 OpenRouterClient。
2. 默认走服务端调用，前端不直接暴露密钥。
3. 输出要求为结构化 JSON，便于入库和通知。

## 3. twitterapi.io

### 3.1 当前接入结论

通过 Firecrawl 对 docs.twitterapi.io 进行抓取后确认：

1. 文档站点为 docs.twitterapi.io。
2. 认证方式为 Bearer Token。
3. 基础地址为 https://api.twitterapi.io/v1。
4. 可用端点分组覆盖 tweet search、user lookup 和 timelines。

### 3.2 与本项目相关的关键端点

1. 推文高级搜索：GET /twitter/tweet/advanced_search。
2. 用户最新推文：GET /twitter/user/last_tweets。

### 3.3 当前已确认的行为

1. 高级搜索支持 cursor 分页。
2. 用户最新推文接口返回 has_next_page 和 next_cursor 一类分页信息。
3. 文档明确提示：如果只是高频监控单个账号最新推文，不应简单高频轮询 last_tweets，而应考虑更实时、更经济的监控方案。

### 3.4 对项目的落地方式

1. 关键词监控优先走高级搜索接口。
2. 重点账号监控可接入用户最新推文接口。
3. 采集层加入频率控制、退避重试和去重缓存，避免不必要消耗。

## 4. React + Vite + Tailwind

通过 Context7 检索确认：

1. Vite 当前主线版本已到 7.x。
2. Tailwind CSS 当前主线推荐与 Vite 集成为 @tailwindcss/vite 插件。
3. Tailwind 4 的基础接入方式是在 Vite 插件中启用，并在主样式文件中使用 @import "tailwindcss"。

## 5. Express

通过 Context7 检索确认：

1. Express 当前主线版本为 5.x。
2. Express 5 对 async 路由的 rejected promise 有更好的自动捕获能力。
3. 仍应保留统一错误处理中间件和 404 兜底处理。

## 6. better-sqlite3

通过 Context7 检索确认：

1. better-sqlite3 适合本地快速落地，使用同步 API 换取简单性和稳定性。
2. 推荐使用 prepare 配合 run、get、all。
3. 批量写入应使用 transaction 包裹。

## 7. web-push

通过 Context7 检索确认：

1. 需要先生成一对 VAPID keys。
2. 服务启动时通过 setVapidDetails 配置 subject、publicKey、privateKey。
3. 客户端用 publicKey 发起订阅，服务端保存订阅信息并调用 sendNotification。

## 8. nodemailer

通过 Context7 检索确认：

1. 推荐通过 createTransport 创建可复用 SMTP transporter。
2. 可通过 verify 预检查 SMTP 连接。
3. 再通过 sendMail 发送正文。

## 9. 编码约束结论

基于以上 MCP 调研，编码阶段遵循以下约束：

1. OpenRouter 按当前 chat completions 方式接入。
2. Twitter 数据源按 docs.twitterapi.io 当前公开接口接入。
3. Tailwind 使用最新的 Vite 插件接法，而不是旧版 PostCSS 配置模板。
4. Express 使用 5.x 风格中间件和错误处理。
5. 浏览器推送使用标准 VAPID + web-push 方案。
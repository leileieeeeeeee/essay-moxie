# IELTS AI 服务部署

静态网页和 Chrome 插件都不会获得这里的服务端密钥。原网页继续使用已有 Supabase 账号与 `essay_records` 表；新练习记录以 `ielts-v1-` 开头。AI 服务需部署一次，未部署时网页明确显示尚未连接，不生成虚假评分。

## 配置

1. 在原 Supabase 项目执行 `migrations/202611290001_ielts_ai_quota.sql`，建立每用户每日 30 次、每分钟 4 次的持久请求限额。限额按 UTC 日计算；提供方错误也计入已尝试请求，避免失败重试绕过保护。
2. 在 Supabase Edge Functions Secrets 中设置 `OPENAI_API_KEY`。可选 `OPENAI_MODEL` 默认是 `gpt-4.1-mini`，需要支持图片输入和 Chat Completions JSON 模式。
3. 部署 `functions/ielts-ai`。函数入口依赖根目录 `lib/ai-contracts.js` 和 `lib/training.js`，必须一并保留。请从项目根目录使用当前版本 Supabase CLI 的 API 打包方式（`supabase functions deploy ielts-ai --use-api`）；该方式支持 `supabase/` 外部的相对导入。若通过其他部署工具发送文件，请把入口、`handler.js` 和上述两个依赖按原相对目录一并打包，不要只粘贴入口。
4. 默认允许原 GitHub Pages 来源 `https://leileieeeeeeee.github.io` 与本次私人站点来源。新域名通过 `SITE_ORIGINS` 配置，多个准确 origin 以逗号分隔，不要填路径或通配符。本地开发可临时设置 `ALLOW_LOCAL_ORIGINS=true`。
5. 在网页登录原账号，点击 AI 连接检查。健康检查不调用模型且不占 AI 额度；正式出题、评价才调用 API。

函数配置采用自定义验证：平台 `verify_jwt=false`，但函数会针对每次请求使用 Supabase `/auth/v1/user` 核实 bearer session，不接受匿名调用或仅解码未验证的 JWT。不要删除这层检查。`SUPABASE_URL` 与 `SUPABASE_ANON_KEY` 使用平台自动提供值；如果项目仅提供 publishable key，也可通过 `SUPABASE_PUBLISHABLE_KEY` 设置。

## 实际能力与范围

- 生成：Task 1 返回结构化、可绘制且经过校验的图表；Task 2 返回同类新题。AI 仿题不宣称真题或预测题。
- 评价：以 TA/TR、CC、LR、GRA 四项提供练习估分、范围、引用证据、最多三项优先改错和一段修改。Task1 题图缺少必要信息时，必须明确返回 `evidenceSufficient:false`，TA 与总分及范围为 `null`，只保留可评的语言反馈，不能补造数据或总分。短文与其他来源缺失也必须给出限制。
- Task 1 原题评价会在点击提交时上传该题图片与作文；其他 PDF 页和浏览器页面不会发送。
- 评分输出的引文会核对是否出现在学生作文中；不支持的引文会移除并提示。没有模型输出就没有 AI 分数。
- 此后端尚需在实际账户部署并用真实 API 额度验证；本地自动测试不代表已联通外部服务。

## 官方参考

- IELTS 题型与四项标准：https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing
- OpenAI Chat Completions：https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
- GPT-4.1 mini 能力：https://developers.openai.com/api/docs/models/gpt-4.1-mini
- Supabase 身份验证：https://supabase.com/docs/guides/functions/auth-headers
- Supabase 外部共享模块与 API 部署：https://supabase.com/changelog/33613-deploy-edge-functions-from-cli-without-needing-docker-import-files-outside-of-supabase-directory

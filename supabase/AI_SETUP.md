# IELTS AI 服务部署

静态网页和 Chrome 插件都不会获得这里的服务端密钥。网页继续使用已有 Supabase 账号与 `essay_records` 表；新练习记录以 `ielts-v1-` 开头。AI 输出只来自真实模型调用。

## 当前部署状态（2026-11-29）

- 已在原项目 `jszwddbnryqumbyxopzh` 应用迁移 `20261129070543_ielts_ai_access_and_quota`。
- `ielts-ai` Edge Function 第 1 版为 ACTIVE，完整入口与三个依赖均已打包。接口是 `https://jszwddbnryqumbyxopzh.supabase.co/functions/v1/ielts-ai`。
- 已通过真实 HTTP 检查：允许来源的预检为 204；没有登录、无效登录分别为 401；不允许的来源为 403。
- 数据库事务测试已验证：现有账号获得 AI 权限，其他账号看不到原作文，也无法调用 AI；每分钟第 5 次和每日超过 30 次会被拒绝。测试事务已回滚，不消耗正式额度。
- 已通过实际登录账号完成 Task 2 相似题生成和作文评价；模型结果与 usage 计数已保存到个人练习记录。管理插件连接不代替网页自身的登录；不能把代码测试或函数 ACTIVE 状态当作模型已经联通。

## 配置

1. 原项目的迁移已完成，勿重复导入。另行部署时使用 `migrations/20261129070543_ielts_ai_access_and_quota.sql`。内部权限与额度表位于 `ielts_private`，不直接对客户端授权；公开 RPC 是 invoker，私有实现校验 `auth.uid()` 和允许账号。迁移只在恰好存在一个已验证、非匿名、且拥有原作文记录的账号时为其开通 AI，后续注册账号不会自动获得权限。每账号每日 30 次、每分钟 4 次，按 UTC 日计算；提供方错误也计入已尝试请求。
2. 在 [原项目的 Edge Functions Secrets](https://supabase.com/dashboard/project/jszwddbnryqumbyxopzh/functions/secrets) 中设置 `OPENAI_API_KEY`。可选 `OPENAI_MODEL` 默认是 `gpt-4.1-mini`，需要支持图片输入和 Chat Completions JSON 模式。密钥保存后会立即提供给函数，无需重建网页。
3. 原项目的函数已部署。后续更新 `functions/ielts-ai` 时，函数入口依赖根目录 `lib/ai-contracts.js` 和 `lib/training.js`，必须一并保留。通过 MCP 部署时发送根相对路径 `supabase/functions/ielts-ai/index.ts`、同目录 `handler.js`、`lib/ai-contracts.js`、`lib/training.js`，并指定完整入口路径。CLI 使用前先查看当前版本 `--help`；API 打包方式支持 `supabase/` 外部的相对导入，不要只粘贴入口。
4. 默认允许原 GitHub Pages 来源 `https://leileieeeeeeee.github.io` 与本次私人站点来源。新域名通过 `SITE_ORIGINS` 配置，多个准确 origin 以逗号分隔，不要填路径或通配符。本地开发可临时设置 `ALLOW_LOCAL_ORIGINS=true`。
5. 在网页登录原账号，点击 AI 连接检查。健康检查不调用模型且不占 AI 额度；正式出题、评价才调用 API。

函数配置采用自定义验证：平台 `verify_jwt=false`，但函数会针对每次请求使用 Supabase `/auth/v1/user` 核实 bearer session，不接受匿名调用或仅解码未验证的 JWT。不要删除这层检查。`SUPABASE_URL` 使用平台自动提供值。平台的 `SUPABASE_PUBLISHABLE_KEYS` 是按名称索引的 JSON 字典；代码优先读取其中有效的 `default` publishable key，其次其他有效命名 publishable key，再回退到显式 `SUPABASE_PUBLISHABLE_KEY` 或旧 `SUPABASE_ANON_KEY`。service-role JWT 与 `sb_secret_` 不会被选用，不需要为用户调用配置管理员密钥。

## 实际能力与范围

- 生成：Task 1 返回结构化、可绘制且经过校验的图表；Task 2 返回同类新题。AI 仿题不宣称真题或预测题。
- 评价：以 TA/TR、CC、LR、GRA 四项提供练习估分、范围、引用证据、最多三项优先改错和一段修改。Task1 题图缺少必要信息时，必须明确返回 `evidenceSufficient:false`，TA 与总分及范围为 `null`，只保留可评的语言反馈，不能补造数据或总分。短文与其他来源缺失也必须给出限制。
- Task 1 原题评价会在点击提交时上传该题图片与作文；其他 PDF 页和浏览器页面不会发送。
- 评分输出的引文会核对是否出现在学生作文中；不支持的引文会移除并提示。没有模型输出就没有 AI 分数。
- 此后端已实际部署，并完成真实出题与评价。每次成功响应可包含供应商实测 usage；不会将缺失用量补为零，也不会把缓存或推理子项再次计入总量。

## 官方参考

- IELTS 题型与四项标准：https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing
- OpenAI Chat Completions：https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
- GPT-4.1 mini 能力：https://developers.openai.com/api/docs/models/gpt-4.1-mini
- Supabase 身份验证：https://supabase.com/docs/guides/functions/auth-headers
- Supabase 外部共享模块与 API 部署：https://supabase.com/changelog/33613-deploy-edge-functions-from-cli-without-needing-docker-import-files-outside-of-supabase-directory

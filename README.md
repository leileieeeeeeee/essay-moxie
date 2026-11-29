# Jamin · 雅思写作训练

将原 Essay 默写重构为 IELTS Academic Task 1 / Task 2 专项。完整训练网页部署在私人 Sites，无需安装前端依赖。原 GitHub Pages 地址自动转到新版。

私人训练页：https://jamin-ielts-writing-studio.tender-vole-1653.chatgpt.site

本公开仓库仅保存原创程序代码；不发布用户上传PDF的全文、题库JSON或原图。`app-shell.html` 是应用壳，实际私人部署将它作为 index.html，并在私有资源目录提供 corpus.json 和 assets/。

## 功能

- 58 道上传资料题目，22 张小作文原图；按题型、话题搜索。
- 56 篇完整且题文一致的范文，1 篇缺引言的部分范文，1 道原资料范文错配题（禁用默写）。逐题保留来源页码与问题说明。
- 整篇或分段，0/25/50/75/100% 挖空、首字母提示、连续键盘输入、全文默写和准确的增删词对照。
- 独立写作、20/40 分钟计时、自动保存草稿、已完成练习、TXT导出和JSON备份。
- AI 成功出题与评价显示并保存接口实际返回的输入、输出和总 token 用量；旧记录缺失用量时不补算。
- 本地规则仿题有真实数据与可绘图结构，并明确标注非AI、非真题。AI仿题与AI评价只呈现真实接口返回的有效结果。
- 沿用原 Supabase 登录和 essay_records 表；新记录以 ielts-v1- 开头。不会将旧 PTE 题库重新混入雅思页面。
- Chrome 插件收藏通过 ielts-wordbook-v1 JSON 与网页互通；网页支持 TXT 词句本导出。

## 运行与验证

index.html 是旧地址迁移页；完整静态应用入口为 app-shell.html。自行私有部署时，以 app-shell.html 为 index.html，并提供私有 corpus.json、assets/ 和插件下载包。通过 HTTP(S) 访问，不能仅双击HTML。

```sh
npm test
```

自动检查不需要API密钥。浏览器核验记录见本次提交说明；模拟服务响应不代表真实云服务连接成功。

## AI 接入

详见 [部署说明](supabase/AI_SETUP.md) 和网页 [SETUP.html](SETUP.html)。原 Supabase 项目的账号权限、持久限额与 `ielts-ai` Edge Function 已于 2026-11-29 部署，真实 HTTP 权限检查和数据库限额检查已通过。现有个人账号具备 AI 使用权限，后续注册账号不会自动开通。已完成真实 Task 2 相似题生成和作文评价，并核对返回内容及云端保存的输入、输出和总 token 用量。密钥不放在源码、前端或备份中。

网页健康检查只确认服务端配置，不会假称已验证API额度。小作文评价提交题目原图与用户作文；图表证据不足时不能给出可靠的完整分数估计。

## 旧版与数据

旧程序保留在 Git 历史与 backup/pre-ielts-20261129 分支。新版首次在旧网址加载时，将旧本机题库存为 essay-moxie-legacy-20261129，并从训练入口移除。旧云端题库不再读取，但没有擅自使用服务权限硬删除数据库。用户可以在设置页导出本机旧题库归档。

新云记录初次同步先读再合并；本机未上传内容遇到不同的更新云版本时保留两份供选择。退出登录不清除本机练习；共享设备请自行导出并管理浏览器数据。

## 资料核验

资料审计说明保存在私人部署中。题库和图表来自用户提供的两份PDF，仅供其个人学习。保留了图中来源署名；没有声称拥有原作者内容、没有认证原资料自称的分数。

官方评分参考：https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing

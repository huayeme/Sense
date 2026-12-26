# 服务商与模型

项目根目录执行 `./sense start`，默认打开 `http://127.0.0.1:5700/`。如需局域网访问，将 `config.json` 的 `host` 改为 `0.0.0.0` 并重启，使用 `http://服务器的局域网IP:5700/`。服务将监听所有 IPv4 网卡，未设访问鉴权且 HTTP 不加密，仅在可信网络使用。提交前运行 `./sense check`，检查 JavaScript 类型、四层依赖及功能测试。

适配层与后端以 `source/adapter/index.d.ts` 交接；后端与前端通过以下同源 JSON 接口通信；前端与界面的状态和事件见 `source/interface/index.d.ts`。文案与错误提示由 `source/interface/i18n/index.js` 提供。

界面只发送事件和表单数据，例如 `submit` 携带 `{ intent: 'addModels', fields: { models: [...] } }`。前端在 `source/frontend/app.js` 将意图映射为请求，补充服务商 ID 或授权票据；不接受任意路径。新增表单意图时同步更新 `SubmitIntent`、前端映射及测试。

## 首页与设置

`/` 打开首页，`/#settings`、`/#providers`、`/#workspace` 分别打开对话、服务商与模型、工作区。对话偏好只保存在本浏览器；模型启用状态仍由服务端保存。模型选择使用服务商 ID 与模型 ID 的组合，仅列出已启用的对话模型。

输入文字后可点眼睛按钮预览 Markdown。草稿和附件仅在当前页面内保留，刷新即清空；未接入对话发送和工具执行。公式、代码和图表在本地排版，外部图片需手动加载。

`GET /api/workspace` → `{ "path": "./data/workspace" }`。只读，返回默认工作区目录；项目外的目录显示绝对路径，不提供配置文件或目录内容。

## 目录

`GET /api/catalog` → 服务商数组。`id` 标识接入项，`name` 为显示名，`custom` 表示自定义。`oauth`、`key` 是支持的认证方式，`fields` 是密钥额外所需字段。`connection` 表示本机配置：`null`、`oauth`、`key` 或免密接口 `local`，不是连通性或计费验证结果。

支持密钥时，`credentialType` 为 `key`（API Key）或 `token`（访问令牌）。`notice` 为授权前须展示的提示码（如 `googleTerms`）。适配层识别服务商规则；界面层依据字段翻译，不用服务商 ID 判断登录方式或条款。

`canAddModel` 表示能否手动添加对话模型。适配层根据配置和内置模型能否提供协议与接口地址判断，与登录状态无关。仅在对话模型页且该值为 `true` 时显示添加按钮。

自定义服务商还返回 `url` 和 `protocol`，不返回密钥。手动模型的 `settings` 返回用户填写的可选字段，未填写的数值不回填 SDK 默认值。

每个接入项的 `models` 包含 `id`、`name`、`type`（`chat`、`image`、`classifier`）、`input`、`thinking`、`manual`、`enabled`，以及可用的 `context`、`maxOutput`、`output`。按接入项、类型、模型 ID 区分。授权后沿用 SDK 的目录刷新及账号过滤，不保证目录中的每个模型均有调用权限。

`enabled` 是 Sense 的模型启用偏好，默认 `false`，不表示账号已授权。设置页显示全部目录项。开关按服务商、类型和模型 ID 保存在 `dataDir/database/sense.db` 的 `enabled_models` 表，只记录启用项，不写入 Pi 配置。修改手动模型 ID 时保留状态，移除模型或自定义服务商时清理对应记录。

## 操作

以下均为 `POST /api/…`，请求头 `Content-Type: application/json`、`X-Sense: 1`，最多 32 KiB。`provider` 是服务商 ID。除授权流程外，成功返回 `{ "id": "服务商 ID" }`，之后重新读取目录。

| 路径 | 请求字段 | 行为 |
| --- | --- | --- |
| `key` | `provider`、`key` 和目录中 `fields` 所列字段 | 保存或替换一份凭据。Azure 需 `resource`；Cloudflare 需 `account`，网关还需 `gateway` |
| `logout` | `provider` | 仅移除本机凭据，不撤销远端授权，不删除模型 |
| `providers/add` | `name`、`url`、`protocol`、可选 `key`、`models` 数组 | 新增独立的自定义接入项。协议：`chat`、`responses`、`messages`、`gemini` |
| `providers/edit` | `provider`、`name`、`url`、`protocol` | 仅编辑自定义服务商，保留模型；地址变更时先解除旧密钥绑定，免密接口仍免密 |
| `providers/remove` | `provider` | 仅能删除自定义服务商，同时移除本机凭据和该项模型 |
| `models/enable` | `provider`、`type`、`modelId`、布尔值 `enabled` | 设置目录中指定模型的开关。界面发送 `toggleModel` 事件，前端补充服务商和类型；成功无需重载，失败恢复原状态 |
| `models/add` | `provider`、`models` 数组 | 服务端写入前重新检查 `canAddModel`，不满足时返回 `modelConfigRequired`。可批量添加，不可覆盖现有 ID |
| `models/edit` | `provider`、`originalId` 和模型字段 | 仅编辑手动添加的对话模型，允许修改 ID，但不可与已有对话模型重名；留空的可选值恢复默认 |
| `models/remove` | `provider`、`modelId` | 只删除手动添加的对话模型 |

`providers/add` 与 `models/add` 共用非空 `models` 数组，按填写顺序一次保存。任一模型无效、批内 ID 重复或与已有对话模型 ID 冲突，整批不写入。省略 `models` 时仍接受原来的单模型字段。

每个模型与单独编辑共用字段：必填 `modelId`；可选 `displayName`、正整数 `contextWindow` 和 `maxTokens`、布尔值 `images` 和 `reasoning`。

## 账号授权

1. `oauth/start` 发送 `{ provider }`，返回 `{ ticket, status, url?, code?, prompt? }`。同一时刻只允许一个登录流程。
2. `oauth/status` 发送 `{ ticket }`。`waiting` 时按 `prompt` 展示当前问题；有 `url` 时显示授权链接，有 `code` 时提示在服务商官网输入设备码。轮询不重置正在输入的内容。
3. `oauth/answer` 发送 `{ ticket, kind, value }`，`kind` 必须匹配当前问题。返回更新后的状态；不回传用户答案。错误输入可在原步骤重试。
4. `done` 后重新读取目录。`failed` 表示失败；`expired` 表示取消或超时（10 分钟）。主动取消调用 `oauth/cancel`，发送 `{ ticket }`。

| `prompt.kind` | 交互与答案 |
| --- | --- |
| `method` | 从 `methods` 中明确选择 `browser`（浏览器）、`deviceCode`（设备码）或 `copyCode`（复制授权码）。不代选。 |
| `enterpriseDomain` | 输入企业域名或 HTTPS 站点地址，留空并确认使用 `defaultDomain`。 |
| `manual` | 回调未自动完成时可回填重定向地址或授权码。 |
| `copyCode` | 在服务商授权页复制授权码，粘贴到 Sense。 |

错误返回 `{ "error": "错误码" }`。常用错误：`invalid`、`invalidKey`、`invalidUrl`、`unknown`、`duplicate`、`readonly`、`busy`、`expired`、`storage`、`forbidden`、`failed`。

凭据保存在项目 `agent/auth.json`，不是加密保险箱。模型定义保存在 `agent/models.json`。不记录请求正文，不将密钥、授权令牌或 SDK 异常原文返回给页面。密钥只接受字面值，不支持命令和环境变量。免密自定义接口采用 SDK 需要的非秘密占位值 `local`。

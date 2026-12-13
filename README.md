# Journal

**[在线体验此主题](https://2fa-themes.pages.dev/#journal-for-2fa)**

这是 [wuzf/2fa](https://github.com/wuzf/2fa) 项目的主题，不能单独运行：需要先部署 2FA（2.0.0 或更高版本），再在 **设置 → 外观与主题 → 主题 → 社区主题** 中安装。

Journal 是 2FA 的旅行手账主题：牛皮纸封面、点阵米色内页、深棕与墨绿墨水、和纸胶带索引，当前验证码盖在邮戳红的日期章里，让查找和复制验证码像翻手账一样自然。账户和验证码通过 2FA SDK 提供。

这是一个 **2FA v2 应用主题**，以受信任的同源 JavaScript 运行；只安装你信任作者和内容的主题包。

## 兼容性

- 主题 API 2、`kind: app`、SDK API 1，需要 `sdk.clock.now()`。
- 正式名称 **Journal**，版本 `1.0.0`，项目和 npm 包名 `2fa-theme-journal`。
- 主题 ID 为 `journal-for-2fa`。开发期间的测试包用过另一个 ID，主机把它们视为不同主题，设置不会沿用。

## 构建与检查

```powershell
npm ci
npm run build
$env:HOST_ROOT = 'path/to/2fa'
npm test
npm run test:host
npm run format:check
```

`HOST_ROOT` 只指向开发用的主机检出，安装后的主题不需要它。未设置时，真实主机集成测试会标记为 skipped，这样的运行不算完整验证。`test:host` 使用正式导入器。`dist/2fa-theme.zip.sha256` 标识 ZIP；重复构建使用固定时间戳，结果逐字节相同。

`npm run dev` 在 `127.0.0.1:4199` 启动明确标注的合成开发壳，不写真实剪贴板或服务器，也不是安装验收；`dev/` 与测试不打入 ZIP。字体完整本地打包，不使用 CDN。主机负责资源准备、离线缓存与安全恢复，主题不注册 Service Worker。

## 安装

把 `dist/2fa-theme.zip` 导入主机“外观”，核对来源与信任提示、预览后应用。升级也导入完整新包；主机维护兼容配置与回滚记录。启动异常时从主机安全模式（`/?safeMode=1`）恢复。不要手动替换单个文件或清主机缓存。

## 功能与设置

当前码/下一码、HOTP 事实与核对、账户五项菜单、搜索/筛选/排序、分组/平铺及全部主机工具和管理入口保留。复制使用同次点击取得的原始 SDK 票据；主题不读取种子、不自行生成 OTP、不直接写剪贴板或账户 API。HOTP 未决操作始终独立于当前筛选显示，核对不会再次复制或预留。

| 设置             | 取值                     | 默认        |
| ---------------- | ------------------------ | ----------- |
| density          | comfortable / compact    | comfortable |
| showOverview     | true / false             | true        |
| handwriting      | true / false             | true        |
| stampInk         | postmark / pine / walnut | postmark    |
| pageRuling       | dots / blank             | dots        |
| paperDecorations | true / false             | true        |

`stampInk` 是印章和强调色：邮戳红、松墨绿、胡桃棕。`pageRuling` 选择点阵或空白内页。`paperDecorations` 控制和纸胶带、合页松紧带和轻微倾斜。全部设置在主机外观编辑器保存。账户工具栏保留搜索、服务选择与“视图”。明暗、15 语言、业务默认视图、四种 OTP 动效跟随主机；减少动态效果优先。品牌名称、说明、logo、背景、页脚采用主机配置；登录文案和应用图标仍由主机管理。

`showOverview` 控制工具栏上方的紧凑计数，筛选时由匹配数替代。“服务分组”采用 SDK 导航分组数；单账户服务可能合并到“其他”。未知计数保持“—”。“管理”把账户与数据、工具、设置、应用与恢复组织为四组；手动添加位于账户与数据组。偏好设置只通过宿主设置表单修改；旧 `#/theme/journal/preferences` 链接仍落到可返回账户的入口页，不自动弹窗。

只管理主题根节点，路由限定 `#/theme/journal/accounts`、`more`、`preferences`。卸载清理本次 DOM、订阅、事件、计时器和动画，不销毁共享内核；晚到结果不会复活旧界面。

支持该能力的主机会让官方弹窗和提示跟随本主题的明暗、印泥色与字体设置；旧主机保持官方弹窗样式。构建同时生成 `public-appearance.json`，供新主机的登录和公共页面使用。接口、预算和验证见[宿主外观说明](docs/HOST_APPEARANCE.md)。

复制等操作的提示固定显示在视口中，不改变滚动位置或焦点；成功提示显示 4 秒，失败、拒绝或 HOTP 部分成功提示显示 8 秒。计时结束不清除 HOTP 待恢复操作。

## 范围与许可

设计见 [DESIGN.md](DESIGN.md)。相机硬件/权限、外部 OAuth/云同步往返、系统 PWA 安装和 Safari 未测。

代码采用 [MIT](LICENSE)，字体与各项许可见 [NOTICE.md](NOTICE.md) 和 `licenses/`，安装包包含完整许可。`docs/resource-inventory.json` 记录每个字体和许可文件的来源与哈希。

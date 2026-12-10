# dsh-fish-body 🐾

[![npm version](https://img.shields.io/npm/v/dsh-fish-body?label=npm&color=CB3837)](https://www.npmjs.com/package/dsh-fish-body)

一只住在 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 里的桌面宠物。
支持浏览器浮层、Electron 透明桌面窗和独立运行三种形态，内置多套皮肤、动作、语音、会话鱼与
人设/记忆接入能力。

## 安装

要求 DSH 与 Node.js `>=22.12.0`。

### DSH 插件管理

打开 DSH 的「插件管理」，在安装框填：

```text
dsh-fish-body
```

### 命令行

```sh
# DSH 桌面应用
dsh plugin --profile desktop add dsh-fish-body

# dsh web
dsh plugin --profile web add dsh-fish-body
```

### Release tarball

尚未使用 npm 或需要固定版本时，可直接安装 GitHub Release：

```sh
dsh plugin --profile desktop add \
  https://github.com/cute-aaa/dsh-fish-body/releases/download/v0.6.2/dsh-fish-body-0.6.2.tgz
```

### Windows 独立版

不依赖 DSH 时，可下载
[`dsh-fish-body-win-x64.zip`](https://github.com/cute-aaa/dsh-fish-body/releases/download/v0.6.2/dsh-fish-body-win-x64.zip)，
解压后运行 `dsh-fish-body.exe`。

安装完成后重开 DSH。运行中的宿主会缓存旧插件，只刷新页面不足以加载宿主半侧更新。

## 主要能力

- **三种渲染方式**：透明 WebM、分层 PNG 和 Live2D Cubism 4。
- **一百余段动作**：待机、走动、吃饭、玩耍、工作、睡觉、碎碎念等；核心 9 段随包发布，其余由
  extras 素材包按需下载。
- **多开与物理**：同屏多只、独立大小和位置、拖拽甩抛、碰撞与 Q 弹反馈。
- **会话联动**：工作状态动画、余额分档、系统通知、待办与周期性碎碎念。
- **会话鱼**：为每条 DSH 会话生成可拖拽、可播报的小鱼，默认围绕桌宠移动。
- **语音**：本地 GSV、在线 edge 与可选云端 TTS，支持语音播报和语音输入。
- **人设与记忆**：兼容 Markdown 人设、SillyTavern 角色卡及常见 soul / memory 项目。
- **隐私边界**：设置页使用 `$DSH_HOME`、`$DATA_ROOT`、`$PACKAGE` 展示路径；桌面 Helper
  私有回调带进程级随机密钥与路径签名。

## 首次启动

默认宠物会出现在右上角。完整设置分为：

| 分区       | 主要用途                         |
| ---------- | -------------------------------- |
| 桌宠       | 角色、头像、人设与显示位置       |
| 外观与手感 | 渲染方式、皮肤、尺寸与物理参数   |
| 声音       | 音效、TTS、语音输入与播报        |
| 对话       | 模型、图片、动作联动与历史轮数   |
| 会话鱼     | 皮肤、大小、数量与播报           |
| 系统       | 素材、目录、兼容、记忆与维护动作 |

内置两套 layered 皮肤、9 段核心动作、Dymon 字体和 Live2D 浏览器依赖。额外动画、表情包与
Live2D Cubism Core 不随 npm 包分发，可在设置页按需下载或从本地导入。

## 数据目录

用户配置和素材保存在：

```text
$DSH_HOME/fish-body/
```

主要子目录包括 `config/`、`data/`、`skin/`、`packs/`、`cache/` 和 `runtime/`。卸载插件不会
自动删除这些用户数据。

## npm 包内容

npm 包只发布运行所需文件：

- `lib/`、`src/`、Electron Helper 与独立模式入口；
- 9 段核心 WebM、内置 layered 皮肤、字体、音效与 Pixi/Live2D vendor；
- 本 README、LICENSE 与 `package.json`。

以下内容**不进入 npm 包**：仓库根 `README.md`、`docs/`、`prompts/`、截图、开发交接记录、
CI 配置、测试规划与流程产物。它们可以在源码仓库公开，也可以只在本地保留，不影响安装和运行。

## 安全

- 发布前执行生产依赖漏洞审计，当前生产依赖为 0 已知漏洞。
- GitHub Actions 固定到不可变提交 SHA。
- 云端 TTS、余额、识屏等能力默认关闭；密钥由 DSH 凭据库管理，不写入插件配置。
- 素材下载使用清单中的 SHA-256 校验，校验失败不会落地。

安全问题请通过 GitHub 仓库的
[SECURITY.md](https://github.com/cute-aaa/dsh-fish-body/blob/main/SECURITY.md) 报告。

## 文档

完整文档保留在源码仓库，不随 npm 包发布：

- [用户操作手册](https://github.com/cute-aaa/dsh-fish-body/blob/main/docs/用户操作手册.md)
- [安装说明](https://github.com/cute-aaa/dsh-fish-body/blob/main/INSTALL.md)
- [配置说明](https://github.com/cute-aaa/dsh-fish-body/blob/main/CONFIG.md)
- [HTTP API](https://github.com/cute-aaa/dsh-fish-body/blob/main/API.md)
- [Live2D 安装](https://github.com/cute-aaa/dsh-fish-body/blob/main/docs/Live2D安装.md)
- [更新日志](https://github.com/cute-aaa/dsh-fish-body/blob/main/CHANGELOG.md)

## 许可

- 代码：MIT。
- 视觉素材与提示词：CC BY-NC-SA 4.0，禁止商业使用；公开二创需署名。
- Dymon 字体：SIL Open Font License 1.1。
- 第三方组件与 Live2D Cubism Core：分别遵循各自许可。

完整分层许可见
[LICENSE](https://github.com/cute-aaa/dsh-fish-body/blob/main/LICENSE) 与
[NOTICE](https://github.com/cute-aaa/dsh-fish-body/blob/main/NOTICE)。

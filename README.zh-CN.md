# 🎬 Awesome AI Video Prompts

**两层结构：126 条手工撰写的提示词（14 个场景 × 9 个视频模型的原生写法对照），加上 2509 条从 10 个 MIT 开源库导入、带完整出处与授权的提示词。内置零依赖 CLI、结构化翻译器、提示词校验器、FreeCreate Studio 深链生成器，以及可直接接入 Claude Desktop / Cursor / VS Code 的只读 MCP Server。**

[![Website](https://img.shields.io/badge/website-freecreate.app-7c3aed?style=flat-square&logo=safari&logoColor=white)](https://freecreate.app)
[![Curated](https://img.shields.io/badge/curated-126-f97316?style=flat-square)](prompts/generated.json)
[![Imported](https://img.shields.io/badge/imported-2509-06b6d4?style=flat-square)](prompts/library.json)
[![MCP](https://img.shields.io/badge/MCP-ready%20(7%20tools)-8b5cf6?style=flat-square)](#-mcp-server-快速接入)
[![Tests](https://img.shields.io/badge/tests-77%20passing-22c55e?style=flat-square)](test)
[![Node](https://img.shields.io/badge/node-%3E%3D%2018-3b82f6?style=flat-square)](package.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-22c55e?style=flat-square)](package.json)
[![License](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](LICENSE)

[English README →](README.md) · [🌐 在线交互站点](https://freecreateapp.github.io/awesome-ai-video-prompts/) · [🔌 FreeCreate MCP 文档](https://freecreate.app/mcp)

## 为什么做这个

GitHub 上多数提示词合集只写一种风格并直接复制到各个模型。**这不管用，因为各模型对结构、音频与长度的要求完全不同**：

- **Veo 3.1** 默认每次都生成同步音轨。不显式写 `no music`，它就会自己配乐。
- **HappyHorse 1.1 / 1.0** 超过约 55 词主体就开始稀释，不能把 200 词长段直接贴过去。
- **Kling 4.5 / 3.0** 依赖分块标签（`Scene:` / `Characters:` / `Action:` / `Camera:` / `Audio & Style:` / `Negative:`），压成散文会丢运镜与负向约束。
- **Wan 3.0 / 2.7** 把 `Sound:` 当作一等字段，缺省会自动生成背景音乐。
- **Sora 2** 的分层写法很清晰，但 OpenAI Videos API 已于 **2026-09-24 下线**，旧提示词需要迁移到活跃模型。

## 🔌 MCP Server 快速接入

内置零依赖只读 MCP Server（`aivp mcp`），通过 stdio 运行 JSON-RPC 2.0（同时兼容换行分隔 NDJSON 与 `Content-Length` 帧格式），无需 API Key 或 OAuth，7 个工具全部标注 `readOnlyHint: true`、`destructiveHint: false`。

**Claude Desktop（`claude_desktop_config.json`）/ Cursor（`.cursor/mcp.json`）：**

```json
{
  "mcpServers": {
    "freecreate-aivp": {
      "command": "npx",
      "args": ["-y", "github:FreeCreateApp/awesome-ai-video-prompts", "mcp"]
    }
  }
}
```

**VS Code（`.vscode/mcp.json`）：**

```json
{
  "servers": {
    "freecreate-aivp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:FreeCreateApp/awesome-ai-video-prompts", "mcp"]
    }
  }
}
```

暴露的 7 个只读工具：`aivp_search_prompts`、`aivp_get_scene_diff`（附词数、校验分与按场景自动路由的安全 Studio 深链）、`aivp_translate_prompt`、`aivp_validate_prompt`（支持 `text-to-video` / `image-to-video` / `motion-control` / `reference-to-video` / `video-extension`）、`aivp_list_models`、`aivp_build_freecreate_deeplink`（支持 7 大工作台入口，保证 `auto_submit: false`、`requires_user_click_to_spend_credits: true`）、`aivp_get_freecreate_catalog`（拉取只读 [freecreate.app/.well-known/ai-catalog.json](https://freecreate.app/.well-known/ai-catalog.json)，离线自动回退本地注册表）。

## 🚀 快速开始

```bash
git clone https://github.com/FreeCreateApp/awesome-ai-video-prompts.git
cd awesome-ai-video-prompts

# 原创层（支持规范 ID 与最新别名如 kling-4.5 / seedance-2.6 / wan-3.0）
node bin/cli.mjs list --models
node bin/cli.mjs show scene-13-character-consistency --model seedance-2.6
node bin/cli.mjs show scene-14-clip-extension --model kling-4.5
node bin/cli.mjs search "character turnaround"

# 导入层
node bin/cli.mjs library                    # 来源 / 模型族 / 置信度统计
node bin/cli.mjs find "rain neon" --limit 5
node bin/cli.mjs find "产品" --family kling
node bin/cli.mjs get "lanshu-video-kit::sd-001"
node bin/cli.mjs credits                    # 全部署名

# 深链生成与 MCP Server
node bin/cli.mjs deeplink seedance-2.6 "Lock courier identity from turnaround reference sheet" --surface reference --json
node bin/cli.mjs mcp

# 本地站点预览
npm run build:site && npm run site          # → http://127.0.0.1:8080
```

## 📚 第一层 · 14 个原创对照场景（126 条）

| # | 场景 | 类别 | 核心考验 |
|---|------|------|----------|
| 01 | 奢侈品产品英雄镜头 | product-commercial | 玻璃折射、360° 环绕 |
| 02 | 意式浓缩微距 | product-commercial | 双流合并、油脂花纹 |
| 03 | 人物肖像 | portrait | 面部稳定性、双光源 |
| 04 | 双人对话 | narrative | 抢话节奏、情绪转折 |
| 05 | 图生视频 | image-to-video | 保持原图 vs. 添加运动 |
| 06 | 动作迁移 | motion-control | 换人后的身份保持 |
| 07 | 滑板尖翻 | action-sports | 物理、四拍节奏 |
| 08 | 雪山日出延时 | landscape | 三段式光线推进 |
| 09 | 液态金属 | abstract | 表面张力、还原回池 |
| 10 | 竹林武侠对决 | wuxia | 中文语义、落地物理 |
| 11 | 电商服装走秀 Lookbook | ecommerce-fashion | 6 秒走秀转身、人脸与面料垂坠锁定 |
| 12 | 建筑日转暮重打光 | architecture | 日落至蓝调时刻过渡、24mm 直线推进不畸变 |
| 13 | 角色三视图参考生视频 | reference-to-video | 3 视角角色设定表跨 90° 转身锁定五官/眼镜/外套 |
| 14 | 雨巷镜头无缝续写 | video-extension | 5 秒雨巷尾帧无缝延续至 10 秒+，锁 35mm 焦段与光色防漂移 |

### 模型对照表（2027-01-02）

| 模型世代 | 规范 ID | 支持别名 | 提示词形态 | 原生音频 |
|---|---|---|---|---|
| **Kling 4.5 / 3.0** | `kling-3.0` | `kling-4.5`, `kling-4.0`, `kling-v3`, `kling-ai` | 分块标签 | 可选 |
| **Seedance 2.6 / 2.0** | `seedance-2.0` | `seedance-2.6`, `seedance-2.5`, `seedance-ai` | 八要素单段散文 | 默认开启 |
| **Wan 3.0 / 2.7** | `wan-2.7` | `wan-3.0`, `wan-3-0`, `wan-ai` | 四段式（Entity/Scene/Motion/Sound） | 内置或 `audio_url` |
| **Veo 3.1** | `veo-3.1` | `veo-3-1`, `veo-3.1-lite`, `google-veo` | 散文 + Dialogue/Audio | 始终生成 |
| **Google Omni 1.2 Flash** | `gemini-omni` | `omni-1.2-flash`, `omni-flash` | 指令式、可多轮微调（3–15 秒，支持 1080p 与 Relight） | 原生音频 |
| **MiniMax H3 / Hailuo 2.3** | `hailuo-02` | `minimax-h3`, `hailuo-2.3`, `minimax-ai` | 精简短散文（1–3 句） | H3 Max 原生 / H3 音频参考 |
| **HappyHorse 1.1 / 1.0** | `happyhorse-1.0` | `happyhorse-1.1` | 紧凑短段（30–55 词） | 声音词触发 |
| **Runway Gen-4.5 / Aleph 2.0** | `runway-gen4.5` | `runway`, `aleph-2.0` | 散文 + 编辑动词 | 无（后期配音） |
| **Sora 2 / Sora 2 Pro** ⏹ | `sora-2` | `sora`, `sora-2-pro` | 分块标签 | 已于 `2026-09-24` 下线 |

## 🗃 第二层 · 导入库（2509 条）

完整来源表（10 个 MIT 仓库）、过滤记录（87 条）及语料分析见 [ATTRIBUTION.md](ATTRIBUTION.md) 与 [docs/CORPUS-ANALYSIS.md](docs/CORPUS-ANALYSIS.md)。

## 🔁 跨模型翻译与 ✅ 校验

```bash
aivp translate sora-2 kling-4.5 ./my-prompt.txt   # 分块 → 分块：确定性映射
aivp translate sora-2 wan-3.0   ./my-prompt.txt   # 分块 → 四段式
aivp validate seedance-2.6 prompt.txt             # 单条校验
aivp validate --all                               # 126 条全库校验：0 error，0 warning
```

## 🔗 链接

| | |
|---|---|
| 🌐 在线交互站点 | [freecreateapp.github.io/awesome-ai-video-prompts](https://freecreateapp.github.io/awesome-ai-video-prompts/) |
| 🔌 MCP 与目录 | [freecreate.app/mcp](https://freecreate.app/mcp) · [ai-catalog.json](https://freecreate.app/.well-known/ai-catalog.json) |
| 🎬 视频工作台 | [视频](https://freecreate.app/video) · [图生视频](https://freecreate.app/image-to-video-generator) · [参考生视频](https://freecreate.app/reference-to-video) · [视频续写](https://freecreate.app/ai-video-extender) · [动作控制](https://freecreate.app/motion-control-ai) |
| 🖼 图片工具 | [freecreate.app/image-tools](https://freecreate.app/image-tools) · [AI 贴纸](https://freecreate.app/ai-sticker-generator) |
| 📖 翻译指南 | [docs/PROMPT-TRANSLATION.md](docs/PROMPT-TRANSLATION.md) |

**MIT** · 由 [FreeCreate](https://freecreate.app) 维护

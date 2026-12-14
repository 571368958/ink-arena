# 《墨刹》(INK SANCTUM) 项目交接报告

> **交接时间**：2026-12-09  
> **项目目录**：`C:\Users\MSN\.gemini\antigravity\scratch\ink-arena`  
> **在线预览**：`http://127.0.0.1:8765/`（由本地静态服务 `dev-server.mjs` 托管）  
> **游戏定位**：水墨武侠 × 《土豆兄弟 (Brotato)》自动多武器构筑 × 折寿求法 × 《八方旅人》HD-2D 微缩红枫古刹箱庭

---

### 无相佛龛 · 神佛不渡

- 波间商店直接展示折寿预览，八种禁术保留原异变 ID、名称和价格。旧方法 `rollBloodAltar`、`claimBloodAltar` 与 `altarSacrifices` 保留给模拟器。
- 求法次数只计本局佛龛交易；角色自带及商店购买不计。第十波按 0 / 1–4 / 至少 5 次分别走「凡躯破劫」「新任守刹人」「弑佛破局」。第三条需击破古佛，倒计时结束后战斗继续，无尽不重复触发。
- `src/shrine.js` 负责远山金裂、商店动画及 2D 水墨层；`src/shrine_hd2d.js` 负责立体场景远山、雾色及悬石。战斗化身用独立像素精灵，不复用远景。
- 验证：`npm test`。实机测试场景：[折寿预览](art-preview/shrine-offers.jpg) · [远山](art-preview/shrine-ridge.jpg) · [古佛战](art-preview/shrine-trial.jpg)。

## 一、快速启动与验证命令

**离线入口**：双击本目录的 `index.html`，或单独打开导出的《墨刹》HTML。秋枫山门、推门入刹、Q 绝艺、无相佛龛及「听曲」是此版本的识别标志。不要从旧版《墨刃·异变》目录启动。

- 开发时用下方 HTTP 服务，直接加载最新源码。离线版在脚本、资源或曲目变动后要运行 `npm run build:offline` 重建（首次先 `npm ci`）。
- 同时更新便携版：`npm run build:offline -- "C:\Users\MSN\Documents\ChatGPT\gpt-game\墨刹.html"`。
- `src/score.js` 管理七曲切换；第 5、8、10 波分别从不同小节进入首领曲，暂停和绝境保留音乐进度。

### 1. 启动本地开发服务器
```powershell
node "C:\Users\MSN\.gemini\antigravity\scratch\ink-arena\dev-server.mjs"
```
启动后浏览器访问 `http://127.0.0.1:8765/`（无构建原生 ES Module，依赖 `three@^0.187.0`）。

### 2. 零 AI 额度离线数值平衡回归
```powershell
node "C:\Users\MSN\.gemini\antigravity\scratch\ink-arena\scripts\simulate_balance.mjs"
```
纯本地 Node.js 45 局蒙特卡洛模拟（约 10 秒，0 AI 额度），自动输出 `AFK_Bot` / `Casual_Bot` / `Tryhard_Bot (普通/修罗)` 的胜率、平均波次与元素反应伤害占比。

### 3. 语法快速校验
```powershell
node --check src/game.js; node --check src/director.js; node --check src/data.js; node --check src/renderer_hd2d.js; node --check src/renderer.js; node --check src/q_sprites.js; node --check src/ui.js; node --check src/main.js
```

---

## 二、代码架构与文件清单

### 现役核心模块
| 文件 | 职责说明 |
| :--- | :--- |
| `index.html` | 主界面 DOM：标题页、HUD（血条/经验/3.2s 闪避冷却条/波次墨环/HD-2D 与昼昏夜切换）、手机触控摇杆与冲刺印章、升级/绝境逢生弹窗、波间墨肆商店与无相佛龛、流派秘籍、结算页 |
| `style.css` | 宣纸水墨朱砂 UI 视觉、4 品级升级卡样式、绝境逢生 `.is-desperate` 朱金弹窗样式、闪避进度条、`<=560px` 移动端响应式适配与虚拟摇杆样式 |
| `src/main.js` | 应用入口：驱动主循环、键鼠输入、手机端左半屏浮动虚拟摇杆 + 右下角冲刺印章、HD-2D / 2D 视图切换与昼/昏/夜时辰切换 |
| `src/game.js` | 核心引擎：战斗与碰撞、6 武器自动/手动集火、3.2s 冲刺无敌、三系水墨元素与两两反应、精准 1:1 吸金磁吸（`d <= range + 14`）、整局限 1 次「绝境逢生 · 墨莲护主」、隐藏神话圣物、商店/佛龛与波次推进 |
| `src/director.js` | AI 心流导演（基于 B 站 `BV1qTk8zME9k` 整理稿）：纯理论战力评估（扣除溢出浪费，杜绝自激振荡）、松弛橡皮筋蜜月期、实测 DPS 兜底安全网、推压/喘息呼吸节奏、动态 4 品级升级卡定价 |
| `src/data.js` | 静态配置与数值曲线：3 名角色、6 种武器、羁绊、变异、道具、神话圣物「太古朱砂印」、边际递减与多弹道分摊曲线、波次配置与流派推荐 |
| `src/renderer_hd2d.js` | **默认主渲染器（HD-2D）**：Three.js WebGL + `UnrealBloomPass` + 2-pass `TiltShiftShader` 移轴景深；「红枫古刹 · 枯山水石院」3D 像素箱庭、2D 纸片剪影与斜向实时阴影、参考图同款 17×18 像素红枫（4 套水墨配色）、1:1 校准吸金干笔墨环、2D 投影书法特效层 `#fx-overlay` |
| `src/renderer.js` | **经典 2D 宣纸渲染器**（HUD 按钮一键切换）：同步使用 `q_sprites.js` 全套资产与 1:1 校准吸金墨环 |
| `src/q_sprites.js` | 程序化矢量 SVG/Canvas 资产工厂：3 名 Q 版英雄、6 种 Q 版怪物（含朱红受击闪白）、6 种武侠武器、8 种弹幕/拾取物、干笔破圆水墨吸金环 `createCalligraphyEnsoCanvas`（含 360° 微虚线引导） |
| `src/ui.js` | HUD 状态同步（血条/闪避冷却进度条/手机印章 SVG 弧线）、选人页、动态升级/绝境逢生弹窗、波间商店与无相佛龛、流派秘籍高亮、结算页 |
| `src/audio.js` | Web Audio 战斗音效与七首自适应配乐（见 src/score.js、assets/music） |
| `scripts/simulate_balance.mjs` | 离线 45 局蒙特卡洛 AI Bot 平衡回归测试脚本 |

### 历史遗留 / 预览文件（运行不依赖，后续可按需清理）
- 废弃旧 3D 原型：`src/models3d.js`、`src/renderer3d.js`
- 旧静态贴图：`assets/sprites/*.png`
- 美术方案预览页：`preview_*.html`（9 个历史比稿 HTML）

---

## 三、已完成核心功能与状态总览

1. **HD-2D 美术与场景**：
   - 「红枫古刹 · 枯山水石院」支持 `HD-2D / 2D` 与 `昼 / 昏 / 夜` 实时切换。
   - 全套 Q 版角色（墨客/符师/血修）、6 种水墨妖兽、6 种武侠武器、8 种弹幕与拾取物已同步接入双渲染器。
   - **17×18 像素红枫**：严格复刻用户参考图轮廓与叶脉（4 套水墨秋枫色盘，`NearestFilter` 清晰像素），含 40 片带斜影飘落叶与 30 片庭院散落叶。
   - **1:1 精准吸金水墨圈**：干笔墨环中心线严格对齐实时 `pickupRange`，带 360° 微虚线边界引导与吸金提亮，地面装饰环已压淡防干扰；配合 `d <= range + 14` 实现金币碰圈即吸。
2. **心流数值与肉鸽系统**：
   - AI 心流导演（零自激战力评估、蜜月期、1.75x 实测 DPS 安全网、推压/喘息节奏）、属性边际递减、多弹道分摊、三系水墨元素反应、动态 4 品级升级卡、隐藏神话圣物「太古朱砂印」。
   - **绝境逢生 · 墨莲护主**：整局严格限触发 **1 次**（跨波不重置），触发时弹出专属朱金主题弹窗（朱印「莲」、标题「绝境逢生 · 墨莲护主」、徽章「墨莲免死 · 仅限 1 次」），提供双倍补短板赐福。
3. **操作与移动端兼容**：
   - 闪避冷却延长至 `3.2s` 并配进度条与倒计时；手机端提供左半屏浮动虚拟摇杆 + 右下角带冷却弧线的「墨影」冲刺印章，已适配 `390×844` 竖屏布局与 FOV。

---

## 四、已验证基线

- **离线 45 局蒙特卡洛回归**（`simulate_balance.mjs`）：`AFK_Bot` 0%、`Casual_Bot` 58%、`Tryhard_Bot (普通)` 75%、`Tryhard_Bot (修罗)` 33%（绝境逢生改为整局限 1 次后建议按需重跑刷新精确数字）。
- **实机验证**：Desktop `1280×800` 与 Mobile `390×844` 均实机截图验收通过，`23/23` 资源全 `200`，控制台/页面/WebGL `0` 报错。

---

## 五、关键避坑记录与协作约定

1. **美术改动先预览后落库**：所有视觉风格改动务必先出预览给用户确认再写入主代码。
2. **吸金水墨圈比例公式**：`(ensoRingSize / ensoRingRadius) * r` 切勿多乘 `2`。
3. **战斗循环数组安全**：`damagePlayer()` 可能触发 `triggerDesperateRevival()` 改写 `enemyBullets`，遍历时需注意空值与索引保护。
4. **双渲染器同步**：保持 `HD-2D` 与 `2D` 两种模式表现一致且零报错。

---

## 六、后续迭代建议

1. 清理历史无用文件（`models3d.js`、`renderer3d.js`、`assets/sprites/*.png`、`preview_*.html`）。
2. 实机触发一次「绝境逢生 · 墨莲护主」复查新 `.is-desperate` 朱金弹窗在桌面/移动端的视觉排版。
3. 加入本地存档（通关记录、流派图鉴、神话圣物解锁）及更多古风箱庭场景与多阶段 Boss。

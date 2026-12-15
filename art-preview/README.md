# 红枫古刹美术预览

## 朱砂山门 · HD-2D 实机

[昼景](gate-noon.jpg) · [黄昏](gate-dusk.jpg) · [夜景](gate-night.jpg)。实机取景时隐藏界面，进入战斗往北走可见。

- [Blender 源模型](../assets/models/vermilion_gate.blend) 和 [运行时 GLB](../assets/models/vermilion_gate.glb)。源模型含顶点着色和 UV；木材、瓦面和石材的 PBR 贴图、光晕及风动由游戏渲染器补上。
- 从仓库根目录运行 `blender -b --factory-startup --python scripts/build_gate.py` 重建 GLB。追加 ` -- --blend-copy` 会同时重建源模型；如已手工编辑，请先另存。
- 节点（`SilkLeft` / `SilkRight`）与 `gate_*` 材质绑定契约由 `npm run check`（`scripts/repo-invariants.test.mjs`）自动校验。

## 历史概念图

两张概念图以同一张游戏截图为底稿。分支中的实机将淡墨枯山水用于昼景，将朱砂夜祭的冷地暖灯用于夜景。

| 淡墨枯山水 | 朱砂夜祭 |
| --- | --- |
| [![淡墨枯山水](pale-ink-garden.webp)](pale-ink-garden.webp) | [![朱砂夜祭](vermilion-night-rite.webp)](vermilion-night-rite.webp) |

[墨莲护主插画](../assets/ink-lotus-revival.webp) · [白砂贴图](../assets/karesansui-sand.webp)

## GPT 生图提示词

- **场景共用**。以实机截图做局部改图，保持原机位、地形、战斗角色和 HUD 布局。参考 HD-2D 微缩质感，保留平面描边小人，中央战斗区留白。最亮朱红给敌方虚线预警，墨黑与纸白给斩击，旧金给暴击。画面不加装饰框或水印。
- **淡墨枯山水**。暖米白耙砂，中央砂纹近乎不可见，暖灰青石缝低反差，庭院边缘有苔痕、石材矿物纹和赭色枫叶。陈年朱漆退到背景，柔和阴天光，战斗平面清晰。
- **朱砂夜祭**。保留月灰色地面的亮度与对比，石砖偏冷蓝灰，廊下局部暖烛光和褪色朱漆。殿顶偏墨蓝，避免整个画面泛红。
- **墨莲护主**。参考角色稿中上方中间的歪斗笠墨客与实机小人，保留朱砂围巾、墨黑短袍、旧金腰带与剑。人物和脚下展开的朱砂莲集中在中间，两侧留渐淡的宣纸。横幅比例 2.5:1，无文字、界面和水印。
- **白砂贴图**。参考淡墨概念图的庭院白砂。由正上方拍摄的方形无缝平铺材质，色调均匀，细小矿物砂粒和不连续淡耙痕。仅绘制地表，无阴影和大范围渐变。


## 秋山入刹

[游戏用 WebP](../assets/autumn-gate.webp)，由内置 ImageGen 生成，用于选角横幅和启动动画。

> Use case: illustration-story. Create one original wide 16:9 title and launch illustration for a Chinese ink-wuxia action roguelike set in an autumn temple. A small ancient monastery courtyard and timber gate in the center-right, worn flagstones leading upward, deep vermilion maple branches at far right, pale mountain ridges dissolving in fog. The left third opens into luminous warm ivory xuan paper mist for real UI text. Ink-wash and woodblock texture with restrained vermilion, soot black, pale tea paper, and a few warm lantern glows. Refined painted book frontispiece, crisp architecture in the focal area, subdued contrast at the periphery, subtly layered depth. Full bleed, no lettering, no characters, no swords, no stamps or watermarks, no borders, no UI. The monastery and vermilion leaves should still read when used as a narrow horizontal crop.

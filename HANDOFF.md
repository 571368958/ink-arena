# 《墨刹》(INK SANCTUM)

本项目面向 Agent 的协作约定已精简迁移至 [`AGENTS.md`](AGENTS.md)；所有可静态校验的架构、GLB 绑定、资源完整性、数值与安全约束均已沉淀为可执行校验：

```bash
npm run check     # 语法 + 仓库不变量 + 战斗机制全量测试
npm run balance   # 离线蒙特卡洛数值回归
npm run build:offline  # 重建离线单文件包（不入库）
```

如需查阅历史美术概念图与生图记录，见 [`art-preview/README.md`](art-preview/README.md)。

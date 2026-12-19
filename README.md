# st-helper-plugin-2026

这里存放 **确定性数值状态机（tw-numeric-state-engine）**：面向 SillyTavern 1.18.0 的原生第三方 UI 扩展，用于整数定点数值计算、伪随机、状态判定、多角色状态和战斗结算。

## 手动下载与安装

### 方式一：下载仓库 ZIP（推荐，源码与安装包都包含）

1. 在本仓库页面点击绿色 **Code → Download ZIP**，下载整个仓库并解压。
2. 解压后找到其中的 `tw-numeric-state-engine` 文件夹（与解压目录顶层的 `README.md`、`release` 同级）。
3. 把 `tw-numeric-state-engine` 整个文件夹复制到 SillyTavern 的用户扩展目录：

   ```text
   SillyTavern/data/<当前用户名>/extensions/tw-numeric-state-engine/
   ```

   也可以放到全局目录：

   ```text
   SillyTavern/public/scripts/extensions/third-party/tw-numeric-state-engine/
   ```

4. 刷新 SillyTavern 页面，在「扩展 / Extensions」里启用「确定性数值状态机」。

### 方式二：只下载独立安装包

打开本仓库的 [`release/tw-numeric-state-engine-1.0.0.zip`](release/tw-numeric-state-engine-1.0.0.zip)，点击下载按钮；解压后得到 `tw-numeric-state-engine` 文件夹，再按上面的路径放入扩展目录并刷新启用。

## 使用前先读

- 完整安装说明、标记协议、公式口径、变量表、设置面板说明和预设词表同步项：  
  [`tw-numeric-state-engine/README.md`](tw-numeric-state-engine/README.md)
- 插件负责确定性的计算和状态；动作档位、buff/技能/神器声明、战斗结束、弱点命中由预设/AI 的语义规则写成标记，插件读取后计算。
- 当前版本的自动测试、模拟宿主测试和模拟界面测试通过；**真实 SillyTavern 1.18.0 安装、页面加载、宏展开和保存刷新仍属于未完成的人工/真实宿主验收项**。
- 规格里若干未定口径（弱点加成、三池归属、熟练度结算时点、技能释放、连发递减 3→2→1 等）已在插件 README 的「关键落地取舍」中列出，使用前请确认。

## 仓库内容

```text
README.md                              仓库下载说明
release/tw-numeric-state-engine-1.0.0.zip   独立安装包
tw-numeric-state-engine/               插件源码、说明和自动测试
```

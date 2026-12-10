# 用量面板（dsh-usage-hud）

DSH Web GUI 的用量与费用统计插件：在会话里直接查看 DeepSeek 余额、当前会话费用估算、轮数与 Token 命中，以及峰谷时段和实时单价。

## 功能

- DeepSeek 账户余额
- 当前会话费用预估
- 每轮 Token 明细：缓存命中 / 缓存未命中 / 输出 / 推理
- 轮数、Token 命中率统计
- 峰谷时段与实时单价
- 子任务用量汇总
- 同源只读 HTTP 接口，浏览器端轮询刷新

## 兼容性

开发和验证环境：`@deepseek-ai/dsh` `0.2.2-rc.5`。其他 DSH 版本未验证，安装后请先在测试 profile 中确认。

## 安装

### 方式一：DSH Web 界面（推荐）

1. 打开 DSH Web 的「插件」页面。
2. 点击「添加插件」。
3. 填入以下任一来源：
   - Git 仓库地址（当前推荐）：`git+https://github.com/beliver-ye/dsh-usage-hud.git`

   - 本地绝对路径或 `.tgz` 文件绝对路径
4. 完成安装后点击「立即启用」，必要时重启 DSH。

### 方式二：命令行

```powershell
dsh plugin --profile web add "git+https://github.com/beliver-ye/dsh-usage-hud.git"
```

命令会自动把 `dsh-usage-hud` 加入 profile 的 bundle 列表；如未自动生效，到「插件」页面确认已启用并重启 DSH。

## 数据与权限

- 插件通过 DSH 的 `ctx.credentials` 读取当前配置的 DeepSeek API Key，不会把 Key 写进包内。
- 需要访问 `https://api.deepseek.com` 查询余额/价格。
- 需要读取当前 DSH 会话日志以计算 Token 和费用。
- 服务端只注册同源只读路由 `/usage-hud/state` 与 `/usage-hud/progress`。

## 卸载

在「插件」页面卸载，或执行：

```powershell
dsh plugin --profile web remove dsh-usage-hud
```

## 分享与发布

本包是 DSH 组合包（bundle），不能作为独立程序运行。分享时请让对方安装到自己的 DSH profile 中。

生成可分发的 npm tarball：

```powershell
npm pack
```

生成的文件为 `dsh-usage-hud-0.1.0.tgz`，可直接发给别人，或上传到 Release / npm / 私有 registry。



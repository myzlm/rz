# rz — 后端日志查看站（GitHub Pages）

纯静态前端，托管在 GitHub Pages：**https://myzlm.github.io/rz/**

页面不落地任何数据，所有日志数据通过 API 实时读取自后端：

```
https://myzlm.serveousercontent.com/api/logsite/*
```

（该接口由 `D:\wj\server.js` 融合提供，见仓库 `server/server.js` 的同款实现；接口不可达时前端自动回退尝试 `http://localhost:3001`）

## 接口（后端 D:\wj\server.js 内置）

| 接口 | 说明 |
|------|------|
| `GET /api/logsite/dates` | 日志日期列表（大小、条数、分类统计） |
| `GET /api/logsite/logs?date=YYYY-MM-DD` | 某天全部解析后的日志 |
| `GET /api/logsite/search?q=&type=` | 跨日期全库搜索 |
| `GET /logsite` | 后端自带的同款页面（备用入口） |

## 功能

- 📅 按日期浏览、🌐 全部日期跨库搜索（结果按日期分组、可跳转）
- 🔍 关键词高亮 + 类型筛选（启动/下载/上传/完成/警告/删除…）
- 📊 统计卡片、⚡ 5 秒自动刷新（可开关）

## 本地调试（可选）

仓库里的 `server/server.js` 是一个零依赖的独立版接口（与后端融合版路由一致），用于脱离 D:\wj 调试：

```bash
node server/server.js     # http://localhost:3002，默认读取 D:\wj\logs
```

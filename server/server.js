/**
 * 后端日志查看站（零依赖，仅用 Node 内置模块）
 * 读取 D:\wj\logs\drive_log_YYYY-MM-DD.txt 并以网页形式美观展示
 *
 * 启动：node server.js
 * 环境变量：
 *   PORT     监听端口，默认 3002
 *   LOG_DIR  日志目录，默认自动探测 D:\wj\logs
 *   HOST     监听地址，默认 0.0.0.0
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3002);
const HOST = process.env.HOST || '0.0.0.0';

// ---- 日志目录探测 ----
function resolveLogDir() {
  const candidates = [
    process.env.LOG_DIR,
    'D:\\wj\\logs',
    path.join(__dirname, '..', 'wj', 'logs'),
    path.join(__dirname, 'logs'),
  ].filter(Boolean);
  for (const dir of candidates) {
    try { if (fs.statSync(dir).isDirectory()) return dir; } catch (_) {}
  }
  return candidates[0];
}
const LOG_DIR = resolveLogDir();
const PUBLIC_DIR = path.join(__dirname, '..');   // 仓库根目录即 Pages 前端

// ---- 日志解析 ----
// 格式：[2026-10-02 16:09:08.526] 🚀 后端启动 端口 3971 环境 production
const LINE_RE = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)\]\s*(.*)$/;

const TYPE_MAP = [
  ['[API]', 'api',   'API'],
  ['[WS]',  'ws',    'WS'],
  ['🚀', 'start',  '启动'],
  ['📥', 'download', '下载'],
  ['📤', 'upload', '上传'],
  ['📁', 'upload', '上传'],
  ['✅', 'done',   '完成'],
  ['⚠️', 'warn',   '警告'],
  ['⚠',  'warn',   '警告'],
  ['🗑',  'delete', '删除'],
  ['❌', 'error',  '错误'],
  ['🧹', 'clean',  '清理'],
];

// 来源：sys=sys_log_*.txt（系统日志）/ drive=drive_log_*.txt（云盘日志）
const SOURCE_PREFIX = { sys: 'sys_log_', drive: 'drive_log_' };

function classify(msg) {
  for (const [emoji, key, label] of TYPE_MAP) {
    if (msg.startsWith(emoji) || msg.includes(emoji)) {
      return { type: key, label, emoji };
    }
  }
  return { type: 'other', label: '其他', emoji: '📄' };
}

function parseFile(content) {
  const lines = [];
  for (const raw of content.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = LINE_RE.exec(raw);
    if (m) {
      const c = classify(m[3]);
      lines.push({ time: m[2], date: m[1], msg: m[3], type: c.type, label: c.label, emoji: c.emoji });
    } else {
      lines.push({ time: '', date: '', msg: raw, type: 'other', label: '其他', emoji: '📄' });
    }
  }
  return lines;
}

// ---- 解析缓存（按 mtime 失效） ----
const cache = new Map(); // file -> { mtime, lines }

function readLog(date, source) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const prefix = SOURCE_PREFIX[source === 'sys' ? 'sys' : 'drive'];
  const file = path.join(LOG_DIR, `${prefix}${date}.txt`);
  let st;
  try { st = fs.statSync(file); } catch (_) { return null; }
  const hit = cache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.lines;
  const lines = parseFile(fs.readFileSync(file, 'utf8'));
  cache.set(file, { mtime: st.mtimeMs, lines });
  if (cache.size > 50) cache.delete(cache.keys().next().value);
  return lines;
}

// ---- API ----
function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function listDates() {
  let files = [];
  try {
    files = fs.readdirSync(LOG_DIR)
      .map(f => { const m = /^(sys|drive)_log_(\d{4}-\d{2}-\d{2})\.txt$/.exec(f); return m && { source: m[1], date: m[2], f }; })
      .filter(Boolean);
  } catch (_) {}
  const items = files.map(({ source, date, f }) => {
    const st = fs.statSync(path.join(LOG_DIR, f));
    const lines = readLog(date, source) || [];
    const counts = {};
    for (const l of lines) counts[l.type] = (counts[l.type] || 0) + 1;
    return { date, source, size: st.size, count: lines.length, counts, mtime: st.mtimeMs };
  });
  return items.sort((a, b) => b.date.localeCompare(a.date) || a.source.localeCompare(b.source));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  if (p === '/api/logsite/dates') {
    return json(res, 200, { dir: LOG_DIR, dates: listDates(), now: Date.now() });
  }

  if (p === '/api/logsite/logs') {
    const date = u.searchParams.get('date');
    const source = u.searchParams.get('source') || 'drive';
    const lines = date ? readLog(date, source) : null;
    if (!lines) return json(res, 404, { error: '未找到该日期的日志', date, source });
    return json(res, 200, { date, source, total: lines.length, lines });
  }

  if (p === '/api/logsite/search') {
    // 全库搜索：跨所有日期查找（q=关键词，type=可选类型过滤，source=sys|drive|all）
    const q = (u.searchParams.get('q') || '').trim().toLowerCase();
    const type = u.searchParams.get('type') || '';
    const source = u.searchParams.get('source') || 'all';
    if (!q) return json(res, 400, { error: '缺少关键词 q' });
    const results = [];
    for (const d of listDates()) {           // 日期从新到旧
      if (source !== 'all' && d.source !== source) continue;
      for (const l of readLog(d.date, d.source) || []) {
        if (!l.msg.toLowerCase().includes(q)) continue;
        if (type && l.type !== type) continue;
        results.push(l);
      }
    }
    return json(res, 200, { q, total: results.length, lines: results });
  }

  // 静态文件（/logsite 与 / 等价）
  if (p === '/logsite' || p === '/logsite.html') p = '/';
  let file = p === '/' ? '/index.html' : p;
  file = path.normalize(file).replace(/^([.][.][\\/])+/, '');
  if (file.includes('.git')) { res.writeHead(403); return res.end('Forbidden'); }
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[日志站] 已启动 http://localhost:${PORT}  日志目录: ${LOG_DIR}`);
});

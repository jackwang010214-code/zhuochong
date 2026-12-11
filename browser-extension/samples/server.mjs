import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {localAnalyze} from '../core.js';
const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(await fs.readFile(path.join(base, 'rules.json'), 'utf8'));
const mime = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8'};
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && ['/api/risk/analyze', '/v1/chat/completions'].includes(url.pathname)) {
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 200000) throw new Error('请求过大'); }
      const data = JSON.parse(body);
      const text = data.ticket?.text || JSON.parse(data.messages?.find(m => m.role === 'user')?.content || '{}').ticketText;
      const result = localAnalyze(text, catalog.riskRules);
      if (url.searchParams.has('delay')) await new Promise(resolve => setTimeout(resolve, Math.min(3000, Number(url.searchParams.get('delay')) || 0)));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(url.pathname.includes('chat') ? {choices: [{message: {content: JSON.stringify(result)}}]} : result)); return;
    }
    const name = url.pathname === '/' ? '/samples/ticket.html' : decodeURIComponent(url.pathname);
    const file = path.resolve(base, '.' + name);
    if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    const bytes = await fs.readFile(file);
    res.setHeader('Content-Type', mime[path.extname(file)] || 'text/plain; charset=utf-8'); res.end(bytes);
  } catch (e) { res.writeHead(400, {'Content-Type': 'application/json; charset=utf-8'}).end(JSON.stringify({error: e.message})); }
}).listen(4173, '127.0.0.1', () => console.log('Mock tickets: http://127.0.0.1:4173/ (synthetic cases only)'));

#!/usr/bin/env node
/*
  讀取 test-results/ecs-introduction.json，輸出 HTML 表格到 test-results/ecs-introduction.html
*/
const fs = require('fs');
const path = require('path');

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderTable(data) {
  const rows = data.results.map(r => {
    const perf = r.perf || {};
    return `
      <tr>
        <td><a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title)}</a></td>
        <td><pre>${escapeHtml(r.content)}</pre></td>
        <td>
          <div>TTFB: ${perf.ttfb ?? '—'} ms</div>
          <div>DCL: ${perf.domContentLoaded ?? '—'} ms</div>
          <div>Load: ${perf.load ?? '—'} ms</div>
          <div>FCP: ${perf.FCP ?? '—'} ms</div>
          <div>LCP: ${perf.LCP ?? '—'} ms</div>
        </td>
      </tr>`;
  }).join('\n');

  return `
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ECS Introduction Perf Report</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Ubuntu, Cantarell, Helvetica Neue, Arial, "Apple Color Emoji", "Segoe UI Emoji"; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 12px; }
    .meta { color: #555; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ddd; padding: 8px; vertical-align: top; }
    th { background: #fafafa; text-align: left; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
    a { color: #005fcc; text-decoration: none; }
    a:hover { text-decoration: underline; }
  </style>
  </head>
<body>
  <h1>ECS Introduction Perf Report</h1>
  <div class="meta">Generated at: ${escapeHtml(data.timestamp)} | Pages: ${data.count}</div>
  <table>
    <thead>
      <tr>
        <th>Title (Link)</th>
        <th>Content (excerpt)</th>
        <th>Performance</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
</body>
</html>`;
}

function main() {
  const outDir = path.resolve(process.cwd(), 'test-results');
  const inFile = path.join(outDir, 'ecs-introduction.json');
  const outFile = path.join(outDir, 'ecs-introduction.html');

  if (!fs.existsSync(inFile)) {
    console.error(`[render-ecs-report] Input not found: ${inFile}`);
    process.exit(1);
  }

  const json = JSON.parse(fs.readFileSync(inFile, 'utf-8'));
  const html = renderTable(json);
  fs.writeFileSync(outFile, html, 'utf-8');
  console.log(`[render-ecs-report] Wrote ${outFile}`);
}

main();

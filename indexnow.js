// 2つのコミットの間で変わったページの URL を IndexNow（Bing など）へ送る（2026-12-28）。公開のあとに GitHub Actions が呼ぶ。
// 使い方: node indexnow.js <前のコミット> <今のコミット> [--dry]
const { execFileSync } = require('child_process');
const HOST = 'books.soranoshita.com';
const KEY = '32cc3747a01b0a8fe1e1ba969beb64af'; // 公開している鍵ファイルの名前と同じ。秘密ではない
const [before, after] = process.argv.slice(2);
if (![before, after].every(c => /^[0-9a-f]{7,40}$/.test(c || '')) || /^0+$/.test(before)) {
  console.log('比べるコミットが無いので送りません');
  process.exit(0);
}
const files = execFileSync('git', ['diff', '--name-only', '--diff-filter=AMR', before, after], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n');
const urlList = files.filter(f => /(^|\/)index\.html$/.test(f)).map(f => `https://${HOST}/` + f.replace(/index\.html$/, ''));
console.log('変わったページ: ' + urlList.length + '件');
if (!urlList.length || process.argv.includes('--dry')) {
  console.log(urlList.slice(0, 5).join('\n'));
  process.exit(0);
}
fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
}).then(r => {
  console.log('IndexNow: ' + r.status);
  if (!r.ok) process.exit(1);
});

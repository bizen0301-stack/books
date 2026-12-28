// 作品ページの購入ボタンの下に出す「次に読む本」（2026-12-28）。
// 作品ページがあり、書影もある作品だけを、同じ著者 → 近い作品 の順に4つ選ぶ。
const NUM = 4;
const authorKey = a => String(a || '').normalize('NFKC').replace(/[\s　]/g, '');
let ALL = null;  // 作品ページのある全作品
let POOL = null; // そのうち書影のあるもの（出す候補）

// 項目: { url, title, author, cover, label, group, year, genre, top }
function setPool(items) {
  const seen = new Set();
  ALL = items.filter(x => x.url && !seen.has(x.url) && seen.add(x.url));
  POOL = ALL.filter(x => x.cover);
}

function pick(url) {
  const me = ALL.find(x => x.url === url) || null;
  if (!me) return [];
  const others = POOL.filter(x => x.url !== url && x.title !== me.title);
  const near = (a, b) => Math.abs(a.year - me.year) - Math.abs(b.year - me.year) || b.year - a.year;
  const out = [];
  const add = (list, max, why) => list.forEach(x => {
    if (max > 0 && out.length < NUM && !out.some(o => o.x.url === x.url || o.x.title === x.title)) { out.push({ x, why }); max--; }
  });
  add(others.filter(x => authorKey(x.author) === authorKey(me.author)).sort(near), 2, '同じ著者');
  if (me.genre) add(others.filter(x => x.group === me.group && x.genre === me.genre && x.top).sort(near), 2, '');
  if (me.genre) add(others.filter(x => x.group === me.group && x.genre === me.genre).sort(near), NUM, '');
  add(others.filter(x => x.group === me.group).sort(near), NUM, '');
  return out;
}

function nextHTML(url, esc) {
  if (!POOL) throw new Error('next.js: setPool が先に必要です');
  const list = pick(url);
  if (list.length < 2) return '';
  return '<section class="next-read"><h2>次に読む本</h2><div class="next-row">' + list.map(({ x, why }) =>
    '<a href="' + x.url + '"><span class="next-img"><img src="' + esc(x.cover) + '" alt="" loading="lazy"></span>'
    + '<span class="next-t">' + esc(x.title) + '</span><span class="next-a">' + esc(x.author) + '</span>'
    + '<span class="next-l">' + (why ? '<b>' + why + '</b> ' : '') + esc(x.label) + '</span></a>').join('') + '</div></section>';
}

module.exports = { setPool, nextHTML };

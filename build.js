// books.soranoshita.com（文学賞ガイド）のビルドスクリプト。2026-09-25 から本屋大賞・直木賞・芥川賞の3つの賞とジャンルページを作る。
// data.js を唯一の入力として、年度ページ23枚・ジャンルページ6枚・sitemap.xml・
// index.html末尾の全作品静的インデックスを作り直す。依存ライブラリ無し、node build.js で実行する。
//
// data.js を更新したら、このスクリプトを再実行するだけで全ページが揃う。
'use strict';

const fs = require('fs');
const path = require('path');
const R = require('./render.js');
const AW = require('./awards.js');
const GN = require('./genres.js');
const NX = require('./next.js');
const GB = require('./gbooks.js');
let GENRE_INFO = { urls: [], counts: {} };

const ROOT = __dirname;
const SITE = 'https://books.soranoshita.com';
// CSSのキャッシュ対策。ビルドごとに変わるクエリを付ける(GitHub PagesのCDNが10分ほど古いCSSを返すため)
// CSSの中身から決める。中身が同じなら、どのパソコンで何度組み立てても同じ値になる（2026-12-24）
const sha = s => require('crypto').createHash('sha1').update(s).digest('hex');
const CSS_VER = sha(fs.readFileSync(path.join(__dirname, 'assets/style.css'), 'utf8').replace(/\r\n/g, '\n')).slice(0, 8);

// --- data.js の読み込み ---
const dataSrc = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8');
let BOOKS;
{
  const sandbox = {};
  // eslint-disable-next-line no-new-func
  new Function('exports', dataSrc + '\nexports.BOOKS = BOOKS;')(sandbox);
  BOOKS = sandbox.BOOKS;
}
if (!Array.isArray(BOOKS) || BOOKS.length === 0) {
  throw new Error('data.js から BOOKS を読み込めなかった');
}

const YEARS = [...new Set(BOOKS.map(b => b.year))].sort((a, b) => b - a);
const MIN_YEAR = Math.min(...YEARS);
const MAX_YEAR = Math.max(...YEARS);

// ブログ記事との相互リンク(実測で取得済み・公開中のもののみ)。
// 調査/books個別ページ生成_仕様_2026-09-10.md 4-3 と同じ内容。
const BLOG_LINKS = {
  2026: 'https://soranoshita.com/2026/06/02/2026年本屋大賞：今を映す鏡のような10冊。/',
  2025: 'https://soranoshita.com/2026/06/02/2025年本屋大賞：心に静かな灯りをともす10冊。/',
  2024: 'https://soranoshita.com/2026/06/05/2024年本屋大賞：前を向くエネルギーをくれる10冊。/',
  2023: 'https://soranoshita.com/2026/06/05/2023年本屋大賞：ページをめくる手が止まらない。/',
  2022: 'https://soranoshita.com/2026/09/11/2022年本屋大賞：世界のグラデーションに気づく10冊/',
  2021: 'https://soranoshita.com/2026/09/11/2021年本屋大賞：孤独と救いの物語。/',
  2020: 'https://soranoshita.com/2026/09/11/2020年本屋大賞：傷つきながらも光を探す、心に深/',
};

// --- 共通ページ部品 ---

const AFFILIATE_DISCLOSURE = `<div class="affiliate">
  ※ 当サイトはAmazonアソシエイト・プログラム、および楽天アフィリエイトの参加者です。リンクを経由してご購入いただくと、サイト運営者に紹介料が支払われます。<br>
  Amazonのアソシエイトとして、文学賞ガイドは適格販売により収入を得ています。
</div>`;

// 表紙に使っている Google Books の表示。画像は公式の案内にあるものをそのまま使う（https://developers.google.com/books/branding）
const FOOTER = `<div class="cover-credit"><span>本の表紙（一部を除く）</span><a href="https://books.google.com/" target="_blank" rel="noopener"><img src="https://books.google.com/googlebooks/images/poweredby.png" width="62" height="30" alt="Powered by Google" loading="lazy"></a></div><footer>© 2026 文学賞ガイド（本屋大賞・直木賞・芥川賞・山本周五郎賞・ミステリーの賞・マンガ大賞）<nav class="footer-links" aria-label="サイトの案内"><a href="https://soranoshita.com/privacy-policy/">プライバシーポリシー</a><a href="https://soranoshita.com/%e3%81%8a%e5%95%8f%e3%81%84%e5%90%88%e3%82%8f%e3%81%9b/">お問い合わせ</a></nav></footer>`;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function headHTML({ title, description, canonical, ogTitle }) {
  return `<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">

<link rel="icon" href="/favicon.ico" type="image/x-icon">
<link rel="shortcut icon" href="/favicon.ico" type="image/x-icon">

<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:image" content="${SITE}/ogp.png">
<meta name="twitter:card" content="summary_large_image">

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@400;600;700&family=Noto+Sans+JP:wght@300;400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css?v=${CSS_VER}">`;
}

function breadcrumbHTML(items) {
  // items: [{label, url}]  最後の要素はリンク無しのcurrent扱い
  const parts = items.map((it, i) => {
    const isLast = i === items.length - 1;
    if (isLast) return `<span class="current">${esc(it.label)}</span>`;
    return `<a href="${it.url}">${esc(it.label)}</a><span class="sep">›</span>`;
  });
  return `<nav class="breadcrumb" aria-label="パンくずリスト">${parts.join('\n  ')}</nav>`;
}

function absUrl(u) {
  return u.startsWith('http') ? u : SITE + u;
}

function breadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.label,
      item: absUrl(it.url),
    })),
  };
}

function miniHeaderHTML() {
  // サイト名は<h1>にしない。このページの<h1>は本文側(.page-h1)にある一つだけにする。
  return `<header>
  <div class="hdr-inner">
    <div class="hdr-kana">全国書店員が選んだ、いちばん売りたい本</div>
    <div class="site-title"><a href="/">本屋大賞 <span>歴代全作品ガイド</span></a></div>
  </div>
</header>`;
}

function pageShell({ head, breadcrumb, jsonLd, body, extraJsonLd, header }) {
  const jsonLdBlocks = [jsonLd, extraJsonLd].filter(Boolean)
    .map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`)
    .join('\n');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
${head}
${jsonLdBlocks}
</head>
<body id="top">
<div class="topbar"><div class="topbar-inner"><a class="nav-logo" href="/" aria-label="トップへ戻る">文学賞 <span>ガイド</span></a><nav class="topbar-awards" aria-label="文学賞"><a href="/#honya">本屋大賞</a><a href="/naoki/">直木賞</a><a href="/akutagawa/">芥川賞</a><a href="/yamamoto/">山本周五郎賞</a><a href="/mystery/">ミステリーの賞</a><a href="/manga/">マンガ大賞</a><a href="/#genres">ジャンル</a></nav><a class="topbar-index" href="/#all-index">全作品インデックス</a></div></div>
${header || miniHeaderHTML()}
${breadcrumb}
${body}
${AFFILIATE_DISCLOSURE}
${FOOTER}
<a href="#top" class="to-top-btn" id="to-top-btn" aria-label="ページの先頭へ戻る">↑</a>
<script>(function(){var b=document.getElementById("to-top-btn");if(!b)return;var u=function(){b.classList.toggle("show",window.scrollY>600)};window.addEventListener("scroll",u,{passive:true});u();b.addEventListener("click",function(e){e.preventDefault();window.scrollTo({top:0,behavior:"smooth"})});})();</script>
<script src="/data.js"></script>
<script src="/pages.js"></script>
<script src="/render.js"></script>
</body>
</html>
`;
}

function yearPagerHTML(year) {
  const prevYear = year - 1;
  const nextYear = year + 1;
  const prev = prevYear >= MIN_YEAR
    ? `<a href="/year/${prevYear}/">← ${prevYear}年</a>`
    : `<span class="disabled">← ${prevYear}年</span>`;
  const next = nextYear <= (UPCOMING ? UPCOMING.year : MAX_YEAR)
    ? `<a href="/year/${nextYear}/">${nextYear}年 →</a>`
    : `<span class="disabled">${nextYear}年 →</span>`;
  return `<div class="year-pager">${prev}${next}</div>`;
}

function blogCrosslinkHTML(year) {
  const url = BLOG_LINKS[year];
  if (!url) return '';
  return `<div class="blog-crosslink">📖 ブログ「あの空の下」に、${year}年本屋大賞の紹介記事があります → <a href="${url}">読む</a></div>`;
}

// 年別ナビ。全ページ共通で、各年度ページとトップ末尾の全作品インデックスへ一段で飛べるようにする(2026-09-16 シゲ指示)。
// onIndex=true のときはトップページ内のアンカー(#all-index)へ、それ以外は /#all-index へ。
function yearNavHTML(currentYear, { onIndex = false } = {}) {
  const chips = YEARS.map(y => {
    const cls = y === currentYear ? 'chip on' : 'chip';
    return `<a class="${cls}" href="/year/${y}/">${y}</a>`;
  }).join('');
  const indexHref = onIndex ? '#all-index' : '/#all-index';
  return `<nav class="year-nav" aria-label="年別ページ">
  <span class="year-nav-label">年別</span>
  <div class="year-nav-scroll">${chips}</div>
  <a class="year-nav-index" href="${indexHref}">全${BOOKS.length}作品インデックス ↓</a>
</nav>`;
}

// --- 年度ページ ---

// 公式サイトで確かめた結果の詳細（得点・発表日・投票数）。ある年だけ、順位表とリードに出す
const YEAR_RESULTS = {
  2026: {
    points: { 1: '452', 2: '419.5', 3: '404.5', 4: '372', 5: '335', 6: '321', 7: '229.5', 8: '226.5', 9: '164', 10: '131' },
    announced: '2026年4月9日', voters: '二次投票には345書店の書店員470人が参加しました。',
    source: 'https://www.hontai.or.jp/history/hontai2026.html', checked: '2026年12月28日',
  },
};

// 年度ページの上に置く順位表。順位と購入先を、カードまで下がらなくても見られるようにする（2026-12-28）
function yearRankTableHTML(year, books) {
  const res = YEAR_RESULTS[year];
  const rows = books.map(b => {
    const url = hasBookPage(b) ? bookPageUrl(b) : '#r' + b.rank;
    const pt = res ? `<td class="yr-pt">${res.points[b.rank] ? res.points[b.rank] + '点' : '—'}</td>` : '';
    return `<tr${b.rank === 1 ? ' class="yr-top"' : ''}><td class="nom-rank">${rankLabel(b.rank)}</td><td><a class="yr-title" href="${url}">${esc(b.title)}</a><br><span class="nom-author">${esc(b.author)}</span></td>${pt}<td class="yr-buy"><div>${miniBuyHTML(b)}</div></td></tr>`;
  }).join('');
  return `<section class="yr-rank" id="ranking">
  <h2>${year}年本屋大賞の順位</h2>
  <div class="table-wrap"><table class="nom-table"><thead><tr><th>順位</th><th>作品・著者</th>${res ? '<th class="yr-pt">得点</th>' : ''}<th>買う</th></tr></thead><tbody>${rows}</tbody></table></div>
  ${res ? `<p class="yr-src">${res.voters}順位と得点は<a href="${res.source}" target="_blank" rel="noopener">本屋大賞公式サイト</a>で確かめました（${res.checked}）。</p>` : ''}
</section>`;
}

// 表や棚に置く小さな購入リンク。Kindle版は商品ページが分かっている作品だけに出す
function miniBuyHTML(b) {
  return (b.kindleAsin ? `<a class="btn-link btn-kindle" href="${R.getAmazonKindleLink(b)}" target="_blank" rel="sponsored noopener">Kindle版</a>` : '')
    + `<a class="btn-link btn-paper" href="${R.getAmazonPaperLink(b)}" target="_blank" rel="sponsored noopener">${b.amazonAsin ? '紙の本' : 'Amazonで探す'}</a>`
    + `<a class="btn-link btn-rakuten" href="${R.getRakutenLink(b.title, b.author, b)}" target="_blank" rel="sponsored noopener">楽天</a>`;
}

function buildYearPage(year) {
  const books = BOOKS.filter(b => b.year === year).sort((a, b) => a.rank - b.rank);
  const winner = books.find(b => b.rank === 1);
  const count = books.length;
  const res = YEAR_RESULTS[year];
  const nominated = books.filter(b => b.rank <= 10).length;

  const head = headHTML({
    title: res ? `${year}年本屋大賞の順位一覧｜大賞『${winner.title}』とノミネート全${nominated}作｜文学賞ガイド` : `${year}年本屋大賞 全${count}作品 受賞・ノミネート一覧｜文学賞ガイド`,
    description: res ? `${year}年本屋大賞の大賞は${winner.author}『${winner.title}』。ノミネート${nominated}作の順位と得点、翻訳小説部門・発掘部門の作品、あらすじ、Kindle版の有無を一覧にしました。` : `${year}年本屋大賞の受賞作${winner ? '「' + winner.title + '」' : ''}を含む、全${count}作品のあらすじ・ジャンル・映像化情報をまとめました。Amazon・Kindle・楽天ブックスからすぐ購入できます。`,
    canonical: `${SITE}/year/${year}/`,
    ogTitle: res ? `${year}年本屋大賞の順位一覧｜大賞『${winner.title}』` : `${year}年本屋大賞 全${count}作品｜文学賞ガイド`,
  });

  const breadcrumbItems = [
    { label: 'ホーム', url: '/' },
    { label: `${year}年`, url: `/year/${year}/` },
  ];

  const cardsHTML = books.map(b => R.cardHTML(b, { id: `r${b.rank}`, detailUrl: hasBookPage(b) ? bookPageUrl(b) : '' })).join('');

  const body = `<div class="page-h1">
  <h1>${res ? `${year}年本屋大賞の順位とノミネート全${nominated}作` : `${year}年本屋大賞 全${count}作品`}</h1>
  <p class="page-lead">${res ? `${res.announced}に発表された大賞は、${esc(winner.author)}『${esc(winner.title)}』。翻訳小説部門と発掘部門の作品も載せています。` : ''}${res ? '' : winner ? `大賞は「${esc(winner.title)}」（${esc(winner.author)}）。` : ''}${res ? '' : `ノミネート・部門賞を含む${count}作品を掲載しています。`}</p>
</div>
${yearNavHTML(year)}
${upcomingNoteHTML(year)}
<main class="main">
${yearRankTableHTML(year, books)}
${blogCrosslinkHTML(year)}
  <h2 class="yr-h2">あらすじを読んで選ぶ</h2>
  <div class="book-grid">${cardsHTML}</div>
</main>
${yearPagerHTML(year)}
${yearNavHTML(year)}`;

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${year}年本屋大賞 全${count}作品`,
    itemListElement: books.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: b.title,
      url: `${SITE}/year/${year}/#r${b.rank}`,
    })),
  };

  return pageShell({
    head,
    breadcrumb: breadcrumbHTML(breadcrumbItems),
    jsonLd: breadcrumbJsonLd(breadcrumbItems),
    extraJsonLd: itemListJsonLd,
    body,
  });
}

// --- 次の年の本屋大賞（ノミネート発表前） ---
// data.js にその年の作品を足すと、自動で通常の年度ページに置き換わる（2026-12-24）。
// 日程と対象は本屋大賞公式サイトの実施要項で確認する。
const UPCOMING_DATA = {
  year: 2027, checked: '2026年12月24日',
  target: '2025年12月1日〜2026年11月30日に刊行された日本の小説',
  rows: [
    ['一次投票', '2026年12月1日（火）〜2027年1月3日（日）'],
    ['ノミネート作の発表', '<strong>2027年2月2日（火）</strong>'],
    ['二次投票の締め切り', '2027年2月28日（日）'],
    ['大賞の発表', '<strong>2027年4月7日（水）</strong>'],
  ],
};
const UPCOMING = YEARS.includes(UPCOMING_DATA.year) ? null : UPCOMING_DATA;

function buildUpcomingPage() {
  const { year, checked, target, rows } = UPCOMING;
  const from = MAX_YEAR - 4;
  const by = {};
  BOOKS.filter(b => b.year >= from && b.rank <= 10).forEach(b => (by[b.author] = by[b.author] || []).push(b));
  const repeat = Object.entries(by).filter(([, l]) => l.length >= 2)
    .map(([a, l]) => [a, l.sort((x, y) => y.year - x.year)])
    .sort((x, y) => y[1].length - x[1].length || y[1][0].year - x[1][0].year);
  const url = b => hasBookPage(b) ? bookPageUrl(b) : `/year/${b.year}/#r${b.rank}`;
  const winners = BOOKS.filter(b => b.rank === 1 && b.year >= from).sort((a, b) => b.year - a.year);
  const head = headHTML({
    title: `${year}年本屋大賞はいつ？ノミネート発表は2月2日、大賞発表は4月7日｜文学賞ガイド`,
    description: `${year}年本屋大賞の日程です。ノミネート作の発表は2月2日（火）、大賞の発表は4月7日（水）。対象になる本の期間と、直近5年で2回以上ノミネートされた作家の一覧も。発表後はこのページにノミネート作を載せます。`,
    canonical: `${SITE}/year/${year}/`,
    ogTitle: `${year}年本屋大賞はいつ？日程とノミネート作｜文学賞ガイド`,
  });
  const crumbs = [{ label: 'ホーム', url: '/' }, { label: `${year}年`, url: `/year/${year}/` }];
  const body = `<div class="page-h1">
  <h1>${year}年本屋大賞の日程とノミネート作</h1>
  <p class="page-lead">ノミネート作の発表は${year}年2月2日（火）、大賞の発表は4月7日（水）です。発表されたら、このページにノミネート作を載せます。</p>
</div>
${yearNavHTML(0)}
<main class="main aw-main">
<section class="book-section">
  <h2>発表までの日程</h2>
  <div class="table-wrap"><table><tbody>${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</tbody></table></div>
  <p>対象になるのは、${target}です。一次投票で票を集めた作品がノミネートされ、二次投票で大賞が決まります。</p>
</section>
<section class="aw-both">
  <h2>直近5年で2回以上ノミネートされた作家</h2>
  <p>${from}〜${MAX_YEAR}年の10位までを数えました。${year}年の予想ではなく、これまでの記録です。対象期間の新刊から選んだ予想は、<a href="https://soranoshita.com/2026/12/28/honya-taisho-2027-yosou/">2027年本屋大賞のノミネート予想10冊</a>（ブログ）に書きました。</p>
  <ul>${repeat.map(([a, l]) => `<li><strong>${esc(a)}</strong>（${l.length}回）：${l.map(b => `<a href="${url(b)}">『${esc(b.title)}』</a>${b.year}年${b.rank === 1 ? '大賞' : b.rank + '位'}`).join('、')}</li>`).join('')}</ul>
</section>
<section class="aw-decade">
  <h2>直近5年の大賞</h2>
  <div class="book-grid">${winners.map(b => R.cardHTML(b, { detailUrl: hasBookPage(b) ? bookPageUrl(b) : '' })).join('')}</div>
</section>
<p class="aw-source">日程と対象は、<a href="https://www.hontai.or.jp/about/" target="_blank" rel="noopener">本屋大賞公式サイトの実施要項</a>で確かめました（${checked}）。変わることがあるので、最新の情報は公式サイトをご覧ください。</p>
</main>
<div class="year-pager"><a href="/year/${year - 1}/">← ${year - 1}年</a><span class="disabled">${year + 1}年 →</span></div>`;
  return pageShell({ head, breadcrumb: breadcrumbHTML(crumbs), jsonLd: breadcrumbJsonLd(crumbs), body });
}
function upcomingNoteHTML(year) {
  if (!UPCOMING || year !== UPCOMING.year - 1) return '';
  return `<div class="blog-crosslink">📅 次の${UPCOMING.year}年本屋大賞は、2月2日にノミネート作、4月7日に大賞が発表されます → <a href="/year/${UPCOMING.year}/">日程を見る</a></div>`;
}

// --- 作品ページ（段階2） ---
// content/{年}-{順位2桁}.md がある作品だけページを作る。無い作品は年度ページのアンカーのまま。
// 本文は「世の中の受け止め方(出典つき)」＋「運営者の視点(空なら欄ごと出さない)」(2026-09-16 シゲ指示)。

const CONTENT_DIR = path.join(ROOT, 'content');

function bookSlug(b) {
  return String(b.year) + '-' + String(b.rank).padStart(2, '0');
}
function bookPageUrl(b) {
  return '/books/' + bookSlug(b) + '/';
}
function bookContentPath(b) {
  return path.join(CONTENT_DIR, bookSlug(b) + '.md');
}
function hasBookPage(b) {
  return fs.existsSync(bookContentPath(b));
}

function rankLabel(r) {
  if (r === 1) return '大賞';
  if (r === 11) return '翻訳賞';
  if (r === 12) return '発掘賞';
  return r + '位';
}

// content/*.md の最小限のパーサ。フロントマター(key: value)＋ "## " 見出しで節を分ける。
function parseContent(md) {
  const meta = {};
  let body = md;
  const fm = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    fm[1].split('\n').forEach(l => {
      const m = l.match(/^([\w-]+):\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
    });
    body = md.slice(fm[0].length);
  }
  const sections = [];
  let cur = null;
  body.split('\n').forEach(line => {
    const h = line.match(/^## (.+)$/);
    if (h) { cur = { title: h[1].trim(), lines: [] }; sections.push(cur); return; }
    if (cur) cur.lines.push(line);
  });
  sections.forEach(s => { s.text = s.lines.join('\n').trim(); });
  return { meta, sections };
}

function inlineMd(s) {
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/(^|[^"'>])(https?:\/\/[^\s<]+)/g, (m, pre, url) => pre + '<a href="' + url + '" target="_blank" rel="noopener">' + url + '</a>');
  return s;
}

// 段落・箇条書き・表だけを扱う。それ以外の記法は使わない前提。
function blockMd(text) {
  const out = [];
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) { rows.push(lines[i]); i++; }
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(rows[0]);
      const bodyRows = rows.slice(1).filter(r => !/^\|[\s:|-]+\|$/.test(r));
      out.push('<div class="table-wrap"><table><thead><tr>' + head.map(c => '<th>' + inlineMd(c) + '</th>').join('') + '</tr></thead><tbody>'
        + bodyRows.map(r => '<tr>' + cells(r).map(c => '<td>' + inlineMd(c) + '</td>').join('') + '</tr>').join('')
        + '</tbody></table></div>');
      continue;
    }
    if (/^- /.test(line)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) { items.push(lines[i].slice(2)); i++; }
      out.push('<ul>' + items.map(t => '<li>' + inlineMd(t) + '</li>').join('') + '</ul>');
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !lines[i].startsWith('|') && !/^- /.test(lines[i])) { para.push(lines[i]); i++; }
    out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
  }
  return out.join('\n');
}

function buyButtonsHTML(b) {
  const audible = b.audible ? '<a class="btn-link btn-audible" href="' + R.getAmazonAudibleLink(b) + '" target="_blank" rel="sponsored noopener">🎧 Audible版</a>' : '';
  return '<div class="buy-buttons">'
    + '<a class="btn-link btn-kindle" href="' + R.getAmazonKindleLink(b) + '" target="_blank" rel="sponsored noopener">📱 Kindle版</a>'
    + '<a class="btn-link btn-rakuten" href="' + R.getRakutenLink(b.title, b.author, b) + '" target="_blank" rel="sponsored noopener">🔴 楽天ブックス</a>'
    + audible
    + '<a class="btn-link btn-paper" href="' + R.getAmazonPaperLink(b) + '" target="_blank" rel="sponsored noopener">📖 紙の本</a>'
    + '</div>';
}

function buildBookPage(b) {
  const md = fs.readFileSync(bookContentPath(b), 'utf8').replace(/\r\n/g, '\n');
  const { meta, sections } = parseContent(md);
  const sec = name => sections.find(s => s.title === name);
  const label = rankLabel(b.rank);
  const awardLabel = b.rank === 1 ? '大賞受賞作' : label;
  const url = bookPageUrl(b);
  const sameYear = BOOKS.filter(x => x.year === b.year && x !== b).sort((x, y) => x.rank - y.rank);
  const sameGenre = BOOKS.filter(x => x.genre === b.genre && x !== b && x.rank === 1).sort((x, y) => y.year - x.year).slice(0, 6);
  const genreSlug = R.GENRE_SLUGS[b.genre];

  const head = headHTML({
    title: b.title + '（' + b.author + '）あらすじ・感想｜' + b.year + '年本屋大賞 ' + awardLabel + '｜文学賞ガイド',
    description: b.year + '年本屋大賞 ' + awardLabel + '『' + b.title + '』（' + b.author + '）。あらすじ、YouTubeや読書サイトの感想から見た読者の受け止め方、分かれる点、Audible版のナレーター、同じ年のノミネート作。Kindle・楽天ブックス・Audibleへのリンク付き。',
    canonical: SITE + url,
    ogTitle: b.title + '｜' + b.year + '年本屋大賞 ' + awardLabel,
  });

  const breadcrumbItems = [
    { label: 'ホーム', url: '/' },
    { label: b.year + '年', url: '/year/' + b.year + '/' },
    { label: b.title, url: url },
  ];

  const cover = R.coverUrlFor(b);
  const coverHTML = cover
    ? '<img src="' + cover + '" alt="' + esc(b.title) + '">'
    : '<div class="book-cover-ph"><span>' + esc(b.title) + '</span></div>';

  const reception = sec('読者の受け止め方');
  const split = sec('分かれる点');
  const author = sec('著者が語っていること');
  const owner = sec('運営者の視点');
  const audible = sec('Audibleで聴く');
  const sources = sec('出典');
  const mentioned = sec('こんなところでも紹介されています');

  const parts = [];
  parts.push('<div class="book-hero">'
    + '<div class="book-cover">' + coverHTML + GB.googleBooksLinkHTML(cover, b.isbn) + '</div>'
    + '<div class="book-info">'
    + '<div class="book-award"><a href="/year/' + b.year + '/">' + b.year + '年本屋大賞</a> ' + esc(label) + (b.otherAwards ? b.otherAwards.map(x => '　／　<a href="' + x.href + '">' + esc(x.label) + '</a>受賞').join('') : '') + '</div>'
    + '<h1>' + esc(b.title) + '</h1>'
    + '<div class="book-meta">' + esc(b.author) + ' 著' + (b.genre ? '　／　<a href="/genre/' + genreSlug + '/">' + esc(b.genre) + '</a>' : '') + (b.media ? '　／　🎬 ' + esc(b.media) : '') + '</div>'
    + (b.synopsis ? '<p class="book-synopsis">' + esc(b.synopsis) + '</p>' : '')
    + buyButtonsHTML(b) + R.BUY_NOTE
    + '</div></div>');
  parts.push(NX.nextHTML(url, esc));

  if (reception) {
    parts.push('<section class="book-section"><h2>読者の受け止め方</h2>' + blockMd(reception.text) + '</section>');
  }
  if (split) {
    parts.push('<section class="book-section"><h2>分かれる点</h2>' + blockMd(split.text) + '</section>');
  }
  if (author) {
    parts.push('<section class="book-section"><h2>著者が語っていること</h2>' + blockMd(author.text) + '</section>');
  }
  if (owner && owner.text) {
    parts.push('<section class="book-section book-owner"><h2>運営者の視点</h2>' + blockMd(owner.text) + '</section>');
  }

  // 聴く・読む導線
  const listen = [];
  if (b.audible) listen.push('この作品はAudibleで聴けます（' + (meta.researched ? meta.researched.replace(/-/g, '/') : '') + '時点）。本屋大賞の受賞作でAudibleにあるものの一覧は、ブログ<a href="https://soranoshita.com/2026/09/16/honya-taisho-audible/">本屋大賞の受賞作、Audibleで聴けるのは14作品</a>にまとめています。');
  if (BLOG_LINKS[b.year]) listen.push('ブログ「あの空の下」に<a href="' + BLOG_LINKS[b.year] + '">' + b.year + '年本屋大賞の紹介記事</a>があります。');
  if (listen.length) parts.push('<div class="blog-crosslink">📖 ' + listen.join('<br>') + '</div>');

  // 同じ年
  parts.push('<section class="book-section"><h2>' + b.year + '年の他のノミネート作</h2>'
    + '<ul class="book-list">' + sameYear.map(x => '<li><a href="' + (hasBookPage(x) ? bookPageUrl(x) : '/year/' + b.year + '/#r' + x.rank) + '">' + esc(x.title) + '</a> — ' + esc(x.author) + '（' + esc(rankLabel(x.rank)) + '）</li>').join('') + '</ul>'
    + '<p class="book-more"><a href="/year/' + b.year + '/">' + b.year + '年の全' + (sameYear.length + 1) + '作品を見る →</a></p></section>');

  if (sameGenre.length) {
    parts.push('<section class="book-section"><h2>同じジャンル「' + esc(b.genre) + '」の大賞受賞作</h2>'
      + '<ul class="book-list">' + sameGenre.map(x => '<li><a href="' + (hasBookPage(x) ? bookPageUrl(x) : '/year/' + x.year + '/#r' + x.rank) + '">' + esc(x.title) + '</a> — ' + esc(x.author) + '（' + x.year + '年）</li>').join('') + '</ul>'
      + '<p class="book-more"><a href="/genre/' + genreSlug + '/">ジャンル「' + esc(b.genre) + '」の全作品を見る →</a></p></section>');
  }

  // Audible版とナレーター(末尾近くに独立した節。SEOと「あの声の人」の引っかかり用。2026-09-16 シゲ指示)
  if (audible && audible.text) {
    parts.push('<section class="book-section book-audible" id="audible"><h2>『' + esc(b.title) + '』をAudibleで聴く</h2>' + blockMd(audible.text)
      + (b.audible ? '<p class="book-more"><a href="' + R.getAmazonAudibleLink(b) + '" target="_blank" rel="sponsored noopener">Audible版『' + esc(b.title) + '』をAmazonで見る →</a></p>' : '')
      + '</section>');
  }

  if (mentioned && mentioned.text) {
    parts.push('<section class="book-section book-mentioned"><h2>こんなところでも紹介されています</h2>' + blockMd(mentioned.text) + '</section>');
  }

  if (sources) {
    parts.push('<section class="book-section book-sources"><h2>出典</h2><p class="book-note">受け止め方のまとめは、次の動画を' + (meta.researched || '') + 'に視聴・確認したものです。引用ではなく要約であり、「多い」「少ない」はこの' + (meta.sources || '') + '本の中での数です。</p>' + blockMd(sources.text) + '</section>');
  }

  const body = '<div class="book-page">\n' + yearNavHTML(b.year) + '\n' + parts.join('\n') + '\n</div>\n' + yearPagerHTML(b.year);

  const bookJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: b.title,
    author: { '@type': 'Person', name: b.author },
    url: SITE + url,
  };
  if (b.isbn) bookJsonLd.isbn = b.isbn;
  if (cover) bookJsonLd.image = cover;

  return pageShell({
    head,
    breadcrumb: breadcrumbHTML(breadcrumbItems),
    jsonLd: breadcrumbJsonLd(breadcrumbItems),
    extraJsonLd: bookJsonLd,
    body,
  });
}

function buildBookPages() {
  const made = [];
  BOOKS.forEach(b => {
    if (!hasBookPage(b)) return;
    const dir = path.join(ROOT, 'books', bookSlug(b));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildBookPage(b));
    made.push(b);
  });
  // ブラウザ側(トップのJS描画)がカードに「詳しく見る」を出せるよう、ページのある作品を書き出す
  const map = {};
  made.forEach(b => { map[b.year + '-' + b.rank] = bookPageUrl(b); });
  fs.writeFileSync(path.join(ROOT, 'pages.js'), 'const BOOK_PAGES = ' + JSON.stringify(map) + ';\n');
  console.log('books/: ' + made.length + 'ページ生成');
  return made;
}

// --- ジャンルページ ---

function genreIndexNavHTML(currentSlug) {
  const links = Object.entries(R.GENRE_SLUGS).map(([label, slug]) => {
    const cls = slug === currentSlug ? 'chip on' : 'chip';
    return `<a class="${cls}" href="/genre/${slug}/">${esc(label)}</a>`;
  }).join('\n  ');
  return `<nav class="genre-index-list" aria-label="ジャンル一覧">${links}</nav>`;
}

function buildGenrePage(genreLabel, slug) {
  const books = BOOKS
    .filter(b => b.genre === genreLabel)
    .sort((a, b) => b.year - a.year || a.rank - b.rank);
  const count = books.length;

  const head = headHTML({
    title: `${genreLabel}のおすすめ本屋大賞作品 全${count}冊｜文学賞ガイド`,
    description: `本屋大賞の受賞・ノミネート作品から「${genreLabel}」に分類される全${count}冊。あらすじ・映像化情報付きで、Amazon・Kindle・楽天ブックスからすぐ購入できます。`,
    canonical: `${SITE}/genre/${slug}/`,
    ogTitle: `${genreLabel}の本屋大賞作品 全${count}冊｜文学賞ガイド`,
  });

  const breadcrumbItems = [
    { label: 'ホーム', url: '/' },
    { label: genreLabel, url: `/genre/${slug}/` },
  ];

  const cardsHTML = books.map(b => R.cardHTML(b, { detailUrl: hasBookPage(b) ? bookPageUrl(b) : '' })).join('');

  const body = `<div class="page-h1">
  <h1>${esc(genreLabel)}の本屋大賞作品 全${count}冊</h1>
  <p class="page-lead">本屋大賞の歴代受賞・ノミネート作品から、ジャンル「${esc(genreLabel)}」に当てはまる作品を集めました。</p>
</div>
${genreIndexNavHTML(slug)}
${yearNavHTML(null)}
<main class="main">
  <div class="book-grid">${cardsHTML}</div>
</main>`;

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${genreLabel}の本屋大賞作品`,
    itemListElement: books.slice(0, 100).map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: b.title,
      url: `${SITE}/year/${b.year}/#r${b.rank}`,
    })),
  };

  return pageShell({
    head,
    breadcrumb: breadcrumbHTML(breadcrumbItems),
    jsonLd: breadcrumbJsonLd(breadcrumbItems),
    extraJsonLd: itemListJsonLd,
    body,
  });
}

// --- トップページ末尾の全作品静的インデックス ---

function buildAllIndexBlock() {
  const byYear = {};
  BOOKS.forEach(b => { (byYear[b.year] = byYear[b.year] || []).push(b); });
  const years = Object.keys(byYear).map(Number).sort((a, b) => b - a);

  const sections = years.map(y => {
    const items = byYear[y].sort((a, b) => a.rank - b.rank).map(b => {
      const label = b.rank <= 10 ? `${b.rank}位` : (b.rank === 11 ? '翻訳賞' : '発掘賞');
      const href = hasBookPage(b) ? bookPageUrl(b) : `/year/${y}/#r${b.rank}`;
      return `<li><a href="${href}">${esc(b.title)} — ${esc(b.author)}（${label}）</a></li>`;
    }).join('\n      ');
    return `    <h3 id="idx-${y}"><a href="/year/${y}/">${y}年</a><a class="idx-goto" href="/year/${y}/">年度ページを見る →</a></h3>
    <ul>
      ${items}
    </ul>`;
  }).join('\n');

  // 年ごとの見出しへ飛ぶ帯。長い一覧の中で目的の年へ一段で移動できるようにする
  const jump = years.map(y => `<a href="#idx-${y}">${y}</a>`).join('');

  return `<nav class="all-index" id="all-index" aria-label="全${BOOKS.length}作品インデックス">
    <h2>全${BOOKS.length}作品インデックス</h2>
    <p class="all-index-note">年をクリックすると、その年の一覧へ移動します。見出しの年からは年度ページへ飛べます。</p>
    <div class="all-index-jump">${jump}</div>
${sections}
    <p class="all-index-top"><a href="#top">↑ ページの先頭へ</a></p>
  </nav>`;
}

function injectYearNav(html) {
  const startMarker = '<!-- YEAR_NAV_START -->';
  const endMarker = '<!-- YEAR_NAV_END -->';
  const s = html.indexOf(startMarker);
  const e = html.indexOf(endMarker);
  if (s < 0 || e < 0) throw new Error('index.html に YEAR_NAV_START/END マーカーが無い');
  return html.slice(0, s + startMarker.length) + '\n' + yearNavHTML(null, { onIndex: true }) + '\n' + html.slice(e);
}

// --- トップの入口（3つの賞・ジャンル・両方に選ばれた作品。2026-09-25） ---

function hubHTML() {
  const load = (f, n) => AW.loadArray(path.join(ROOT, f), n);
  const N = load('naoki.js', 'NAOKI'), A = load('akutagawa.js', 'AKUTAGAWA'), Y = load('yamamoto.js', 'YAMAMOTO');
  const cv = u => (u || '').replace(/zoom=\d/, 'zoom=1').replace('&edge=curl', '');
  const latestOf = list => { const k = Math.max(...list.map(w => w.kai)); return list.filter(w => w.kai === k && w.title); };
  const h1 = BOOKS.find(b => b.year === MAX_YEAR && b.rank === 1);
  const half = h => { const m = String(h).match(/^(\d{4})(上|下)$/); return m ? `${m[1]}年${m[2]}半期` : h; };
  const latestHTML = (img, label, title, author, href) => `<a class="hub-latest" href="${href}">${img ? `<img src="${esc(img)}" alt="『${esc(title)}』の表紙">` : `<span class="hub-ph"><span>${esc(title)}</span></span>`}<span class="hub-latest-txt"><span class="hub-latest-label">${label}</span><span class="hub-latest-title">${esc(title)}</span><span class="hub-latest-author">${esc(author)}</span></span></a>`;
  const panel = (name, who, latest, count, href, sub, book) => `<section class="hub-panel"><h2><a href="${href}">${name}</a></h2><p class="hub-who">${who}</p>${latest}<div class="mini-buy">${miniBuyHTML(book)}</div><p class="hub-count">${count}</p><p class="hub-main"><a href="${href}">${name}の一覧を見る →</a></p><p class="hub-sub">${sub}</p></section>`;
  const nl = latestOf(N)[0], al = latestOf(A)[0], yl = latestOf(Y)[0];
  const decadeLinks = key => [2020, 2010, 2000].map(d => `<a href="/${key}/#d${d}">${d}年代</a>`).join('');
  const panels = [
    panel('本屋大賞', '書店員が選ぶ', latestHTML(cv(h1.coverImg), `${h1.year}年 大賞`, h1.title, h1.author, hasBookPage(h1) ? bookPageUrl(h1) : `/year/${h1.year}/`), `2004年〜${MAX_YEAR}年　全${BOOKS.length}作（ノミネートを含む）`, '#honya', '年別：' + YEARS.slice(0, 3).map(y => `<a href="/year/${y}/">${y}</a>`).join('') + '…', h1),
    panel('直木賞', '作家が選ぶ・エンタメ小説', latestHTML(cv(nl.coverImg), `第${nl.kai}回（${half(nl.half)}）`, nl.title, nl.author, `/naoki/#k${nl.kai}`), `第1回〜第${nl.kai}回　受賞${N.filter(w => w.title).length}作`, '/naoki/', '年代別：' + decadeLinks('naoki') + '…', nl),
    panel('芥川賞', '作家が選ぶ・純文学の新人', latestHTML(cv(al.coverImg), `第${al.kai}回（${half(al.half)}）`, al.title, al.author, `/akutagawa/#k${al.kai}`), `第1回〜第${al.kai}回　受賞${A.filter(w => w.title).length}作`, '/akutagawa/', '年代別：' + decadeLinks('akutagawa') + '…', al),
    panel('山本周五郎賞', '作家が選ぶ・物語の面白さ', latestHTML(cv(yl.coverImg), `第${yl.kai}回（${yl.half}年）`, yl.title, yl.author, `/yamamoto/#k${yl.kai}`), `第1回〜第${yl.kai}回　受賞${Y.filter(w => w.title).length}作`, '/yamamoto/', '年代別：' + decadeLinks('yamamoto') + '…', yl),
  ].join('');
  const genres = GN.GENRES.map(g => `<a class="genre-tile" href="/genre/${g.slug}/"><span class="gt-name">${g.label}</span><span class="gt-desc">${g.desc}</span><span class="gt-count">${GENRE_INFO.counts[g.slug] || 0}冊</span></a>`).join('');
  const na = b => (b.otherAwards || []).filter(x => /^\/(naoki|akutagawa)\//.test(x.href));
  const both = BOOKS.filter(b => na(b).length).sort((a, b) => b.year - a.year);
  const strip = both.map(b => `<a href="${hasBookPage(b) ? bookPageUrl(b) : `/year/${b.year}/#r${b.rank}`}"><span class="hs-img">${b.coverImg ? `<img src="${esc(cv(b.coverImg))}" alt="『${esc(b.title)}』の表紙" loading="lazy">` : ''}</span><span class="hs-t">${esc(b.title)}</span><span class="hs-a">${na(b).map(x => x.label.replace(/ 第\d+回/, '')).join('・')}</span></a>`).join('');
  return `<div class="sec-h"><h2>賞で探す</h2></div>
<div class="hub-grid">${panels}</div>
<p class="hub-more">ミステリーの賞も：<a href="/honkaku/">本格ミステリ大賞</a>・<a href="/suikyo/">日本推理作家協会賞</a>・<a href="/ranpo/">江戸川乱歩賞</a>　<a href="/mystery/">3つの賞をまとめて見る →</a></p>
<p class="hub-more">マンガも：<a href="/manga/">マンガ大賞 歴代大賞作・ノミネート作（2008年〜）</a></p>
<div class="sec-h" id="genres"><h2>ジャンルで探す</h2></div>
<div class="genre-grid">${genres}</div>
<div class="sec-h"><h2>本屋大賞と、直木賞・芥川賞の両方に選ばれた${both.length}作</h2></div>
<div class="hub-strip">${strip}</div>
<p class="hub-note"><a href="https://soranoshita.com/2026/09/25/honya-taisho-naoki-akutagawa/">この${both.length}作の読みどころをブログで紹介しています →</a></p>`;
}

function injectAllIndex() {
  const p = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(p, 'utf8');
  html = injectYearNav(html);
  html = html.replace(/<!-- HUB_START -->[\s\S]*?<!-- HUB_END -->/, () => '<!-- HUB_START -->\n' + hubHTML() + '\n<!-- HUB_END -->');
  html = html.replace(/href="assets\/style\.css(\?v=[^"]*)?"/, 'href="assets/style.css?v=' + CSS_VER + '"');
  const startMarker = '<!-- ALL_INDEX_START -->';
  const endMarker = '<!-- ALL_INDEX_END -->';
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx < 0 || endIdx < 0) {
    throw new Error('index.html に ALL_INDEX_START/END マーカーが無い');
  }
  const block = buildAllIndexBlock();
  const before = html.slice(0, startIdx + startMarker.length);
  const after = html.slice(endIdx);
  html = before + '\n' + block + '\n' + after;
  fs.writeFileSync(p, html);
  console.log('index.html: 全作品インデックスを注入（' + BOOKS.length + '件）');
}

const AWARD_URLS = [];

// --- sitemap.xml ---

// 更新日は、中身が変わったページだけ今日にする（2026-12-24）。以前は組み立てるたびに全ページが今日になっていた。
// 組み立てる前のページと見比べる。CSSの版とリンクのrelの違いは、中身の変更に数えない。
const pageFile = u => path.join(ROOT, u.slice(SITE.length), 'index.html');
const pageHash = u => { const f = pageFile(u); return fs.existsSync(f) ? sha(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/style\.css\?v=[^"]*/g, 'style.css').replace(/rel="sponsored noopener"/g, 'rel="noopener"').replace(/<nav class="footer-links"[\s\S]*?<\/nav>/, '').replace(/<div class="cover-credit">[\s\S]*?<\/div>/, '').replace(/<a class="gbooks-link"[\s\S]*?<\/a>/, '')) : ''; };
const OLD_PAGES = new Map();
function snapshotPages() {
  const f = path.join(ROOT, 'sitemap.xml');
  if (!fs.existsSync(f)) return;
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) OLD_PAGES.set(m[1], { date: m[2], hash: pageHash(m[1]) });
}

function buildSitemap() {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 日本時間
  const lastmod = u => { const o = OLD_PAGES.get(u); return o && o.hash === pageHash(u) ? o.date : today; };
  const urls = [`${SITE}/`];
  if (UPCOMING) urls.push(`${SITE}/year/${UPCOMING.year}/`);
  YEARS.forEach(y => urls.push(`${SITE}/year/${y}/`));
  GENRE_INFO.urls.forEach(u => urls.push(u));
  BOOKS.filter(hasBookPage).forEach(b => urls.push(SITE + bookPageUrl(b)));
  AWARD_URLS.forEach(u => urls.push(u));

  const body = urls.map(u => `  <url>
    <loc>${u}</loc>
    <lastmod>${lastmod(u)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${u === `${SITE}/` ? '1.0' : '0.7'}</priority>
  </url>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);
  console.log('sitemap.xml:', urls.length, '件');
}

// --- 実行 ---

function main() {
  snapshotPages();
  const XREF = AW.crossRefs(ROOT);
  BOOKS.forEach(b => { const x = XREF[b.year + '-' + b.rank]; if (x) b.otherAwards = x; });
  fs.mkdirSync(path.join(ROOT, 'year'), { recursive: true });
  YEARS.forEach(y => {
    const dir = path.join(ROOT, 'year', String(y));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildYearPage(y));
  });
  if (UPCOMING) {
    const dir = path.join(ROOT, 'year', String(UPCOMING.year));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildUpcomingPage());
  }
  console.log('year/: ' + YEARS.length + 'ページ生成');


  NX.setPool(BOOKS.filter(hasBookPage).map(b => ({
    url: bookPageUrl(b), title: b.title, author: b.author, cover: R.coverUrlFor(b), group: 'honya', year: b.year, genre: b.genre, top: b.rank === 1,
    label: b.year + '年本屋大賞 ' + rankLabel(b.rank),
  })).concat(AW.nextItems(ROOT)));
  buildBookPages();
  // ジャンルページは3つの賞をまたいで作る（genres.js、2026-09-25）。otherAwards を付けたあとに作る
  GENRE_INFO = GN.buildGenrePages({ esc, headHTML, pageShell, breadcrumbHTML, breadcrumbJsonLd, R, SITE, BOOKS, hasBookPage, bookPageUrl, miniBuyHTML, ROOT });
  const AWCTX = { esc, headHTML, pageShell, breadcrumbHTML, breadcrumbJsonLd, R, SITE, BOOKS, hasBookPage, bookPageUrl, ROOT, parseContent, blockMd, checkedOn: '2026年9月24日' };
  AWARD_URLS.push(...Object.keys(AW.AWARDS).map(k => AW.buildAwardPage(k, AWCTX)));
  Object.keys(AW.AWARDS).forEach(k => AWARD_URLS.push(...AW.buildWorkPages(k, AWCTX)));
  Object.keys(AW.GROUPS).forEach(g => AWARD_URLS.push(AW.buildGroupPage(g, AWCTX)));
  injectAllIndex();
  buildSitemap();

  console.log('完了。');
}

main();

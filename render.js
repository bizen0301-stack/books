// 本屋大賞ガイド 共通レンダリング関数。
// ブラウザ(<script src="render.js">)とNode(build.js からの require)の両方から使う。
// カード・購入リンク・ジャンルのスラッグ対応は、ここ一箇所だけに持つ
// (index.html・year/*・genre/* が別々に持つと、後から仕様がずれる)。

(function (root) {
  // Google Analytics (GA4) 計測タグ。全ページがrender.jsを読み込むため、ここに1回だけ追加する。
  // 本番の books.soranoshita.com だけで計測する。Cloudflare の仮アドレス（*.pages.dev）には
  // データセンターのボットが来て数字を汚していたため（2026-10-08、米国アクセスの半分がpages.dev）。
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && location.hostname === 'books.soranoshita.com') {
          window.dataLayer = window.dataLayer || [];
          function gtag(){ window.dataLayer.push(arguments); }
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', 'G-TFW2XGX35G');
          const gaScript = document.createElement('script');
          gaScript.async = true;
          gaScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-TFW2XGX35G';
          document.head.appendChild(gaScript);
    }
  
  const AMAZON_TAG = 'soranoshita-books-22';
  // 作品ページの購入ボタンのすぐ下に出す一文（本屋大賞は build.js、ほかの賞は awards.js から使う）
  const BUY_NOTE = '<p class="buy-note">本のリンクから買ってもらえると、少しだけ紹介料が入ります。</p>';
  const RAKUTEN_TAG = '1baffa53.9767f76d.1baffa54.f4870c64';

  // ジャンルの日本語名 → URLスラッグ。後から日本語名を変えてもURLは変わらない。
  const GENRE_SLUGS = {
    'ヒューマン': 'human',
    'ミステリ': 'mystery',
    '青春': 'youth',
    'お仕事': 'work',
    'SF': 'sf',
    '歴史': 'history',
  };
  // 表示名（2026-09-25 ジャンルを3つの賞共通の8分類にした。data.js の値とURLのスラッグは変えない）
  const GENRE_DISPLAY = { 'ヒューマン': '家族・人間ドラマ', 'ミステリ': 'ミステリー', 'SF': 'SF・ファンタジー', '歴史': '時代・歴史' };
  const GENRE_LABELS = Object.fromEntries(Object.entries(GENRE_SLUGS).map(([k, v]) => [v, k]));

  // kindleAsinは、確認済みamazonAsin(紙の本)の商品ページ上に表示される
  // フォーマット切り替え(Kindle版スワッチ)からASINを取得している(2026-09-14)。
  // 無い場合は検索結果へフォールバックし、リンク切れを起こさない。
  function getAmazonKindleLink(b) {
    if (b && b.kindleAsin) {
      return `https://www.amazon.co.jp/dp/${b.kindleAsin}/?tag=${AMAZON_TAG}`;
    }
    return `https://www.amazon.co.jp/s?k=${encodeURIComponent(b.title + ' ' + b.author)}&i=digital-text&tag=${AMAZON_TAG}&linkCode=as2`;
  }
  // amazonAsinはISBN10をAmazon.co.jpの実商品ページで一件ずつ照合し、
  // 一致が確認できたものだけをdata.jsに書き込んでいる(2026-09-12)。
  // 無い場合は検索結果へフォールバックし、リンク切れを起こさない。
  function getAmazonPaperLink(b) {
    if (b && b.amazonAsin) {
      return `https://www.amazon.co.jp/dp/${b.amazonAsin}/?tag=${AMAZON_TAG}`;
    }
    return `https://www.amazon.co.jp/s?k=${encodeURIComponent(b.title + ' ' + b.author)}&tag=${AMAZON_TAG}`;
  }
  // rakutenUrl は、ブログ「あの空の下」のRinkerに登録済みの楽天商品ページを流用したもの(2026-09-16 シゲ指示)。
  // トラッキングIDはbooks側(RAKUTEN_TAG)を使う。無い作品は従来どおり検索結果へ。
  function getRakutenLink(title, author, b) {
    if (b && b.rakutenUrl) {
      return `https://hb.afl.rakuten.co.jp/hgc/${RAKUTEN_TAG}/?pc=${encodeURIComponent(b.rakutenUrl)}`;
    }
    return `https://hb.afl.rakuten.co.jp/hgc/${RAKUTEN_TAG}/?pc=https%3A%2F%2Fsearch.rakuten.co.jp%2Fsearch%2Fmall%2F${encodeURIComponent(title + ' ' + author)}%2F-%2F%3Fsid%3D213310`;
  }
  // audibleAsinは「Amazon.co.jp側のAudible版ASIN」であることに注意(2026-09-14)。
  // audible.co.jpの商品ASINとは別物で、そちらをここに書くとamazon.co.jp/dp/では404になる。
  // 取得は紙の商品ページの形式スイッチ(ref=tmm_aud_swatch)から。出てこない場合は
  // amazon.co.jp/s?k=書名&i=audible で拾う。全件で着地を確認済み。
  // 複数巻ものは1巻(または上巻)を指す。無い場合は検索結果へフォールバックする。
  function getAmazonAudibleLink(b) {
    if (b && b.audibleAsin) {
      return `https://www.amazon.co.jp/dp/${b.audibleAsin}/?tag=${AMAZON_TAG}`;
    }
    return `https://www.amazon.co.jp/s?k=${encodeURIComponent(b.title + ' ' + b.author + ' Audible')}&i=audible&tag=${AMAZON_TAG}`;
  }

  // 気分タグは、作品ページの「読者の受け止め方」に根拠があるものだけ data.js の moods に書いている（2026-09-25）。
  // 以前はジャンルから機械的に付けていたが、根拠のない「#泣ける」が出るのでやめた。
  function getMoodsForBook(b) {
    return (b && b.moods) ? b.moods.slice() : [];
  }

  function rankBadgeHTML(r) {
    if (r === 11) return `<div class="rank-badge rn">翻訳賞</div>`;
    if (r === 12) return `<div class="rank-badge rn">発掘賞</div>`;
    if (r === 1) return `<div class="rank-badge r1"><span class="crown">👑</span><span class="txt">大賞</span></div>`;
    return `<div class="rank-badge rn">${r}位</div>`;
  }

  // かつてはcoverImgが空のとき openBD の書影URLを機械的に組み立てて試していたが、
  // 2026-09-12に127件を実際に検証したところ123件(96%)が404で、無駄なリクエストに
  // なっていることが分かった(表示自体はプレースホルダーカードで壊れず済んでいた)。
  // 実在を確認できた4件だけdata.jsのcoverImgに直接書いたので、ここでの推測は行わない。
  function coverUrlFor(b) {
    return b.coverImg || '';
  }

  // idAttr: 年度ページで `<article id="r1">` のようにアンカーを付けたいときに渡す。
  // トップページのJS描画では使わない(渡さなければ何も付かない)。
  function cardHTML(b, opts) {
    if (!b) return '';
    opts = opts || {};
    const isTop = b.rank === 1;
    const isDept = b.rank >= 11;
    const mediaBadgeHTML = b.media ? `<span class="media-badge">🎬 ${b.media}</span>` : '';
    const moods = getMoodsForBook(b);
    const moodBadgeHTML = moods.length ? `<span class="mood-badge">#${moods[0]}</span>` : '';
    const audibleButtonHTML = b.audible ? `<a class="btn-link btn-audible" href="${getAmazonAudibleLink(b)}" target="_blank" rel="sponsored noopener">🎧 Audible版</a>` : '';

    const finalCoverUrl = coverUrlFor(b);
    const coverHTML = finalCoverUrl ? `<img src="${finalCoverUrl}" alt="${b.title}" loading="lazy">` : '';
    const idAttr = opts.id ? ` id="${opts.id}"` : '';
    // 作品ページがある本には「詳しく見る」を出す。build.js からは opts.detailUrl、ブラウザでは pages.js の BOOK_PAGES を見る
    let detailUrl = opts.detailUrl || '';
    if (!detailUrl && typeof BOOK_PAGES !== 'undefined' && BOOK_PAGES) detailUrl = BOOK_PAGES[b.year + '-' + b.rank] || '';
    const detailHTML = detailUrl ? `<a class="card-detail" href="${detailUrl}">詳しく見る →</a>` : '';

    const coverTag = detailUrl ? 'a' : 'div';
    const coverTagAttrs = detailUrl ? ` href="${detailUrl}" aria-label="${b.title}の作品ページを見る"` : '';

    return `
<article class="card${isTop ? ' rank-1' : ''}" data-year="${b.year}" data-rank="${b.rank}"${idAttr}>
  <${coverTag} class="cover-wrap"${coverTagAttrs}>
    ${rankBadgeHTML(b.rank)}
    <div class="year-badge">${b.year}年</div>
    <div class="placeholder">
      <span class="placeholder-title">${b.title}</span>
      <span class="placeholder-author">${b.author}</span>
    </div>
    ${coverHTML}
  </${coverTag}>
  <div class="card-body">
    <div class="tag-container">
      <span class="genre-badge">${isDept ? '部門賞' : (GENRE_DISPLAY[b.genre] || b.genre)}</span>
      ${moodBadgeHTML}
      ${mediaBadgeHTML}
    </div>
    <div class="book-title">${b.title}</div>
    <div class="book-author">${b.author} 著</div>
    ${b.otherAwards ? b.otherAwards.map(x => `<a class="card-other-award" href="${x.href}">${x.label}も受賞</a>`).join('') : ''}
    ${b.synopsis ? `<p class="synopsis">${b.synopsis}</p>` : ''}
    ${detailHTML}
  </div>
  <div class="card-foot">
    <div class="btn-group-main">
      <a class="btn-link btn-kindle" href="${getAmazonKindleLink(b)}" target="_blank" rel="sponsored noopener">📱 Kindle版</a>
      <a class="btn-link btn-rakuten" href="${getRakutenLink(b.title, b.author, b)}" target="_blank" rel="sponsored noopener">🔴 楽天ブックス</a>
    </div>
    <div class="btn-group-sub">
      ${audibleButtonHTML}
      <a class="btn-link btn-paper" href="${getAmazonPaperLink(b)}" target="_blank" rel="sponsored noopener">📖 紙の本</a>
    </div>
  </div>
</article>`;
  }

  const api = {
    AMAZON_TAG,
    BUY_NOTE,
    RAKUTEN_TAG,
    GENRE_SLUGS,
    GENRE_LABELS,
    getAmazonKindleLink,
    getAmazonPaperLink,
    getRakutenLink,
    getAmazonAudibleLink,
    getMoodsForBook,
    rankBadgeHTML,
    coverUrlFor,
    cardHTML,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    Object.assign(root, api);
  }
})(typeof window !== 'undefined' ? window : globalThis);

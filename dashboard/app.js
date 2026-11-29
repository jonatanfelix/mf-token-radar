// Token Radar's static page. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// a sortable, filterable board and a full detail view for every protocol. No fetch, no framework, no
// network: every byte it shows is in data.js. The value curve and its out-of-sample validation are
// fitted by lib/model.ts from the snapshot's own tokenised protocols on every run; the page renders
// them, the blind band they imply and the arithmetic FARM/THIN/SKIP verdict. The numbered farm steps
// come from data.js, generated from the protocol's own category, chains, TVL, age and 7-day change.
// The page renders the steps and their cost and time; it does not re-invent them.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var root = document.getElementById('app');
  if (!DATA) {
    root.textContent = 'Token Radar: data.js is missing. Run main.ts first.';
    return;
  }

  var MODEL = DATA.model;
  var PRE = DATA.rows.map(function (r) { return Object.assign({}, r, { status: 'pre' }); });
  var LIVE = DATA.live.map(function (r) { return Object.assign({}, r, { status: 'live' }); });
  var ALL = PRE.concat(LIVE);
  var COUNTS = { pre: PRE.length, live: LIVE.length, all: ALL.length };
  var MAX_VALUE = PRE.length ? PRE[0].implied_value_usd : 1;

  var S = { q: '', category: 'all', chain: 'all', status: 'pre', watch: false, sort: 'implied', dir: -1, slug: null };

  var usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtFull(n) {
    return n === null || n === undefined || !isFinite(n) ? '—' : usdFull.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unlisted';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtDate(iso) {
    if (!iso) return 'not recorded';
    var bits = iso.split('-');
    if (bits.length !== 3) return iso;
    return Number(bits[2]) + ' ' + (MONTHS[Number(bits[1]) - 1] || bits[1]) + ' ' + bits[0];
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pctDelta(a, b) { return a === 0 ? 0 : ((b - a) / a) * 100; }

  // The same arithmetic as lib/model.ts, run again over the snapshot fields the row carries.
  function recompute(row) {
    var growth = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var weekly = clamp(growth / 100, -MODEL.growth_clamp, MODEL.growth_clamp);
    var g = Math.pow(1 + MODEL.growth_weeks * weekly, MODEL.curve.b);
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var s = MODEL.seasoning_young + (1 - MODEL.seasoning_young) * (clamp(age, 0, MODEL.seasoning_days) / MODEL.seasoning_days);
    var curve = Math.pow(10, MODEL.curve.a + MODEL.curve.b * Math.log10(row.tvl_usd));
    return { curve: curve, growth: g, seasoning: s, multiple: (curve * g * s) / row.tvl_usd, implied: Math.max(1, Math.round(curve * g * s)) };
  }
  function miss(n) { return '×' + (n === null || n === undefined ? '—' : Number(n).toFixed(2)); }
  function share(n) { return n === null || n === undefined ? '—' : Math.round(n * 100) + '%'; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'checked') node.checked = true;
        else if (k === 'selected') node.selected = true;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }
  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(node, c); }); return; }
    if (typeof child === 'number') { node.appendChild(document.createTextNode(String(child))); return; }
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  // ------------------------------------------------------------------ routing

  var SORTS = ['rank', 'name', 'tvl', 'growth', 'age', 'model', 'implied'];
  function parseHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    S.q = params.get('q') || '';
    S.category = params.get('category') || 'all';
    S.chain = params.get('chain') || 'all';
    S.status = params.get('status') === 'live' || params.get('status') === 'all' ? params.get('status') : 'pre';
    S.watch = params.get('watch') === '1';
    S.sort = SORTS.indexOf(params.get('sort') || '') >= 0 ? params.get('sort') : 'implied';
    S.dir = params.get('dir') === 'asc' ? 1 : -1;
    S.slug = params.get('p') || null;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (S.q) params.set('q', S.q);
    if (S.category !== 'all') params.set('category', S.category);
    if (S.chain !== 'all') params.set('chain', S.chain);
    if (S.status !== 'pre') params.set('status', S.status);
    if (S.watch) params.set('watch', '1');
    if (S.sort !== 'implied') params.set('sort', S.sort);
    if (S.dir === 1) params.set('dir', 'asc');
    if (S.slug) params.set('p', S.slug);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }
  function goHome() {
    S.slug = null;
    writeHash();
    render();
    window.scrollTo(0, 0);
  }
  function openDetail(slug) {
    S.slug = slug;
    writeHash();
    render();
    window.scrollTo(0, 0);
  }
  function findRow(slug) {
    for (var i = 0; i < PRE.length; i++) if (PRE[i].slug === slug) return PRE[i];
    for (var j = 0; j < LIVE.length; j++) if (LIVE[j].slug === slug) return LIVE[j];
    return null;
  }

  // ------------------------------------------------------------------ shared chrome

  function topbar(withBack) {
    return el('header', { class: 'topbar' },
      el('a', { class: 'brand', href: '#', onclick: function (e) { e.preventDefault(); goHome(); } },
        el('span', { class: 'mark', 'aria-hidden': 'true' }, el('i'), el('i')),
        el('span', { class: 'brand-text' }, el('b', { text: 'TOKEN RADAR' }), el('span', { text: 'pre-launch intelligence' }))
      ),
      el('div', { class: 'top-meta' },
        el('span', { class: 'data-pill', text: 'snapshot ' + DATA.as_of }),
        el('span', { class: 'data-pill', text: 'model ' + DATA.model_version }),
        withBack
          ? el('a', { class: 'back', href: '#', onclick: function (e) { e.preventDefault(); goHome(); } }, '← back to board')
          : el('span', { class: 'source', text: 'DefiLlama protocol index' })
      )
    );
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('p', null,
        'Implied value is a model, not a price. Snapshot ', DATA.as_of, ' · ', DATA.protocols_size,
        ' protocols read · ', DATA.watchlist_size, ' on the watchlist · model ', DATA.model_version, '. ',
        'The watchlist is the floor, not the ceiling.'
      ),
      el('p', { class: 'foot-right', text: 'Read the formula on every row before you farm it.' })
    );
  }

  // ------------------------------------------------------------------ board

  function hero() {
    var stat = function (value, label) {
      return el('div', { class: 'stat' }, el('b', { class: 'mono', text: String(value) }), el('span', { text: label }));
    };
    return el('section', { class: 'brief' },
      el('div', { class: 'intro' },
        el('p', { class: 'kicker' }, 'MISSING-TOKEN RADAR / ', el('b', { text: String(DATA.board_size) }), ' LAUNCH CANDIDATES'),
        el('h1', null, 'The token before ', el('em', null, 'the token.')),
        el('p', { class: 'lede' },
          'A log-log curve fitted from the snapshot’s own tokenised protocols, bent by seven-day growth and seasoned by time with no token, estimates a token before it exists. ',
          'The watchlist is the floor: the board adds ', el('b', { text: String(DATA.early_size) }), ' candidates it left out, ',
          el('b', { text: String(DATA.below_floor_size) }), ' of them below its floor.'
        ),
        el('div', { class: 'statline' },
          stat(DATA.watchlist_size, 'watchlist covered'),
          stat(DATA.board_size, 'no-token candidates'),
          stat(DATA.below_floor_size, 'below the floor'),
          stat(miss(MODEL.validation.loo_median_miss), 'blind median miss'),
          stat(DATA.live_size, 'tokens already trading')
        )
      ),
      modelCard()
    );
  }

  function modelCard() {
    var C = MODEL.curve;
    var V = MODEL.validation;
    var K = MODEL.cleaning;
    var constant = function (value, label, note) {
      return el('div', { class: 'constant' },
        el('b', { class: 'mono', text: value }),
        el('span', { class: 'constant-label', text: label }),
        el('span', { class: 'constant-note', text: note })
      );
    };
    return el('section', { class: 'model-card', 'aria-labelledby': 'model-title' },
      el('div', { class: 'model-head' },
        el('span', { class: 'card-tag', text: 'FITTED VALUE CURVE / ' + DATA.model_version }),
        el('h2', { id: 'model-title', text: 'The curve is fitted from this snapshot.' })
      ),
      el('div', { class: 'formula' },
        el('span', { class: 'formula-label', text: 'implied =' }),
        el('code', null,
          '10^(', el('b', { text: C.a.toFixed(3) }), ' + ', el('b', { text: C.b.toFixed(3) }),
          '·log₁₀ TVL) × growth × seasoning'
        )
      ),
      el('div', { class: 'constants' },
        constant(String(C.n) + ' comps', 'fitted every run', 'of ' + K.tokenised + ' tokenised: ' + (K.missing + K.bridges + K.versioned + K.extreme_ratio) + ' cleaned out'),
        constant(C.a.toFixed(3), 'intercept a', 'log₁₀ mcap at TVL 1'),
        constant(C.b.toFixed(3), 'slope b', 'mcap elasticity to TVL'),
        constant(C.r2.toFixed(2), 'R² in sample', 'the rest is the market')
      ),
      el('div', { class: 'valid' },
        el('span', { class: 'card-tag', text: 'BLIND TEST, OUT OF SAMPLE' }),
        el('p', { class: 'valid-row mono' },
          '5-fold ' + miss(V.fold_median_miss) + ' · LOO ' + miss(V.loo_median_miss) + ' · time-split ' + miss(V.time_cutoff ? V.time_median_miss : null),
          el('br'),
          'within 3× ' + share(V.loo_within_3x) + ' · blind band ' + miss(V.loo_p10) + '–' + miss(V.loo_p90)
        )
      ),
      el('p', { class: 'model-note' },
        'growth = (1 + ' + MODEL.growth_weeks + '×clamp(7d/100, ±' + MODEL.growth_clamp + '))^b · seasoning = ' + MODEL.seasoning_young + '→1.00 over ' + Math.round(MODEL.seasoning_days / 365) + ' years. ',
        'What it cannot know: whether or when a token is issued, its supply, its unlocks, or the market it meets on listing day. The band is that blindness.'
      )
    );
  }

  function categories() {
    var seen = {};
    ALL.forEach(function (r) { seen[r.category || 'Other'] = (seen[r.category || 'Other'] || 0) + 1; });
    return Object.keys(seen).sort(function (a, b) { return a.localeCompare(b); }).map(function (c) { return { name: c, count: seen[c] }; });
  }
  function chains() {
    var seen = {};
    ALL.forEach(function (r) { (r.chains || []).forEach(function (c) { seen[c] = (seen[c] || 0) + 1; }); });
    return Object.keys(seen).sort(function (a, b) { return seen[b] - seen[a] || a.localeCompare(b); }).map(function (c) { return { name: c, count: seen[c] }; });
  }
  var CATEGORIES = categories();
  var CHAINS = chains();

  function controls() {
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Name, category, chain or slug', value: S.q, autocomplete: 'off' });
    search.addEventListener('input', function () { S.q = search.value; writeHash(); renderTable(); });

    var category = el('select', { id: 'category' }, el('option', { value: 'all', text: 'All categories' }),
      CATEGORIES.map(function (c) { return el('option', { value: c.name, text: c.name + ' (' + c.count + ')', selected: c.name === S.category }); }));
    category.value = S.category;
    category.addEventListener('change', function () { S.category = category.value; writeHash(); renderTable(); });

    var chain = el('select', { id: 'chain' }, el('option', { value: 'all', text: 'All chains' }),
      CHAINS.map(function (c) { return el('option', { value: c.name, text: c.name + ' (' + c.count + ')', selected: c.name === S.chain }); }));
    chain.value = S.chain;
    chain.addEventListener('change', function () { S.chain = chain.value; writeHash(); renderTable(); });

    var status = function (value, label) {
      return el('button', {
        type: 'button', class: 'seg', 'aria-pressed': S.status === value ? 'true' : 'false',
        onclick: function () { S.status = value; if (value === 'live') S.watch = false; writeHash(); render(); }
      }, label, el('span', { class: 'seg-count', text: String(COUNTS[value]) }));
    };

    var watch = el('input', { type: 'checkbox', id: 'watch', checked: S.watch });
    watch.addEventListener('change', function () { S.watch = watch.checked; writeHash(); render(); });

    var active = S.q !== '' || S.category !== 'all' || S.chain !== 'all' || S.status !== 'pre' || S.watch;
    var reset = el('button', {
      type: 'button', class: 'reset', text: 'Reset filters', disabled: active ? null : true,
      onclick: function () {
        S.q = ''; S.category = 'all'; S.chain = 'all'; S.status = 'pre'; S.watch = false;
        S.sort = 'implied'; S.dir = -1; writeHash(); render();
      }
    });

    return el('section', { class: 'controls', 'aria-label': 'Filter the board' },
      el('div', { class: 'field grow' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), category),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Token status' }),
        el('div', { class: 'segmented' }, status('pre', 'No token'), status('live', 'Trades'), status('all', 'All'))),
      el('div', { class: 'field' },
        el('span', { class: 'field-label', text: 'Watchlist' }),
        el('label', { class: 'check', for: 'watch' }, watch, el('span', { text: 'Only the ' + DATA.watchlist_size + ' watchlist protocols' }))
      ),
      el('div', { class: 'field field-end' }, el('span', { class: 'field-label', text: ' ' }), reset)
    );
  }

  function filteredRows() {
    var q = S.q.trim().toLowerCase();
    return ALL.filter(function (r) {
      if (S.status !== 'all' && r.status !== S.status) return false;
      if (S.watch && !(r.status === 'pre' && r.watchlist)) return false;
      if (S.category !== 'all' && (r.category || 'Other') !== S.category) return false;
      if (S.chain !== 'all' && (r.chains || []).indexOf(S.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' '), r.symbol || '', r.gecko_id || ''].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedRows(list) {
    return list.slice().sort(function (a, b) {
      if (S.status === 'all' && a.status !== b.status) return a.status === 'pre' ? -1 : 1;
      var av, bv;
      if (S.sort === 'rank') { av = a.status === 'pre' ? a.rank : 1e9; bv = b.status === 'pre' ? b.rank : 1e9; }
      else if (S.sort === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (S.sort === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (S.sort === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (S.sort === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (S.sort === 'model') { av = a.status === 'pre' ? a.model.multiple : 0; bv = b.status === 'pre' ? b.model.multiple : 0; }
      else { av = a.status === 'pre' ? a.implied_value_usd : (a.mcap_usd || 0); bv = b.status === 'pre' ? b.implied_value_usd : (b.mcap_usd || 0); }
      if (av < bv) return -S.dir;
      if (av > bv) return S.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function sortBy(key) {
    if (S.sort === key) S.dir = -S.dir;
    else { S.sort = key; S.dir = key === 'rank' || key === 'name' || key === 'age' ? 1 : -1; }
    writeHash();
    renderTable();
  }
  function th(key, label, cls) {
    var active = S.sort === key;
    return el('th', {
      scope: 'col', class: cls || '', 'aria-sort': active ? (S.dir === 1 ? 'ascending' : 'descending') : 'none'
    }, el('button', { type: 'button', class: 'sort' + (active ? ' active' : ''), onclick: function () { sortBy(key); } },
      label, el('span', { class: 'arrow', 'aria-hidden': 'true', text: active ? (S.dir === 1 ? '↑' : '↓') : '↕' })));
  }

  function rowNode(r) {
    var isPre = r.status === 'pre';
    var vals = isPre ? recompute(r) : null;
    var growthClass = r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'pos' : 'neg';
    var tags = [];
    if (isPre && r.watchlist) tags.push(el('span', { class: 'tag watch', text: 'watchlist' }));
    if (isPre && r.below_floor) tags.push(el('span', { class: 'tag floor', text: 'below floor' }));

    var modelCell;
    if (isPre) {
      modelCell = el('td', { class: 'model-cell' },
        el('div', { class: 'mono factors' }, 'curve × ', r.model.growth_multiplier.toFixed(2), ' × ', r.model.seasoning_multiplier.toFixed(2)),
        el('div', { class: 'mini' }, 'multiple ', r.model.multiple.toFixed(4), '× TVL')
      );
      modelCell.title = 'implied = round(10^(a + b·log10 TVL) × growth × seasoning); growth ' + r.model.growth_multiplier + ', seasoning ' + r.model.seasoning_multiplier;
    } else {
      var ratio = r.tvl_usd > 0 && r.mcap_usd !== null ? (r.mcap_usd / r.tvl_usd).toFixed(1) + '×' : '—';
      modelCell = el('td', { class: 'model-cell' },
        el('div', { class: 'mono factors' }, 'mcap ÷ TVL'),
        el('div', { class: 'mini' }, ratio, ' market')
      );
    }

    var value;
    if (isPre) {
      value = el('td', { class: 'value-cell' },
        el('div', { class: 'value-line' }, el('b', { class: 'mono', text: fmtUsd(r.implied_value_usd) })),
        el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / MAX_VALUE) * 100)) + '%' }))
      );
      value.title = 'blind band ' + fmtUsd(r.implied_low_usd) + ' to ' + fmtUsd(r.implied_high_usd) + ': P10–P90 of the leave-one-out miss';
    } else {
      value = el('td', { class: 'value-cell' }, el('div', { class: 'value-line' }, el('b', { class: 'mono', text: fmtUsd(r.mcap_usd) })), el('div', { class: 'mini', text: 'market cap' }));
    }

    var farmCell = isPre
      ? el('td', { class: 'farm-cell' },
          el('div', { class: 'farm-summary', title: r.farm_meta.summary, text: r.farm_meta.summary }))
      : el('td', { class: 'farm-cell' }, el('div', { class: 'mono muted' }, '—'), el('div', { class: 'mini' }, 'no launch'));

    var tr = el('tr', {
      class: 'row' + (isPre ? '' : ' live-row'), tabindex: '0',
      'data-slug': r.slug,
      onclick: function () { openDetail(r.slug); },
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
    },
      el('td', { class: 'rank-cell' }, el('span', { class: 'mono', text: isPre ? '#' + pad2(r.rank) : '—' })),
      el('td', { class: 'proto-cell' },
        el('div', { class: 'proto-head' }, el('b', { text: r.name }), tags),
        el('div', { class: 'proto-sub' },
          el('span', { text: r.category || 'Other' }),
          el('span', { class: 'dot', 'aria-hidden': 'true' }),
          el('span', { text: (r.chains && r.chains.length ? r.chains.slice(0, 2).join(' · ') : 'chain not recorded') + (r.chains && r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') })
        )
      ),
      el('td', { class: 'mono num', text: fmtUsd(r.tvl_usd) }),
      el('td', { class: 'mono num ' + growthClass, text: fmtPct(r.change_7d) }),
      el('td', { class: 'mono num', text: fmtAge(r.age_days) }),
      modelCell,
      farmCell,
      value,
      el('td', { class: 'token-cell' }, el('span', { class: 'status ' + (isPre ? 'no-token' : 'trades'), text: isPre ? 'NO TOKEN' : 'TRADES' }))
    );
    return tr;
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    var C = MODEL.curve;
    var V = MODEL.validation;
    var caption = el('caption', { class: 'table-caption' },
      el('span', { class: 'caption-tag', text: 'READ THE FORMULA ON EVERY ROW' }),
      el('span', null,
        'implied = round(10^(', el('b', { text: C.a.toFixed(3) }), ' + ', el('b', { text: C.b.toFixed(3) }), '·log₁₀ TVL) × growth × seasoning) · fitted on ', String(C.n), ' cleaned comps, R² ', C.r2.toFixed(2),
        ' · blind: LOO ', miss(V.loo_median_miss), ', within 3× ', share(V.loo_within_3x), ', band ', miss(V.loo_p10), '–', miss(V.loo_p90),
        ' · verdict = net = ', String(MODEL.farm.airdrop_share * 100), '% × implied − capital − gas. The detail view carries the whole working.'
      )
    );

    var table = el('table', null,
      caption,
      el('thead', null, el('tr', null,
        th('rank', '#', 'rank-col'),
        th('name', 'Protocol'),
        th('tvl', 'TVL', 'num-head'),
        th('growth', '7d', 'num-head'),
        th('age', 'Age', 'num-head'),
        th('model', 'Model multiple'),
        el('th', { scope: 'col', class: 'farm-col', text: 'Farm plan' }),
        th('implied', 'Implied value', 'num-head'),
        el('th', { scope: 'col', class: 'token-col', text: 'Token' })
      )),
      el('tbody', null, list.map(rowNode))
    );

    return el('section', { class: 'table-panel', 'aria-labelledby': 'board-title' },
      el('div', { class: 'panel-head' },
        el('div', null,
          el('h2', { id: 'board-title', text: S.status === 'live' ? 'Tokens already trading' : S.status === 'all' ? 'The whole record' : 'The ranked board' }),
          el('p', { class: 'panel-sub', id: 'result-line' })
        ),
        el('div', { class: 'legend' },
          el('span', { class: 'legend-key' }, el('i', { class: 'swatch swatch-lime' }), 'no token'),
          el('span', { class: 'legend-key' }, el('i', { class: 'swatch swatch-mint' }), 'watchlist'),
          el('span', { class: 'legend-key' }, el('i', { class: 'swatch swatch-amber' }), 'below floor')
        )
      ),
      list.length === 0
        ? el('div', { class: 'empty' },
            el('h3', { text: 'No protocol matches those filters' }),
            el('p', { text: 'Clear the search or widen the category, chain or token-status filter.' }),
            el('button', { type: 'button', class: 'reset primary', text: 'Clear all filters', onclick: function () {
              S.q = ''; S.category = 'all'; S.chain = 'all'; S.status = 'pre'; S.watch = false;
              writeHash(); render();
            } }))
        : el('div', { class: 'table-wrap' }, table),
      list.length === 0 ? null : el('div', { class: 'table-foot' },
        el('span', null, 'Click a row for its full model working and its numbered farm plan.'),
        el('span', { class: 'mono', id: 'table-count' })
      )
    );
  }

  function updateResults() {
    var list = filteredRows();
    var line = document.getElementById('result-line');
    if (line) {
      var noun = S.status === 'live' ? 'token-bearing protocols' : S.status === 'all' ? 'protocols' : 'launch candidates';
      line.textContent = 'Showing ' + list.length + ' of ' + (S.status === 'all' ? ALL.length : COUNTS[S.status]) + ' ' + noun + (S.status === 'pre' ? ' · ' + DATA.watchlist_size + ' on the watchlist · ' + DATA.below_floor_size + ' below the floor' : '');
    }
    var count = document.getElementById('table-count');
    if (count) count.textContent = list.length + ' rows';
  }

  function renderTable() {
    var panel = document.querySelector('.table-panel');
    if (!panel) { render(); return; }
    panel.replaceWith(boardTable());
    updateResults();
  }

  function renderBoard() {
    root.textContent = '';
    var shell = el('main', { class: 'shell' },
      topbar(false),
      hero(),
      controls(),
      boardTable(),
      footer()
    );
    root.appendChild(shell);
    updateResults();
  }

  // ------------------------------------------------------------------ detail

  function detailWorking(r) {
    var v = recompute(r);
    var C = MODEL.curve;
    var V = MODEL.validation;
    var growth = r.change_7d === null ? 0 : r.change_7d;
    var age = r.age_days === null ? MODEL.unknown_age_days : r.age_days;
    var line = function (label, value, note, cls) {
      return el('div', { class: 'working-row ' + (cls || '') },
        el('span', { class: 'working-label', text: label }),
        el('span', { class: 'working-value mono', text: value }),
        el('span', { class: 'working-note', text: note })
      );
    };
    return el('section', { class: 'card working-card', 'aria-labelledby': 'working-title' },
      el('div', { class: 'card-head' }, el('span', { class: 'card-tag', text: 'THE ARITHMETIC, FITTED THIS RUN' }), el('h2', { id: 'working-title', text: 'From snapshot fields to implied value' })),
      el('div', { class: 'working-grid' },
        line('TVL', fmtFull(r.tvl_usd), 'snapshot tvl_usd'),
        line('curve(TVL)', fmtFull(Math.round(v.curve)), '10^(' + C.a.toFixed(3) + ' + ' + C.b.toFixed(3) + ' × log₁₀ TVL), fitted on ' + C.n + ' cleaned comparables (R² ' + C.r2.toFixed(2) + ')'),
        line('× growth', v.growth.toFixed(4), '1 + ' + MODEL.growth_weeks + ' × clamp(' + growth.toFixed(2) + ' / 100, ±' + MODEL.growth_clamp + '), raised to b'),
        line('× seasoning', v.seasoning.toFixed(4), MODEL.seasoning_young + ' + ' + (1 - MODEL.seasoning_young).toFixed(2) + ' × min(' + age + ', ' + MODEL.seasoning_days + ') / ' + MODEL.seasoning_days),
        line('= implied value', fmtFull(r.implied_value_usd), 'round(' + fmtFull(Math.round(v.curve)) + ' × ' + v.growth.toFixed(4) + ' × ' + v.seasoning.toFixed(4) + ')', 'total'),
        line('blind band', fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd), 'P10–P90 of the leave-one-out miss (' + miss(V.loo_p10) + ' to ' + miss(V.loo_p90) + '): the model refit without the protocol it values', 'band')
      ),
      el('div', { class: 'recompute ' + (v.implied === r.implied_value_usd ? 'ok' : 'bad') },
        v.implied === r.implied_value_usd
          ? 'The page recomputes ' + fmtFull(v.implied) + ' from these rows: the same number board.json carries.'
          : 'The page recomputes ' + fmtFull(v.implied) + ' but board.json carries ' + fmtFull(r.implied_value_usd) + ': the data is stale.'
      )
    );
  }

  function detailSensitivity(r) {
    var base = r.implied_value_usd;
    var plusTvl = recompute({ tvl_usd: r.tvl_usd * 1.1, change_7d: r.change_7d, age_days: r.age_days }).implied;
    var plusGrowth = recompute({ tvl_usd: r.tvl_usd, change_7d: (r.change_7d === null ? 0 : r.change_7d) + 10, age_days: r.age_days }).implied;
    var older = recompute({ tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: (r.age_days === null ? MODEL.unknown_age_days : r.age_days) + 365 }).implied;
    var card = function (label, value, note) {
      return el('div', { class: 'sens' }, el('span', { class: 'sens-label', text: label }), el('b', { class: 'mono', text: value }), el('span', { class: 'mini', text: note }));
    };
    return el('section', { class: 'sens-strip', 'aria-label': 'Model sensitivity' },
      card('TVL +10%', (plusTvl >= base ? '+' : '−') + fmtUsd(Math.abs(plusTvl - base)), pctDelta(base, plusTvl).toFixed(1) + '% implied'),
      card('7d growth +10 points', (plusGrowth >= base ? '+' : '−') + fmtUsd(Math.abs(plusGrowth - base)), pctDelta(base, plusGrowth).toFixed(1) + '% implied'),
      card('One year older', (older >= base ? '+' : '−') + fmtUsd(Math.abs(older - base)), pctDelta(base, older).toFixed(1) + '% implied')
    );
  }

  function factsCard(r) {
    var fact = function (k, v, mono) {
      return el('div', { class: 'fact' }, el('dt', { text: k }), el('dd', { class: mono ? 'mono' : '', text: v }));
    };
    return el('section', { class: 'card facts-card', 'aria-labelledby': 'facts-title' },
      el('div', { class: 'card-head' }, el('span', { class: 'card-tag', text: 'SNAPSHOT FIELDS' }), el('h2', { id: 'facts-title', text: 'The record behind the model' })),
      el('dl', { class: 'facts' },
        fact('Rank', r.status === 'pre' ? '#' + r.rank + ' of ' + DATA.board_size : 'not ranked (token trades)'),
        fact('Category', r.category || 'not recorded'),
        fact('Chains', r.chains && r.chains.length ? r.chains.join(', ') : 'not recorded'),
        fact('TVL', fmtFull(r.tvl_usd), true),
        fact('7-day change', fmtPct(r.change_7d), true),
        fact('Listed at', fmtDate(r.listed_at), true),
        fact('Age', fmtAge(r.age_days) + (r.age_days === null ? ' (' + MODEL.unknown_age_days + 'd assumed)' : ''), true),
        fact('Token', r.status === 'live' ? (r.symbol || 'recorded') + (r.gecko_id ? ' · ' + r.gecko_id : '') : 'no token on record'),
        fact('Slug', r.slug, true)
      )
    );
  }

  function planSection(r) {
    var m = r.farm_meta;
    var price = function (n) { return '$' + (n >= 100 ? Math.round(n) : n.toFixed(2)); };
    var step = function (s, i) {
      var phase = s.phase === 'after' ? 'after' : 'before';
      return el('li', { class: 'step' },
        el('span', { class: 'step-no mono', text: pad2(i + 1) }),
        el('div', { class: 'step-body' },
          el('span', { class: 'step-phase ' + phase, text: phase === 'after' ? 'after the token' : 'before the token' }),
          el('p', { class: 'step-text', text: s.text }),
          el('p', { class: 'step-why' }, el('b', { text: 'why it earns allocation' }), s.why),
          el('div', { class: 'step-meta' },
            el('span', null, el('i', { text: 'Cost' }), el('b', { class: 'mono', text: price(s.cost_usd) }), el('span', { class: 'mini', text: s.cost })),
            el('span', null, el('i', { text: 'Time' }), el('b', { class: 'mono', text: s.time_minutes + ' min' }), el('span', { class: 'mini', text: s.time }))
          )
        )
      );
    };
    return el('section', { class: 'plan-section', 'aria-labelledby': 'plan-title' },
      el('div', { class: 'plan-head' },
        el('div', null,
          el('span', { class: 'card-tag', text: 'FARM PLAN / GENERATED FROM THIS RECORD' }),
          el('h2', { id: 'plan-title', text: r.farm.length + ' numbered steps: what to do, what it costs, what it earns.' }),
          el('p', { class: 'panel-sub', text: 'Category picks the venue and the action; chains pick the gas and the pair; TVL picks the capital and the fee tier; age picks the hold; 7-day growth splits the entry. No protocol name is hand-written into a plan.' })
        ),
        el('div', { class: 'plan-summary' },
          el('span', null, el('i', { text: 'capital' }), el('b', { class: 'mono', text: '$' + m.capital_usd })),
          el('span', null, el('i', { text: 'hold' }), el('b', { class: 'mono', text: m.hold_days + ' days' })),
          el('span', null, el('i', { text: 'gas + fees' }), el('b', { class: 'mono', text: m.gas })),
          el('span', null, el('i', { text: 'net' }), el('b', { class: 'mono', text: (m.net_usd < 0 ? '−' : '+') + '$' + Math.round(Math.abs(m.net_usd)) })),
          el('span', null, el('i', { text: 'pays from' }), el('b', { class: 'mono', text: fmtUsd(m.breakeven_usd) })),
          el('span', null, el('i', { text: 'steps' }), el('b', { class: 'mono', text: String(m.steps) }))
        )
      ),
      el('div', { class: 'verdict-line' },
        el('span', { class: 'verdict ' + m.verdict.toLowerCase(), text: m.verdict }),
        el('span', { class: 'verdict-math mono' },
          'net = ' + String(MODEL.farm.airdrop_share * 100) + '% × ' + fmtUsd(r.implied_value_usd) + ' − $' + m.capital_usd + ' capital − ' + m.gas + ' gas = ' + (m.net_usd < 0 ? '−' : '+') + '$' + Math.round(Math.abs(m.net_usd))
        ),
        el('span', { class: 'verdict-note', text: m.verdict === 'FARM' ? 'pays back capital and gas on the point estimate, with a full return at the model’s own bar' : m.verdict === 'THIN' ? 'above capital and gas, under one full return: pays from ' + fmtUsd(m.breakeven_usd) + ' implied' : 'never beats a T-bill at this implied value: pays from ' + fmtUsd(m.breakeven_usd) })
      ),
      el('ol', { class: 'plan-grid' }, r.farm.map(step)),
      el('p', { class: 'plan-note', text: 'Every step carries its own cost_usd and time_minutes, beside the prose. The exact farm_steps strings board.json carries are the same steps, phase, basis, time and rationale included.' })
    );
  }

  function liveNote(r) {
    return el('section', { class: 'card live-card' },
      el('div', { class: 'card-head' }, el('span', { class: 'card-tag', text: 'ALREADY TRADING' }), el('h2', { text: 'No launch model applies' })),
      el('p', { class: 'lede', text: r.name + ' records a token, so its value is the market’s own market cap, not an estimate. It sits outside the ranked board and carries no farm plan: there is no launch left to farm.' }),
      el('div', { class: 'live-figures' },
        el('div', null, el('span', { text: 'Market cap' }), el('b', { class: 'mono', text: fmtFull(r.mcap_usd) })),
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'mono', text: fmtFull(r.tvl_usd) })),
        el('div', null, el('span', { text: 'mcap ÷ TVL' }), el('b', { class: 'mono', text: r.tvl_usd > 0 && r.mcap_usd !== null ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : '—' }))
      )
    );
  }

  function renderDetail() {
    var r = findRow(S.slug);
    if (!r) { S.slug = null; renderBoard(); return; }
    var isPre = r.status === 'pre';
    var v = isPre ? recompute(r) : null;
    root.textContent = '';
    var valueCard = isPre
      ? el('div', { class: 'hero-value' },
          el('span', { class: 'hero-value-label', text: 'IMPLIED VALUE' }),
          el('b', { class: 'hero-value-number mono', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'hero-value-sub', text: 'blind band ' + fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) + ' · multiple ' + r.model.multiple.toFixed(4) + '× TVL · an estimate, not a price' })
        )
      : el('div', { class: 'hero-value live' },
          el('span', { class: 'hero-value-label', text: 'MARKET CAP' }),
          el('b', { class: 'hero-value-number mono', text: fmtUsd(r.mcap_usd) }),
          el('span', { class: 'hero-value-sub', text: 'a market fact, not a model' })
        );

    var head = el('section', { class: 'detail-hero' },
      el('div', { class: 'detail-title' },
        el('div', { class: 'rankline' },
          el('span', { class: 'rank-chip mono', text: isPre ? 'RANK ' + pad2(r.rank) + ' / ' + DATA.board_size : 'ALREADY TRADING' }),
          isPre && r.watchlist ? el('span', { class: 'tag watch', text: 'watchlist' }) : null,
          isPre && r.below_floor ? el('span', { class: 'tag floor', text: 'below the floor' }) : null,
          el('span', { class: 'status ' + (isPre ? 'no-token' : 'trades'), text: isPre ? 'NO TOKEN' : 'TRADES' }),
          isPre ? el('span', { class: 'tag verdict-tag ' + r.farm_meta.verdict.toLowerCase(), text: r.farm_meta.verdict + ' · net ' + (r.farm_meta.net_usd < 0 ? '−' : '+') + '$' + Math.round(Math.abs(r.farm_meta.net_usd)) }) : null
        ),
        el('h1', { text: r.name }),
        el('p', { class: 'detail-meta' },
          el('span', { text: r.category || 'Other' }),
          el('span', { class: 'dot', 'aria-hidden': 'true' }),
          el('span', { text: r.chains && r.chains.length ? r.chains.join(' · ') : 'chain not recorded' }),
          r.listed_at ? el('span', { class: 'dot', 'aria-hidden': 'true' }) : null,
          r.listed_at ? el('span', { text: 'listed ' + fmtDate(r.listed_at) }) : null
        )
      ),
      valueCard
    );

    var body = el('div', { class: 'detail-body' },
      el('div', { class: 'detail-main' },
        isPre ? detailWorking(r) : liveNote(r),
        isPre ? detailSensitivity(r) : null
      ),
      el('aside', { class: 'detail-side' },
        factsCard(r),
        el('div', { class: 'side-note' },
          el('span', { class: 'card-tag', text: 'READ THIS FIRST' }),
          el('p', { text: 'A protocol recording no token is not proof it has none. The snapshot is frozen; the model is arithmetic over its fields, not a promise of a launch, a price or a payout.' })
        )
      )
    );

    root.appendChild(el('main', { class: 'shell detail-shell' }, topbar(true), head, body, isPre ? planSection(r) : null, footer()));
  }

  // ------------------------------------------------------------------ boot

  function render() {
    if (S.slug) renderDetail();
    else renderBoard();
    root.setAttribute('aria-busy', 'false');
  }

  parseHash();
  render();
  window.addEventListener('hashchange', function () { parseHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && S.slug) goHome();
  });
})();

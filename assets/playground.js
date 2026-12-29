// 예제 화면, 코드 편집기, 복사, 상태 표시를 만드는 공통 코드입니다.
(() => {
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in el ? (el[k] = v) : el.setAttribute(k, v);
    el.append(...kids);
    return el;
  };

  let prism = null;

  // ---------- 상태를 JSON으로 표시 ----------
  const SKIP = Symbol();
  function plain(v, depth = 0) {
    if (typeof v === 'function' || typeof v === 'symbol') return SKIP;
    if (v === undefined) return depth ? null : 'undefined';
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Node || v === window) return SKIP;
    if (v instanceof File) return `File(${v.name}, ${v.size} bytes)`;
    if (v instanceof Date) return v.toISOString();
    if (v instanceof Error) return `Error: ${v.message}`;
    if (v.$$typeof || v._isVue || v.__v_skip || v.$el || v.setup || v.render || v.install) return SKIP;
    if (depth > 5) return '…';
    if (v instanceof Set) return [...v].map(x => plain(x, depth + 1));
    if (v instanceof Map) v = Object.fromEntries(v);
    if (Array.isArray(v)) return v.map(x => plain(x, depth + 1)).filter(x => x !== SKIP);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === "matched") continue; // 라우터 내부 정보는 생략합니다.
      const x = plain(v[k], depth + 1);
      if (x !== SKIP) out[k] = x;
    }
    return out;
  }
  // 짧은 객체와 배열은 한 줄로 보여줍니다.
  function format(v, pad = '') {
    const line = JSON.stringify(v);
    if (v === null || typeof v !== 'object' || (pad && line.length <= 56)) return line;
    const next = pad + '  ', isList = Array.isArray(v);
    const rows = Object.entries(v).map(([k, x]) => next + (isList ? '' : JSON.stringify(k) + ': ') + format(x, next));
    if (!rows.length) return line;
    return (isList ? '[' : '{') + '\n' + rows.join(',\n') + '\n' + pad + (isList ? ']' : '}');
  }
  const toState = obj => format(plain(obj));

  // ---------- 여러 파일을 import로 연결해 실행 ----------
  // compile(name, src) => { js, css }, libs = { 'vue': () => 모듈 또는 Promise }
  async function load(files, entry, { compile, libs, babel = {}, globals = {} }) {
    const Babel = await script('https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.4/babel.min.js', 'Babel');
    const compiled = {}, css = [], loaded = {};
    for (const [name, src] of Object.entries(files)) {
      if (name.endsWith('.css')) { css.push(src); compiled[name] = ''; continue; }
      const out = await compile(name, src);
      if (out.css) css.push(out.css);
      compiled[name] = Babel.transform(out.js, {
        filename: name, ...babel,
        plugins: [...(babel.plugins || []), 'transform-modules-commonjs'],
      }).code;
    }
    for (const code of Object.values(compiled))
      for (const [, id] of code.matchAll(/require\(["']([^"']+)["']\)/g))
        if (!id.startsWith('.') && !loaded[id]) {
          if (!libs[id]) throw new Error(`'${id}' 패키지는 이 페이지에 연결되어 있지 않습니다. 사용 가능: ${Object.keys(libs).join(', ')}`);
          loaded[id] = await libs[id]();
        }
    const cache = {};
    const requireFile = id => {
      if (!id.startsWith('.')) return loaded[id];
      const base = id.replace(/^\.\//, '');
      const name = [base, base + '.js', base + '.jsx', base + '.vue'].find(n => n in compiled);
      if (!name) throw new Error(`파일을 찾을 수 없습니다: ${id}`);
      if (cache[name]) return cache[name].exports;
      const module = (cache[name] = { exports: {} });
      new Function('require', 'module', 'exports', ...Object.keys(globals), compiled[name])(
        requireFile, module, module.exports, ...Object.values(globals));
      return module.exports;
    };
    const main = requireFile('./' + entry).default;
    if (!main) throw new Error(`${entry}에 export default가 필요합니다.`);
    return { main, css: css.join('\n'), requireFile };
  }

  // CDN 스크립트를 한 번만 불러와 전역 이름의 값을 돌려줍니다.
  // Vue 2와 Vue 3은 둘 다 window.Vue를 쓰므로 하나씩 차례로 불러오고, 끝나면 전역에서 치웁니다.
  const scripts = {};
  let queue = Promise.resolve();
  const script = (url, name, globals = {}) => (scripts[url] ||= queue = queue.catch(() => {}).then(async () => {
    Object.assign(window, globals);
    try {
      await new Promise((ok, no) => document.head.append(h('script', { src: url, onload: ok,
        onerror: () => { delete scripts[url]; no(new Error('불러오지 못했습니다. 인터넷 연결이나 CDN 차단 여부를 확인하세요: ' + url)); } })));
      return window[name];
    } finally { for (const k of [name, ...Object.keys(globals)]) window[k] = undefined; }
  }));

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const t = h('textarea', { value: text });
    document.body.append(t); t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }

  // ---------- 예제 하나 ----------
  function createExample(fw, run, [id, title], block) {
    const key = `spa-playground:${fw}:${id}`;
    const original = block.files;
    let files = { ...original };
    try { files = { ...files, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch {}
    let current = Object.keys(files)[0], version = 0, cleanup = null, timer;

    const demo = h('div', { className: 'demo' });
    const styleEl = h('style');
    const stateEl = h('pre');
    const errorEl = h('pre', { className: 'error', hidden: true });
    const code = h('pre', { 'aria-hidden': 'true' });
    const input = h('textarea', { spellcheck: false, autocapitalize: 'off', wrap: 'off', 'aria-label': `${title} 코드` });
    const copyBtn = h('button', { className: 'copy', type: 'button', textContent: '이 파일 복사' });
    const copyAllBtn = h('button', { type: 'button', textContent: '전체 파일 복사', hidden: Object.keys(files).length < 2 });
    const resetBtn = h('button', { type: 'button', textContent: '원래대로' });
    const tabs = Object.keys(files).map(name => h('button', {
      className: 'file', type: 'button', textContent: name, onclick() { current = name; show(); } }));

    const paint = () => {
      const lang = prism?.languages[current.endsWith('.vue') ? 'markup' : current.endsWith('.css') ? 'css' : 'jsx'];
      if (lang) code.innerHTML = prism.highlight(input.value, lang) + '\n';
      else code.textContent = input.value + '\n';
      resetBtn.hidden = Object.keys(original).every(n => original[n] === files[n]);
    };
    const show = () => {
      tabs.forEach(b => b.setAttribute('aria-pressed', b.textContent === current));
      input.value = files[current];
      paint();
    };
    const fail = e => { errorEl.textContent = e?.message || String(e); errorEl.hidden = false; };

    async function execute() {
      const mine = ++version;
      const root = h('div');
      errorEl.hidden = true;
      try {
        const app = await run({
          id, files,
          onState: s => { if (mine === version) { const t = toState(s); stateEl.textContent = t; stateEl.parentNode.hidden = t === '{}'; } },
          onError: e => { if (mine === version) { console.error(e); fail(e); } },
        });
        if (mine !== version) return;
        cleanup?.(); cleanup = null;
        stateEl.parentNode.hidden = true;
        styleEl.textContent = app.css;
        demo.replaceChildren(root);
        cleanup = app.mount(root);
      } catch (e) { if (mine === version) fail(e); }
    }

    input.addEventListener('input', () => {
      files[current] = input.value;
      const edits = Object.fromEntries(Object.entries(files).filter(([n, s]) => s !== original[n]));
      try { localStorage.setItem(key, JSON.stringify(edits)); } catch {}
      paint();
      clearTimeout(timer); timer = setTimeout(execute, 500);
    });
    input.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
      input.dispatchEvent(new Event('input'));
    });
    const bindCopy = (button, getText) => {
      const label = button.textContent;
      button.onclick = async () => {
        button.textContent = (await copy(getText())) ? '복사했습니다' : '복사하지 못했습니다';
        setTimeout(() => (button.textContent = label), 1400);
      };
    };
    bindCopy(copyBtn, () => files[current]);
    bindCopy(copyAllBtn, () => Object.entries(files).map(([n, src]) =>
      (n.endsWith('.vue') ? `<!-- ${n} -->` : `/* ${n} */`) + '\n' + src).join('\n'));
    resetBtn.onclick = () => {
      if (!confirm('수정한 코드를 지우고 원래 예제로 되돌릴까요?')) return;
      try { localStorage.removeItem(key); } catch {}
      files = { ...original }; show(); execute();
    };

    const el = h('div', { className: 'ex-body' }, styleEl,
      h('div', { className: 'result' }, demo, errorEl,
        h('div', { className: 'state', hidden: true }, h('span', { textContent: '현재 상태' }), stateEl)),
      h('div', { className: 'source' },
        h('div', { className: 'bar' }, ...tabs, h('span', { className: 'gap' }), resetBtn, copyAllBtn, copyBtn),
        h('div', { className: 'editor' }, code, input)));
    demo.append(h('p', { className: 'empty', textContent: '실행 준비 중입니다.' }));
    show();
    return { el, execute, repaint: paint, destroy() { version++; clearTimeout(timer); cleanup?.(); cleanup = null; } };
  }

  // ---------- 페이지 ----------
  const runners = {};
  const PRISM = 'https://cdn.jsdelivr.net/npm/prismjs@1.29.0/';

  async function start() {
    const blocks = { vue2: {}, vue3: {}, react: {} };
    document.querySelectorAll('script[data-example]').forEach(s => {
      const b = (blocks[s.dataset.framework][s.dataset.example] ||= { files: {}, note: '' });
      b.files[s.dataset.file] = s.textContent.trim().replaceAll('<\\/script>', '</' + 'script>') + '\n';
      if (s.dataset.note) b.note = s.dataset.note;
    });
    const all = CATALOG.flatMap(g => g.items.map(item => ({ item, id: item[0], group: g.group })));
    const $ = id => document.getElementById(id);
    const view = $('view'), panel = $('panel'), search = $('search'), pick = $('pick');
    let fw = 'vue3', id = 'text', example = null;

    // 주소는 #vue3/text 모양입니다. 링크로 공유하면 같은 예제가 열립니다.
    const parse = () => {
      const [f, i] = location.hash.slice(1).split('/');
      return blocks[f]?.[i] ? [f, i] : null;
    };
    const go = (f, i) => { location.hash = `${f}/${i}`; };

    function drawList() {
      const q = search.value.trim().toLowerCase();
      const hit = ({ item, id: i }) => !q ||
        [i, ...item, blocks[fw][i].note, ...Object.values(blocks[fw][i].files)].join(' ').toLowerCase().includes(q);
      const found = all.filter(hit);
      // 제목이 맞는 항목을 엔터로 고를 첫 후보로 둡니다.
      search.first = (found.find(e => e.item[1].toLowerCase().includes(q)) || found[0])?.id;
      $('list').replaceChildren(...CATALOG.map(g => {
        const items = found.filter(e => e.group === g.group);
        return items.length ? h('section', {}, h('h2', { textContent: g.group }),
          ...items.map(e => {
            const a = h('a', { href: `#${fw}/${e.id}`, textContent: e.item[1], onclick: () => open(false) });
            if (e.id === id) a.setAttribute('aria-current', 'true');
            return a;
          })) : '';
      }));
      if (!found.length) $('list').append(h('p', { className: 'empty', textContent: '맞는 예제가 없습니다. 다른 단어로 검색해 보세요.' }));
    }
    function open(on) {
      panel.hidden = !on;
      pick.setAttribute('aria-expanded', on);
      if (on) { search.value = ''; drawList(); search.focus(); }
    }

    function render() {
      [fw, id] = parse() || [fw, id];
      const at = all.findIndex(e => e.id === id), { item } = all[at], block = blocks[fw][id];
      const [, title, desc, basic, pro] = item;
      document.documentElement.dataset.framework = fw;
      document.title = `${title} - ${FRAMEWORKS[fw]} 치트시트`;
      document.querySelectorAll('.switch a').forEach(a => {
        a.href = `#${a.dataset.fw}/${id}`;
        a.dataset.fw === fw ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
      });
      pick.querySelector('span').textContent = title;
      const prev = all[at - 1], next = all[at + 1];
      $('prev').disabled = !prev; $('next').disabled = !next;
      $('prev').onclick = () => go(fw, prev.id); $('next').onclick = () => go(fw, next.id);

      example?.destroy();
      example = createExample(fw, runners[fw], item, block);
      const tip = (name, text) => text ? h('section', {}, h('h2', { textContent: name }), h('p', { textContent: text })) : '';
      const [before, command, after] = SETUP[fw];
      const setup = h('section', {}, h('h2', { textContent: '내 프로젝트에 넣기' }), h('p', { textContent: before }));
      if (command) setup.append(h('pre', { textContent: command }));
      setup.append(h('p', { textContent: after }));
      view.replaceChildren(
        h('div', { className: 'ex-head' },
          h('h1', { textContent: title }),
          h('p', { textContent: desc })),
        example.el,
        h('div', { className: 'tips' }, tip('동작 원리', basic), tip(`${FRAMEWORKS[fw]}에서 알아둘 점`, block.note), tip('실무에서는', pro), setup));
      try { localStorage.setItem('spa-playground:last', `${fw}/${id}`); } catch {}
      return example.execute();
    }

    $('compare-body').append(...COMPARE.map(([name, a, b, c, link]) => h('tr', {}, h('th', { textContent: name }),
      ...[['vue2', a], ['vue3', b], ['react', c]].map(([f, text]) =>
        h('td', {}, h('a', { href: `#${f}/${link}`, onclick: () => $('compare').close() }, h('code', { textContent: text })))))));
    $('compare-open').onclick = () => $('compare').showModal();
    $('compare').onclick = e => { if (e.target === $('compare')) $('compare').close(); };

    pick.onclick = () => open(panel.hidden);
    search.oninput = drawList;
    search.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing && search.first) { open(false); go(fw, search.first); }
    };
    addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { open(false); pick.focus(); } });
    addEventListener('pointerdown', e => { if (!panel.hidden && !e.target.closest('#panel, #pick')) open(false); });
    addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

    if (!parse()) {
      let last = '';
      try { last = localStorage.getItem('spa-playground:last') || ''; } catch {}
      history.replaceState(null, '', '#' + (last || 'vue3/text'));
    }
    window.Prism = { manual: true };
    // 코드 색상은 없어도 동작하므로 실패해도 넘어갑니다.
    script(PRISM + 'prism.min.js', 'Prism').then(async P => { await script(PRISM + 'components/prism-jsx.min.js', 'Prism', { Prism: P }); prism = P; example?.repaint(); }).catch(() => {});
    render();
  }

  window.Playground = { start, load, script, runners };
})();

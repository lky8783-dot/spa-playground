// JSX를 브라우저에서 변환해 실행합니다.
(() => {
  const V = '19.3.1', deps = `deps=react@${V},react-dom@${V}`;
  const libs = {
    react: () => import(`https://esm.sh/react@${V}`),
    'react/jsx-runtime': () => import(`https://esm.sh/react@${V}/jsx-runtime`),
    'react-dom': () => import(`https://esm.sh/react-dom@${V}?deps=react@${V}`),
    'react-router': () => import(`https://esm.sh/react-router@7.1.1?${deps}`),
  };
  // App.jsx의 App 안에 선언한 변수를 "현재 상태"에 표시하기 위한 변환입니다. 복사되는 코드에는 들어가지 않습니다.
  const track = ({ types: t }) => ({ visitor: { ExportDefaultDeclaration(path, state) {
    if (!state.filename?.endsWith('App.jsx')) return;
    const fn = path.get('declaration');
    if (!fn.isFunctionDeclaration()) return;
    for (const st of fn.get('body.body')) {
      if (!st.isVariableDeclaration()) continue;
      const names = st.node.declarations
        .filter(d => !/^use(Ref|Callback|Id)$/.test(d.init?.callee?.name))
        .flatMap(d => Object.keys(t.getBindingIdentifiers(d.id)));
      if (names.length) st.insertAfter(t.expressionStatement(t.callExpression(t.identifier('__track'),
        [t.objectExpression(names.map(n => t.objectProperty(t.identifier(n), t.identifier(n), false, true)))])));
    }
  } } });
  Playground.runners.react = async ({ files, onState, onError }) => {
    const { createRoot } = await import(`https://esm.sh/react-dom@${V}/client?deps=react@${V}`);
    const { createElement } = await libs.react();
    const state = {};
    let queued = false;
    const __track = values => {
      Object.assign(state, values);
      if (!queued) { queued = true; queueMicrotask(() => { queued = false; onState(state); }); }
    };
    const { main, css } = await Playground.load(files, 'App.jsx', {
      libs, globals: { __track }, compile: (n, js) => ({ js }),
      babel: { presets: [['react', { runtime: 'automatic' }]], plugins: [track] },
    });
    return { css, mount(el) {
      const root = createRoot(el, { onUncaughtError: onError });
      root.render(createElement(main));
      return () => root.unmount();
    } };
  };
})();

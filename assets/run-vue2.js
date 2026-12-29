// Vue 2 단일 파일 컴포넌트(.vue)를 브라우저에서 컴파일해 실행합니다.
(() => {
  let onWarn = null, ready;
  const vue = () => (ready ||= Playground.script('https://cdn.jsdelivr.net/npm/vue@2.7.16/dist/vue.js', 'Vue').then(Vue => {
    Vue.config.productionTip = false;
    Vue.config.devtools = false;
    Vue.config.warnHandler = (msg, vm, trace) => {
      console.warn('[Vue warn] ' + msg + trace);
      if (/Error compiling|not defined on the instance|Unknown custom element/.test(msg)) onWarn?.(new Error(msg));
    };
    return Vue;
  }, e => { ready = null; throw e; }));
  const libs = {
    vue,
    'vue-router': async () => Playground.script('https://cdn.jsdelivr.net/npm/vue-router@3.6.5/dist/vue-router.js', 'VueRouter', { Vue: await vue() }),
  };
  // 같은 템플릿은 Vue가 결과를 재사용하며 경고를 다시 내지 않으므로 오류를 직접 기억합니다.
  const templateErrors = new Map();
  async function compile(name, src) {
    if (!name.endsWith('.vue')) return { js: src };
    const part = tag => src.match(new RegExp(`(?:^|\\n)<${tag}[^>]*>([\\s\\S]*?)\\n</${tag}>`))?.[1];
    const template = part('template')?.trim();
    if (!template) throw new Error(`${name}에 <template>이 필요합니다.`);
    const Vue = await vue();
    if (!templateErrors.has(template)) {
      templateErrors.set(template, null);
      onWarn = e => templateErrors.set(template, e);
      Vue.compile(template);
      onWarn = null;
    }
    if (templateErrors.get(template)) throw templateErrors.get(template);
    const js = part('script') || 'export default {}';
    return { css: part('style'), js: js + `\n;exports.default.template = ${JSON.stringify(template)};` };
  }
  Playground.runners.vue2 = async ({ files, onState, onError }) => {
    const Vue = await vue();
    const { main, css } = await Playground.load(files, 'App.vue', { libs, compile });
    return { css, mount(el) {
      const holder = document.createElement('div');
      el.append(holder);
      onWarn = onError;
      let root;
      try { root = new Vue({ errorCaptured: e => (onError(e), false), render: c => c(main) }).$mount(holder); }
      finally { onWarn = null; }
      const vm = root.$children[0];
      const read = () => {
        const out = { ...vm.$data };
        for (const k of Object.keys(vm.$options.computed || {})) out[k] = vm[k];
        return out;
      };
      // onState가 모든 하위 값을 읽으므로 깊은 변경도 감지됩니다.
      if (vm) root.$watch(() => { onState(read()); return {}; }, () => {}, { immediate: true });
      return () => root.$destroy();
    } };
  };
})();

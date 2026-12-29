// Vue 3 단일 파일 컴포넌트(.vue)를 브라우저에서 컴파일해 실행합니다.
(() => {
  const SFC = 'https://cdn.jsdelivr.net/npm/@vue/compiler-sfc@3.5.13/dist/compiler-sfc.esm-browser.js';
  const vue = () => Playground.script('https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.js', 'Vue');
  const libs = {
    vue,
    'vue-router': async () => Playground.script('https://cdn.jsdelivr.net/npm/vue-router@4.5.1/dist/vue-router.global.js', 'VueRouter', { Vue: await vue() }),
  };
  async function compile(name, src, id) {
    if (!name.endsWith('.vue')) return { js: src };
    const sfc = await import(SFC);
    const { descriptor: d, errors } = sfc.parse(src, { filename: name });
    if (errors.length) throw errors[0];
    const scopeId = `data-v-${id}-${name.replace(/\W/g, '')}`.toLowerCase();
    const scoped = d.styles.some(s => s.scoped);
    let js = 'const __c = {};', bindings;
    if (d.script || d.scriptSetup) {
      const s = sfc.compileScript(d, { id: scopeId, genDefaultAs: '__c' });
      js = s.content; bindings = s.bindings;
    }
    if (d.template) {
      const t = sfc.compileTemplate({ source: d.template.content, filename: name, id: scopeId, scoped, compilerOptions: { bindingMetadata: bindings } });
      if (t.errors.length) throw t.errors[0];
      js += '\n' + t.code.replace('export function render', 'function render') + '\n__c.render = render;';
    }
    if (scoped) js += `\n__c.__scopeId = '${scopeId}';`;
    const css = d.styles.map(s => sfc.compileStyle({ source: s.content, filename: name, id: scopeId, scoped: s.scoped }).code).join('\n');
    return { js: js + '\nexport default __c;', css };
  }
  Playground.runners.vue3 = async ({ id, files, onState, onError }) => {
    const Vue = await vue();
    const { main, css, requireFile } = await Playground.load(files, 'App.vue', { libs, compile: (n, s) => compile(n, s, id) });
    return { css, mount(el) {
      const app = Vue.createApp(main);
      app.config.errorHandler = onError;
      if (files['router.js']) app.use(requireFile('./router.js').default);
      const vm = app.mount(el);
      const stop = Vue.watchEffect(() => onState({ ...vm.$.data, ...vm.$.setupState }), { flush: 'post' });
      return () => { stop(); app.unmount(); };
    } };
  };
})();

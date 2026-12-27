import { createView as providers } from './providers.js';
import { mountHome } from './home.js';
import { $ } from './common.js';

/** @param {import('../index.js').Dispatch} dispatch */
export function createView(dispatch) {
  const home = mountHome(dispatch);
  const view = providers(dispatch);
  // 工具栏随语言、字号和分类换行；滚动时为键盘焦点留出实际高度。
  const pane = $('#prefs');
  const toolbarSize = new ResizeObserver(([entry]) => {
    pane.style.setProperty('--pinned-height', `${entry.borderBoxSize[0].blockSize}px`);
  });
  return {
    ...view,
    render(state, part) {
      view.render(state, part);
      if (!part || part === 'catalog') {
        toolbarSize.disconnect();
        const toolbar = pane.querySelector('.pinned');
        if (toolbar) toolbarSize.observe(toolbar, { box: 'border-box' });
      }
      if (!part || part === 'enabled') home.updateModels(state.providers);
    },
    workspace: home.workspace,
    useModel: home.useModel,
    language() {
      view.language();
      home.language();
    },
  };
}

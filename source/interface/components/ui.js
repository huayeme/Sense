import { createView as providers } from './providers.js';
import { mountHome } from './home.js';

/** @param {import('../index.js').Dispatch} dispatch */
export function createView(dispatch) {
  const home = mountHome(dispatch);
  const view = providers(dispatch);
  return {
    ...view,
    render(state, part) {
      view.render(state, part);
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

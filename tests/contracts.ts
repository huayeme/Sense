import type { AuthorizationPrompt, Provider } from '../source/adapter/index.js';
import type { AuthorizationStep, Dispatch, ViewState } from '../source/interface/index.js';

// Every challenge and sign-in hint in the catalog must be representable by the view.
declare const prompt: AuthorizationPrompt;
declare const provider: Provider;
const authorization: AuthorizationStep = { prompt };
const hints: Pick<ViewState['providers'][number], 'credentialType' | 'notice'> = provider;

// Type-only regression cases: widening the contract must fail this check too.
declare const dispatch: Dispatch;
dispatch('submit', { intent: 'addModels', fields: { models: [{ modelId: 'demo' }] } });
// @ts-expect-error A route is not a form intent.
dispatch('submit', { intent: 'models/add', fields: {} });
// @ts-expect-error Arbitrary strings are not interaction events.
dispatch('unregistered');

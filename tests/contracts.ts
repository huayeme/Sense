import type { Dispatch } from '../source/interface/index.js';

// Type-only regression cases: widening the contract must fail this check too.
declare const dispatch: Dispatch;
dispatch('submit', { intent: 'addModels', fields: { models: [{ modelId: 'demo' }] } });
// @ts-expect-error A route is not a form intent.
dispatch('submit', { intent: 'models/add', fields: {} });
// @ts-expect-error Arbitrary strings are not interaction events.
dispatch('unregistered');

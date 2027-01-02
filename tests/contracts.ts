import type { ChatEvent, createSite } from '../source/backend/server.ts';
import type { startApp } from '../source/frontend/app.ts';
import type { createState, conversationActions } from '../source/frontend/state.ts';
import type * as Adapter from '../source/adapter/index.ts';
import type { Accepted, Activity, End, History, Notification, Routes } from '../source/frontend/api.d.ts';
import type { Actions, Authenticate, Catalog, Conversation, LoginEvent, Preferences, View, ViewState } from '../source/interface/index.ts';
import { authenticate } from '../source/frontend/access.ts';
import { loadPreferences } from '../source/frontend/preferences.ts';
import { modelActions } from '../source/frontend/models.ts';
import { mountApp } from '../source/interface/app.tsx';
import { requestJson } from '../source/frontend/session.ts';
import { send } from '../source/frontend/chat.ts';

type Check<T extends true> = T;
type Matches<A, B> = [A, B] extends [B, A] ? true : false;
type Reject<T, Contract> = T extends Contract ? false : true;

type AdvancedShape = Check<Matches<Adapter.AdvancedSettings, Routes['advanced'][1]>>;
type CatalogShape = Check<Matches<Adapter.Catalog, Catalog>>;
type HistoryShape = Check<Matches<Adapter.HistoryPage, Pick<History, 'messages' | 'paging' | 'truncated'>>>;
type ActivityShape = Check<Matches<Adapter.Activity, Exclude<Activity, {type: 'delta'}>>>;
type Status = Check<Matches<Awaited<ReturnType<Adapter.Chat['send']>>, End['status']>>;
type Thinking = Check<Matches<Adapter.Thinking, NonNullable<Conversation['thinking']>>>;
type Prompt = Check<Matches<Adapter.LoginPrompt, Omit<Extract<LoginEvent, {type: 'prompt'}>, 'type' | 'id'>>>;
type Notice = Check<Matches<Parameters<Adapter.LoginInteraction['show']>[0], Omit<Extract<LoginEvent, {type: 'notice'}>, 'type'>>>;
type Auth = Check<typeof authenticate extends Authenticate ? true : false>;
type Settings = Check<Awaited<ReturnType<typeof loadPreferences>> extends Preferences ? true : false>;
type Models = Check<ReturnType<typeof modelActions> extends Pick<Actions, keyof ReturnType<typeof modelActions>> ? true : false>;
type Screen = Check<ReturnType<typeof mountApp> extends View ? true : false>;
type Send = Check<Matches<Awaited<ReturnType<typeof send>>, End | Accepted>>;
type Events = Check<Matches<import('../source/backend/events.ts').Notification, Notification>>;
type NoRoute = Check<Reject<'models/add', keyof Actions>>;
type NoUnknownAction = Check<Reject<'unknown', keyof Actions>>;
type NoUnknownRoute = Check<Reject<'unknown', keyof Routes>>;
type NoInvalidPrompt = Check<Reject<['unknown'], Parameters<Actions['readPrompt']>>>;
type NoInvalidModel = Check<Reject<{provider: string}, Routes['default-model'][0]>>;
type NoInvalidPage = Check<Reject<'around', Parameters<Actions['loadPage']>[0]>>;
type NoInvalidState = Check<Reject<'unknown', ViewState['active']['mode']>>;
const models: Promise<Catalog> = requestJson('models', undefined);
const answer: Promise<{accepted: boolean}> = requestJson('provider-answer', {id: 'step', value: 'choice'});

type NoAny<T> = 0 extends (1 & T) ? false : true;
type ParametersTyped<T extends unknown[]> = false extends { [K in keyof T]: NoAny<T[K]> }[number] ? false : true;
type EntryParameters = Check<ParametersTyped<[
  ...Parameters<typeof mountApp>, ...Parameters<typeof startApp>, ...Parameters<typeof createSite>,
  ...Parameters<typeof Adapter.createChat>, ...Parameters<typeof requestJson>, ...Parameters<typeof send>,
  ...Parameters<typeof createState>
]>>;
type State = Check<Matches<ReturnType<typeof createState>, ViewState>>;
type Draft = Check<Matches<ReturnType<typeof conversationActions>['draft'], Actions['draft']>>;
type Stream = Check<Matches<ChatEvent, Activity | End | {type: 'chat'; id: string}>>;
type Session = Check<Matches<ReturnType<typeof requestJson<'models'>>, Promise<Catalog>>>;
type BadSetup = Check<Reject<{password: string}, Parameters<typeof requestJson<'setup'>>[1]>>;
type BadWorkspace = Check<Reject<{dataDir: string}, Parameters<typeof createSite>[0]>>;
type BadChat = Check<Reject<[number], Parameters<typeof Adapter.createChat>>>;

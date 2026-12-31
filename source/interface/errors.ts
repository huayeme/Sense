import { i18n } from './i18n/index.ts';

const errors: Record<string, string> = {
  UPLOAD_FAILED: i18n.chat.uploadFailed,
  DISCONNECTED: i18n.errors.connection,
  BUSY: i18n.errors.busy,
  NOT_FOUND: i18n.errors.notFound,
  INVALID_INPUT: i18n.errors.invalidInput,
  NO_MODEL: i18n.errors.modelRequired,
  MODEL_UNAVAILABLE: i18n.errors.modelUnavailable,
  PROVIDER_AUTH: i18n.errors.providerAuth,
  NOTHING_TO_COMPACT: i18n.errors.tooShort,
  ALREADY_COMPACTED: i18n.errors.alreadyCompacted,
  COMPACT_FAILED: i18n.errors.compactFailed,
  SEND_FAILED: i18n.errors.sendFailed,
  ENGINE_FAILED: i18n.errors.engineFailed,
  FORBIDDEN: i18n.errors.forbidden,
};

export function errorText(error: Error) {
  return Object.hasOwn(errors, error.message) ? errors[error.message] : i18n.errors.unexpected;
}

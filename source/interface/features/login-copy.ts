import { i18n } from '../i18n/index.ts';

const text = i18n.login;
const methods = new Map<string, [string, string]>([
  ['browser', ['globe', text.browser]], ['copy_code', ['code', text.codeLogin]],
  ['device_code', ['monitor', text.device]], ['device-code', ['monitor', text.device]],
  ['bearer-token', ['key', text.token]], ['aws-profile', ['user', text.awsProfile]],
  ['credential-chain', ['link', text.awsChain]], ['api-key', ['key', text.googleKey]],
  ['adc', ['user', text.defaultCredentials]], ['service-account', ['file', text.serviceFile]],
]);

// Submit the opaque SDK identifier, never the localized label. Preserve unfamiliar
// provider-specific instructions rather than guessing which credential is needed.
export function loginChoice(provider: string, choice: { id: string; label: string; description?: string }) {
  const known = choice.id === 'api-key' && provider !== 'google-vertex' ? undefined : methods.get(choice.id);
  return known ? { icon: known[0], label: known[1] } : { icon: 'user', label: choice.label, description: choice.description };
}

const fields = new Map([
  ['Enter Amazon Bedrock bearer token', text.token], ['Enter AWS profile name', text.awsName],
  ['Enter Google Cloud API key', text.googleKey], ['Enter Google Cloud project ID', text.project],
  ['Enter Google Cloud location', text.region], ['Enter service account credentials file path', text.filePath],
  ['Enter Cloudflare account ID', text.accountId], ['Enter Cloudflare AI Gateway ID', text.gatewayId],
  ['Enter Cloudflare API key', i18n.providers.apiKey], ['Enter Anthropic API key', i18n.providers.apiKey],
  ['GitHub Enterprise URL/domain (blank for github.com)', text.enterpriseDomain],
]);

export function loginField(step: { label: string; hint?: string }) {
  if (step.label === 'Configure AWS credentials, then press Enter to continue') {
    return { label: text.awsReady, confirmOnly: true };
  }
  if (step.hint === 'code#state' || step.label.startsWith('Paste the code Anthropic shows')) {
    return { label: text.code, hint: text.pasteCode };
  }
  if (/authorization code \/ redirect URL/i.test(step.label)) return { label: text.codeOrUrl, hint: text.pasteUrl };
  if (/final (redirect URL|URL|address)/i.test(step.label)) return { label: text.redirect, hint: text.pasteUrl };
  return { label: fields.get(step.label) ?? step.label, hint: step.hint };
}

const links = new Map([
  ['AWS credential provider chain', text.awsHelp], ['Application Default Credentials', text.googleHelp],
  ['Unpaid Services terms', text.googleTerms],
]);

export function loginNotice(event: { text?: string; url?: string; code?: string }) {
  const message = event.text || '';
  const reference = links.get(message);
  if (event.url && reference) return { link: reference };
  if (message.startsWith('Requests on the Google AI Ultra plan')) return { note: text.googleDisclosure };
  if (message.startsWith('Run `gcloud auth application-default login`')) return { note: text.googleSetup };
  if (message.startsWith('Amazon Bedrock supports AWS profiles') ||
      message.startsWith('Provide a service account credentials file')) return {};
  if (event.code) return { link: text.verify };
  if (event.url) return { link: text.open, status: text.authorize };
  if (/^Listening for .*callback/i.test(message)) return { status: text.waiting };
  if (/^(Exchanging authorization code|Finishing sign-in)/.test(message)) return { status: text.verifying };
  if (/^Enabling /.test(message)) return { status: text.enabling };
  return { status: message || text.waiting };
}

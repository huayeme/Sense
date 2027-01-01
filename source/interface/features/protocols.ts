import { i18n } from '../i18n/index.ts';

const text = i18n.providers;
export const protocols = [
  { value: 'openai-completions', label: text.completions },
  { value: 'openai-responses', label: text.responses },
  { value: 'anthropic-messages', label: text.messages },
  { value: 'google-generative-ai', label: text.googleGemini },
  { value: 'mistral-conversations', label: text.mistral },
  { value: 'azure-openai-responses', label: text.azure },
  { value: 'bedrock-converse-stream', label: text.bedrock },
  { value: 'google-vertex', label: text.vertex },
];

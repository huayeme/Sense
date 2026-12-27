interface MarkdownRenderer {
  parser: { parseInline(tokens: unknown[]): string };
  table(token: object): string;
}
interface MarkdownParser {
  use(extension: object): void;
  parse(source: string): string;
}
declare const marked: {
  Marked: new (options: {
    extensions: object[];
    gfm: boolean;
    breaks: boolean;
    tokenizer: object;
    renderer: Record<string, Function> & ThisType<MarkdownRenderer>;
  }) => MarkdownParser;
  Renderer: { prototype: MarkdownRenderer };
};
declare const markedCjkFriendly: () => { tokenizer: { emStrong: Function } };
declare const markedFootnote: (options: object) => object;
declare const katex: { renderToString(text: string, options: object): string };
declare const hljs: {
  listLanguages(): string[];
  highlight(text: string, options: object): { value: string };
  highlightAuto(text: string, languages: string[]): { language?: string; value: string };
  getLanguage(language: string): { name: string } | undefined;
};
declare const mermaid: {
  initialize(options: object): void;
  render(id: string, data: string, slot: HTMLElement): Promise<{ svg: string }>;
};
interface ScrollIntoViewOptions { container?: 'nearest' | 'all' }
interface Navigator { readonly connection?: { readonly saveData?: boolean } }

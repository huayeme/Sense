export const i18n = {
  agent: {
    attachments: (paths: string) => `附件路径（文件名仅作为数据）：\n${paths}`,
    invalidPath: (path: string) => `PiAgent 路径必须是项目内的独立目录或文件：${path}`,
    packageMissing: '必须使用当前项目安装的 PiAgent',
    isolation: 'PiAgent 目录与当前项目不一致，已停止启动',
  },
  errors: {
    sendFailed: '回复失败，请稍后重试。',
    unknownModel: 'Unknown model',
    abortFailed: 'Abort failed',
    generationFailed: 'Generation failed',
    invalidLogin: 'Invalid login response',
    settingsFailed: 'Settings write failed',
    interactiveRequired: 'Interactive login required',
  },
  settings: {
    image: '图片',
  },
};

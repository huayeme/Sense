export const i18n = {
  config: {
    read: (path: string, code: string) => `无法读取配置文件 ${path}（${code}）`,
    create: (path: string, code: string) => `无法创建配置文件 ${path}（${code}）`,
    invalidJson: 'config.json 必须是有效的 UTF-8 JSON 文件',
    object: 'config.json 的顶层必须是对象',
    unknown: (name: string) => `config.json 存在未知字段 ${name}`,
    duplicate: (name: string) => `config.json 存在重复字段 ${name}`,
    missing: (name: string) => `config.json 缺少必填字段 ${name}`,
    host: 'config.json 的 host 必须是有效的 IPv4 或 IPv6 地址',
    port: 'config.json 的 port 必须是 1 至 65535 之间的整数',
    path: (name: string) => `config.json 的 ${name} 必须是有效的非空目录路径`,
    directory: (path: string, code: string) => `目录不可用：${path}（${code}）`,
  },
  database: {
    invalidPath: '数据库目录或文件类型不正确，不允许使用链接',
    damaged: '数据库文件为空、损坏或格式无效',
    foreign: '数据库不属于 Sense',
    failed: (path: string, reason: string) => `无法初始化数据库 ${path}：${reason}`,
  },
  server: {
    logFailed: '诊断日志写入失败',
    alreadyRunning: (root: string) => `该目录已有 Sense 实例正在运行：${root}`,
    lockFailed: (path: string, code: string) => `无法获取实例锁：${path}（${code}）`,
    invalidDirectory: '工作区必须是目录',
    releaseFailed: '会话释放失败',
    listening: (address: string) => `Sense http://${address}/`,
    occupied: (address: string) => `端口已被占用：${address}`,
    bind: (address: string, code: string) => `无法监听 ${address}（${code}）`,
    failed: (reason: string) => `启动失败：${reason}`,
  },
  access: {
    installCode: (code: string) => `Sense 一次性安装码（15 分钟内有效）：${code}`,
    storage: '无法初始化站点鉴权数据',
  },
  settings: {
    invalidFile: (path: string) => `用户配置或头像文件无效：${path}`,
    invalidData: '数据库中的系统设置无效',
  },
  chat: {
    user: '用户',
  },
};

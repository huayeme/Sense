export const i18n = {
  config: {
    read: (path: string, code: string) => `Cannot read configuration file ${path} (${code})`,
    create: (path: string, code: string) => `Cannot create configuration file ${path} (${code})`,
    invalidJson: 'config.json must contain valid UTF-8 JSON',
    object: 'config.json must contain a top-level object',
    unknown: (name: string) => `Unknown field in config.json: ${name}`,
    duplicate: (name: string) => `Duplicate field in config.json: ${name}`,
    missing: (name: string) => `Missing required field in config.json: ${name}`,
    host: 'config.json: host must be a valid IPv4 or IPv6 address',
    port: 'config.json: port must be an integer from 1 to 65535',
    path: (name: string) => `config.json: ${name} must be a valid, nonempty directory path`,
    directory: (path: string, code: string) => `Directory unavailable: ${path} (${code})`,
  },
  database: {
    invalidPath: 'Invalid database path: expected a directory or regular file without links',
    damaged: 'Database file is empty, corrupt, or invalid',
    foreign: 'Not a Sense database',
    failed: (path: string, reason: string) => `Cannot initialize database ${path}: ${reason}`,
  },
  server: {
    logFailed: 'Cannot write diagnostic log',
    alreadyRunning: (root: string) => `Sense is already running in this directory: ${root}`,
    lockFailed: (path: string, code: string) => `Cannot acquire instance lock ${path} (${code})`,
    invalidDirectory: 'Workspace must be a directory',
    releaseFailed: 'Failed to release session',
    listening: (address: string) => `Sense http://${address}/`,
    occupied: (address: string) => `Address already in use: ${address}`,
    bind: (address: string, code: string) => `Cannot listen on ${address} (${code})`,
    failed: (reason: string) => `Startup failed: ${reason}`,
  },
  access: {
    installCode: (code: string) => `Sense setup code (single use, valid for 15 minutes): ${code}`,
    storage: 'Cannot initialize site authentication data',
  },
  settings: {
    invalidFile: (path: string) => `Invalid user profile or avatar file: ${path}`,
    invalidData: 'Invalid system settings in database',
  },
  chat: {
    user: 'User',
  },
};

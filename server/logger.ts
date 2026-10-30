type Level = 'error' | 'warn' | 'info' | 'debug';

const LEVELS: Record<Level, number> = { error: 0, warn: 1, info: 2, debug: 3 };

const COLORS: Record<Level, string> = {
  error: '\x1b[31m',
  warn: '\x1b[33m',
  info: '\x1b[32m',
  debug: '\x1b[34m',
};

const envLevel = process.env.LOG_LEVEL?.toLowerCase() as Level | undefined;
const maxLevel = LEVELS[envLevel ?? 'debug'] ?? LEVELS.debug;
const colorize = process.stdout.isTTY;

const write =
  (level: Level) =>
  (message: string, meta: Record<string, unknown> = {}): void => {
    if (logger.silent || LEVELS[level] > maxLevel) {
      return;
    }
    const { label, ...rest } = meta;
    const name = colorize ? `${COLORS[level]}${level}\x1b[39m` : level;
    let line = `${new Date().toISOString()} [${name}]${
      label ? `[${label}]` : ''
    }: ${message} `;
    if (Object.keys(rest).length > 0) {
      line += JSON.stringify(rest);
    }
    (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
  };

// Logs go to stdout/stderr only; Docker keeps them
const logger = {
  silent: false,
  error: write('error'),
  warn: write('warn'),
  info: write('info'),
  debug: write('debug'),
};

export default logger;

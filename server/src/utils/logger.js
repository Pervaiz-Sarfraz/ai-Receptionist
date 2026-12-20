const winston = require('winston');
const util = require('util');

const { combine, timestamp, printf, colorize, errors } = winston.format;
const SPLAT = Symbol.for('splat');
const SPLAT_APPLIED = Symbol('splatApplied');

/** Append extra arguments (e.g. logger.error('Failed:', err.message)) that Winston otherwise hides in splat. */
const appendSplat = winston.format((info) => {
  if (info[SPLAT_APPLIED]) return info;
  info[SPLAT_APPLIED] = true;
  const splat = info[SPLAT];
  if (Array.isArray(splat) && splat.length > 0) {
    const extras = splat
      .map((item) => {
        if (item === undefined || item === null || item === '') return null;
        if (item instanceof Error) return item.stack || item.message;
        if (typeof item === 'object') {
          const keys = Object.keys(item);
          if (keys.length === 0 || (keys.length === 1 && keys[0] === 'stack')) return null;
          return util.inspect(item, { depth: 2, breakLength: Infinity });
        }
        return String(item);
      })
      .filter(Boolean);

    if (extras.length > 0) {
      info.message = `${info.message} ${extras.join(' ')}`;
    }
  }
  return info;
});

const logFormat = printf(({ level, message, timestamp, stack }) => {
  return `${timestamp} [${level}]: ${stack || message}`;
});

const isWorker = typeof WebSocketPair !== 'undefined' || process.env.CLOUDFLARE_WORKER === 'true';

const transports = [
  new winston.transports.Console({
    format: combine(colorize(), timestamp({ format: 'HH:mm:ss' }), appendSplat(), logFormat),
  }),
];

if (!isWorker) {
  transports.push(
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5 * 1024 * 1024, // 5 MB
      maxFiles: 3,
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5,
    })
  );
}

const logger = winston.createLogger({
  level: process.env.NODE_ENV === 'production' ? 'warn' : 'debug',
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true }),
    appendSplat(),
    logFormat,
  ),
  transports,
});

module.exports = logger;

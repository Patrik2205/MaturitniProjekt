const { createLogger, format, transports } = require('winston');
const path = require('path');

const isDev = (process.env.NODE_ENV || 'development') === 'development';
const logLevel = process.env.LOG_LEVEL || (isDev ? 'debug' : 'info');

const devFormat = format.combine(
    format.timestamp({ format: 'HH:mm:ss' }),
    format.colorize(),
    format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
        return `${timestamp} ${level}: ${message}${metaStr}`;
    })
);

const prodFormat = format.combine(
    format.timestamp(),
    format.json()
);

const logger = createLogger({
    level: logLevel,
    format: isDev ? devFormat : prodFormat,
    transports: isDev
        ? [new transports.Console()]
        : [
            new transports.Console(),
            new transports.File({
                filename: path.join(__dirname, '..', 'logs', 'error.log'),
                level: 'error',
                maxsize: 5 * 1024 * 1024,
                maxFiles: 3
            }),
            new transports.File({
                filename: path.join(__dirname, '..', 'logs', 'combined.log'),
                maxsize: 5 * 1024 * 1024,
                maxFiles: 3
            })
        ]
});

module.exports = logger;

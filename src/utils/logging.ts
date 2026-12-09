import { createLogger, format as _format, transports as _transports, Logger } from 'winston';
import { appConfig } from '../config/config';
const isLocal = process.env.NODE_ENV === 'local';
const transports:any = [
  new _transports.Console(),
];

if (isLocal) {
  transports.push(new _transports.File({ filename: 'veracodeGitlabExtension.log' }));
}

export const logger:Logger = createLogger({
  level: appConfig().logLevel,
  format: _format.combine(
    _format.splat(),
    _format.simple(),
    _format.timestamp(),
    _format.colorize({}),
    _format.printf(({ timestamp, level, message, label = '', ...meta }) => {
      if (meta[Symbol.for('splat')]) {
        return `${level}: ${[timestamp]}: ${message}: ${meta}`
      } else {
        return `${level}: ${[timestamp]}: ${message}`
      }

    })
  ),
  transports
});

const logMessage = (level:string = 'info', message:any, metadata:any = {}) => {
  // Sanitize message to prevent log injection attacks
  const sanitizedMessage = typeof message === 'string' ? JSON.stringify(message) : JSON.stringify(message);
  const sanitizedMetadata = JSON.stringify(metadata);

  switch (level.toLowerCase()) {
    case 'debug':
        logger.debug(sanitizedMessage);
        break;
    case 'warn':
        logger.warn(sanitizedMessage);
        break;
    case 'error':
        logger.error(sanitizedMessage, sanitizedMetadata);
        break;
    case 'info':
    default:
        logger.info(sanitizedMessage);
        break;
  }
}

export default logMessage;
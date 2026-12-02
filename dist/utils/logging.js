"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
const winston_1 = require("winston");
const config_1 = require("../config/config");
const isLocal = process.env.NODE_ENV === 'local';
const transports = [
    new winston_1.transports.Console(),
];
if (isLocal) {
    transports.push(new winston_1.transports.File({ filename: 'veracodeGitlabExtension.log' }));
}
exports.logger = (0, winston_1.createLogger)({
    level: (0, config_1.appConfig)().logLevel,
    format: winston_1.format.combine(winston_1.format.splat(), winston_1.format.simple(), winston_1.format.timestamp(), winston_1.format.colorize({}), winston_1.format.printf(({ timestamp, level, message, label = '', ...meta }) => {
        if (meta[Symbol.for('splat')]) {
            return `${level}: ${[timestamp]}: ${message}: ${meta}`;
        }
        else {
            return `${level}: ${[timestamp]}: ${message}`;
        }
    })),
    transports
});
const logMessage = (level = 'info', message, metadata = {}) => {
    switch (level.toLowerCase()) {
        case 'debug':
            exports.logger.debug(message);
            break;
        case 'warn':
            exports.logger.warn(message);
            break;
        case 'error':
            exports.logger.error(message, metadata);
            break;
        case 'info':
        default:
            exports.logger.info(message);
            break;
    }
};
exports.default = logMessage;

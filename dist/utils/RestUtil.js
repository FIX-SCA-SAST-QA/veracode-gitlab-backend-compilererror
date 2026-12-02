"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RestUtil = void 0;
const axios_1 = __importDefault(require("axios"));
const logging_1 = require("./logging");
class RestUtil {
    static async request(url, method = 'GET', body = null, headers = {}) {
        try {
            const config = {
                url,
                method,
                headers: {
                    'Content-Type': 'application/json',
                    ...headers,
                },
                data: body || undefined,
            };
            logging_1.logger.debug(`Api request ${JSON.stringify(config, null, 2)}`);
            const apiResponse = await (0, axios_1.default)(config);
            const response = {
                status: apiResponse?.status,
                data: apiResponse?.data,
                headers: apiResponse?.headers
            };
            logging_1.logger.debug(`Api response ${JSON.stringify(config, null, 2)}`);
            return response;
        }
        catch (error) {
            if (error.response) {
                return {
                    status: error.response.status,
                    data: error.response.data,
                    error: error.message,
                };
            }
            return {
                status: 500,
                data: null,
                error: 'An unknown error occurred.',
            };
        }
    }
    static async get(url, headers = {}) {
        return this.request(url, 'GET', null, headers);
    }
    static async post(url, body, headers = {}) {
        return this.request(url, 'POST', body, headers);
    }
    static async put(url, body, headers = {}) {
        return this.request(url, 'PUT', body, headers);
    }
    static async delete(url, headers = {}) {
        return this.request(url, 'DELETE', null, headers);
    }
}
exports.RestUtil = RestUtil;

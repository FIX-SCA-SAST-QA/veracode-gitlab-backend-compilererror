"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAllowedURL = exports.handleError = exports.del = exports.put = exports.post = exports.get = void 0;
const axios_1 = __importDefault(require("axios"));
const net_1 = require("net");
const logging_1 = __importDefault(require("./logging"));
const get = async (url, headers, config) => {
    try {
        const validatedUrl = (0, exports.isAllowedURL)(url);
        if (!validatedUrl) {
            throw new Error("Invalid or unauthorized URL");
        }
        const response = await axios_1.default.get(validatedUrl, {
            ...config,
            headers: {
                ...config?.headers,
                ...headers
            },
        });
        return response.data;
    }
    catch (error) {
        (0, exports.handleError)(error);
        throw error;
    }
};
exports.get = get;
const post = async (url, data, headers, config) => {
    try {
        const validatedUrl = (0, exports.isAllowedURL)(url);
        if (!validatedUrl) {
            throw new Error("Invalid or unauthorized URL");
        }
        const response = await axios_1.default.post(validatedUrl, data, {
            ...config,
            headers: {
                ...config?.headers,
                ...headers
            }
        });
        return response;
    }
    catch (error) {
        (0, exports.handleError)(error);
        throw error;
    }
};
exports.post = post;
const put = async (url, data, config) => {
    try {
        const validatedUrl = (0, exports.isAllowedURL)(url);
        if (!validatedUrl) {
            throw new Error("Invalid or unauthorized URL");
        }
        const response = await axios_1.default.put(validatedUrl, data, config);
        return response.data;
    }
    catch (error) {
        (0, exports.handleError)(error);
        throw error;
    }
};
exports.put = put;
const del = async (url, config) => {
    try {
        const validatedUrl = (0, exports.isAllowedURL)(url);
        if (!validatedUrl) {
            throw new Error("Invalid or unauthorized URL");
        }
        const response = await axios_1.default.delete(validatedUrl, config);
        return response.data;
    }
    catch (error) {
        (0, exports.handleError)(error);
        throw error;
    }
};
exports.del = del;
const handleError = (error) => {
    if (axios_1.default.isAxiosError(error)) {
        console.error('Axios error:', error.message);
        if (error.response) {
            console.error('Response data:', error.response.data);
            console.error('Response status:', error.response.status);
        }
    }
    else {
        console.error('Unknown error:', error);
    }
};
exports.handleError = handleError;
const isAllowedURL = (url) => {
    try {
        const parsedURL = new URL(url);
        if ((0, net_1.isIP)(parsedURL.hostname)) {
            (0, logging_1.default)('warn', `Blocked request to IP address: ${parsedURL.hostname}`);
            return null;
        }
        return parsedURL.toString();
    }
    catch (error) {
        //console.log("Error parsing URL", error)
        return null;
    }
};
exports.isAllowedURL = isAllowedURL;

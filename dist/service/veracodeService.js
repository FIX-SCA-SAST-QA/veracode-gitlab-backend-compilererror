"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateVeracodeCreds = void 0;
const axios_1 = require("axios");
const logging_1 = require("../utils/logging");
const RestUtil_1 = require("../utils/RestUtil");
const util_1 = require("../utils/util");
const validateVeracodeCreds = async (vid, vkey, resourceUri, selfUserUri, userName) => {
    logging_1.logger.info(`Validating veracode credentials for ${userName} user`);
    if (resourceUri === "api.veracode.eu") {
        vid = vid.split('-')[1] || '';
        vkey = vkey.split('-')[1] || '';
    }
    const headers = {
        Authorization: (0, util_1.calculateAuthorizationHeader)({ id: vid, key: vkey, host: resourceUri, url: selfUserUri, method: 'GET' }),
        'Content-Type': 'application/json',
    };
    const appUrl = `https://${resourceUri}${selfUserUri}`;
    try {
        const response = await RestUtil_1.RestUtil.get(appUrl, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while validating veracode credentials for ${userName} user: ${error}`);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while validating veracode credentials: ${error}`,
        };
    }
};
exports.validateVeracodeCreds = validateVeracodeCreds;

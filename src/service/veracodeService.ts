import { HttpStatusCode } from "axios";
import { logger } from "../utils/logging";
import { RestUtil } from "../utils/RestUtil";
import { calculateAuthorizationHeader } from "../utils/util";

export const validateVeracodeCreds = async (vid: string, vkey: string, resourceUri: string, selfUserUri: string, userName: string) => {
    logger.info(`Validating veracode credentials for ${JSON.stringify(userName)} user`);
    if (resourceUri === "api.veracode.eu") {
        vid = vid.split('-')[1] || '';
        vkey = vkey.split('-')[1] || '';
    }
    const headers = {
        Authorization: calculateAuthorizationHeader({ id: vid, key: vkey, host: resourceUri, url: selfUserUri, method: 'GET' }),
        'Content-Type': 'application/json',
    };

    const appUrl = `https://${resourceUri}${selfUserUri}`;

    try {
        const response = await RestUtil.get(appUrl, headers);
        return response;
    } catch (error: any) {
        logger.error(`Error while validating veracode credentials for ${JSON.stringify(userName)} user: ${JSON.stringify(error)}`);
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while validating veracode credentials: ${error}`,
        }
    }
}
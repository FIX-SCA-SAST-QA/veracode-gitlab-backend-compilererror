import axios, { AxiosRequestConfig } from 'axios';
import { logger } from './logging';

export class RestUtil {
    static async request(url: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body: any = null, headers: Record<string, string> = {}): Promise<any> {
        try {
            const config: AxiosRequestConfig = {
                url,
                method,
                headers: {
                    'Content-Type': 'application/json',
                    ...headers,
                },
                data: body || undefined,
            };
            logger.debug(`Api request ${JSON.stringify(config, null, 2)}`);
            const apiResponse = await axios(config);
            const response = {
                status: apiResponse?.status,
                data: apiResponse?.data,
                headers: apiResponse?.headers
            };
            logger.debug(`Api response ${JSON.stringify(config, null, 2)}`);
            return response;
        } catch (error: any) {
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

    static async get(url: string, headers: Record<string, string> = {}): Promise<any> {
        return this.request(url, 'GET', null, headers);
    }

    static async post(url: string, body: any, headers: Record<string, string> = {}): Promise<any> {
        return this.request(url, 'POST', body, headers);
    }

    static async put(url: string, body: any, headers: Record<string, string> = {}): Promise<any> {
        return this.request(url, 'PUT', body, headers);
    }

    static async delete(url: string, headers: Record<string, string> = {}): Promise<any> {
        return this.request(url, 'DELETE', null, headers);
    }
}

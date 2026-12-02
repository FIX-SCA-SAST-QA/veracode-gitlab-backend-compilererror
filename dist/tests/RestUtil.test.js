"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
jest.mock('axios');
jest.mock('../utils/logging', () => ({
    logger: {
        debug: jest.fn(),
    },
}));
const axios_1 = __importDefault(require("axios"));
const logging_1 = require("../utils/logging");
const RestUtil_1 = require("../utils/RestUtil");
const mockedAxios = axios_1.default;
const mockedLogger = logging_1.logger;
describe('RestUtil', () => {
    const url = 'https://example.com/api';
    const headers = { Authorization: 'Bearer token' };
    const body = { key: 'value' };
    const responseData = { success: true };
    beforeEach(() => {
        jest.clearAllMocks();
    });
    describe('request', () => {
        it('should send GET request and return successful response', async () => {
            mockedAxios.mockResolvedValueOnce({ status: 200, data: responseData });
            const response = await RestUtil_1.RestUtil.get(url, headers);
            expect(mockedAxios).toHaveBeenCalledWith({
                url,
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    ...headers,
                },
                data: undefined,
            });
            expect(response).toEqual({ status: 200, data: responseData });
            expect(mockedLogger.debug).toHaveBeenCalledWith(expect.stringContaining('Api request'));
            expect(mockedLogger.debug).toHaveBeenCalledWith(expect.stringContaining('Api response'));
        });
        it('should send POST request with body', async () => {
            mockedAxios.mockResolvedValueOnce({ status: 201, data: responseData });
            const response = await RestUtil_1.RestUtil.post(url, body, headers);
            expect(mockedAxios).toHaveBeenCalledWith({
                url,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...headers,
                },
                data: body,
            });
            expect(response).toEqual({ status: 201, data: responseData });
        });
        it('should send PUT request with body', async () => {
            mockedAxios.mockResolvedValueOnce({ status: 200, data: responseData });
            const response = await RestUtil_1.RestUtil.put(url, body, headers);
            expect(response).toEqual({ status: 200, data: responseData });
        });
        it('should send DELETE request', async () => {
            mockedAxios.mockResolvedValueOnce({ status: 204, data: null });
            const response = await RestUtil_1.RestUtil.delete(url, headers);
            expect(response).toEqual({ status: 204, data: null });
        });
        it('should handle known error response from server', async () => {
            mockedAxios.mockRejectedValueOnce({
                response: {
                    status: 400,
                    data: { error: 'Bad Request' },
                },
                message: 'Request failed',
            });
            const response = await RestUtil_1.RestUtil.get(url, headers);
            expect(response).toEqual({
                status: 400,
                data: { error: 'Bad Request' },
                error: 'Request failed',
            });
        });
        it('should handle unknown error', async () => {
            mockedAxios.mockRejectedValueOnce(new Error('Something went wrong'));
            const response = await RestUtil_1.RestUtil.get(url, headers);
            expect(response).toEqual({
                status: 500,
                data: null,
                error: 'An unknown error occurred.',
            });
        });
    });
});

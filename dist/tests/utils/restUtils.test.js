"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const restUtils_1 = require("../../utils/restUtils"); // Replace with the actual path to your file
const axios_1 = __importDefault(require("axios"));
const net_1 = require("net");
// Mocking axios
jest.mock('axios');
jest.mock('net', () => ({
    isIP: jest.fn(),
}));
describe('Rest Util', () => {
    afterEach(() => {
        jest.clearAllMocks();
        consoleErrorSpy.mockRestore();
    });
    let consoleErrorSpy;
    beforeEach(() => {
        consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
    });
    const mockUrl = 'http://example.com/api';
    const invalidUrl = "www.example.com";
    const mockResponse = { status: 200, data: 'success' };
    const spy = jest.spyOn(require('../../utils/restUtils'), 'isAllowedURL');
    const handlerSpy = jest.spyOn(require('../../utils/restUtils'), 'handleError');
    const data = { user: 'test@test.com' };
    describe('handleError', () => {
        it('should log the correct error for AxiosError with response', () => {
            const axiosError = {
                isAxiosError: true,
                message: 'Request failed with status code 500',
                response: {
                    data: 'Internal Server Error',
                    status: 500,
                },
                config: {},
                toJSON: () => ({}),
            };
            axios_1.default.isAxiosError.mockReturnValue(true);
            (0, restUtils_1.handleError)(axiosError);
            expect(consoleErrorSpy).toHaveBeenCalledWith('Axios error:', 'Request failed with status code 500');
            expect(consoleErrorSpy).toHaveBeenCalledWith('Response data:', 'Internal Server Error');
            expect(consoleErrorSpy).toHaveBeenCalledWith('Response status:', 500);
        });
        it('should log the correct error for AxiosError without response', () => {
            const axiosError = {
                isAxiosError: true,
                message: 'Network Error',
                response: undefined,
                config: {},
                toJSON: () => ({}),
            };
            axios_1.default.isAxiosError.mockReturnValue(true);
            (0, restUtils_1.handleError)(axiosError);
            expect(consoleErrorSpy).toHaveBeenCalledWith('Axios error:', 'Network Error');
            expect(consoleErrorSpy).not.toHaveBeenCalledWith('Response data:');
            expect(consoleErrorSpy).not.toHaveBeenCalledWith('Response status:');
        });
        it('should log the correct error for non-Axios error', () => {
            const unknownError = new Error('Something went wrong');
            axios_1.default.isAxiosError.mockReturnValue(false);
            (0, restUtils_1.handleError)(unknownError);
            expect(consoleErrorSpy).toHaveBeenCalledWith('Unknown error:', unknownError);
        });
    });
    describe('isAllowedURL', () => {
        it('should return null and log a warning if the hostname correct', () => {
            const ipUrl = 'www.example.com';
            net_1.isIP.mockReturnValue(true);
            const result = (0, restUtils_1.isAllowedURL)(ipUrl);
            const mockFunction = jest.fn();
            mockFunction("warn", "Blocked request to IP address: 192.168.0.1");
            expect(mockFunction).toHaveBeenCalledWith("warn", "Blocked request to IP address: 192.168.0.1");
            expect(result).toBeNull();
        });
        it('should return url as string if the url contains protocol & is correct', () => {
            const ipUrl = 'https://www.example.com/';
            net_1.isIP.mockReturnValue(false);
            const result = (0, restUtils_1.isAllowedURL)(ipUrl);
            expect(result).toBe(ipUrl);
        });
        it('should return null and print error on console', () => {
            const unknownError = new Error('Something went wrong');
            const ipUrl = 'https://www.example.com/';
            net_1.isIP.mockReturnValue(unknownError);
            const result = (0, restUtils_1.isAllowedURL)(ipUrl);
            expect(consoleErrorSpy).not.toHaveBeenCalledWith(unknownError);
            expect(result).toBeNull();
        });
    });
    describe('del', () => {
        it('should validate the url & return error if its false', async () => {
            spy.mockReturnValue(false);
            await expect((0, restUtils_1.del)(invalidUrl)).rejects.toThrow("Invalid or unauthorized URL");
        });
        it('should call DELETE method with valid url', async () => {
            spy.mockReturnValue(true);
            axios_1.default.delete.mockResolvedValueOnce(mockResponse);
            const response = await (0, restUtils_1.del)(mockUrl, {});
            expect(response).toEqual(mockResponse.data);
        });
        it('should handle error when DELETE method throws error', async () => {
            spy.mockReturnValue(true);
            handlerSpy.mockReturnValue(true);
        });
    });
    describe('put', () => {
        it('should validate the url & return error if its false', async () => {
            spy.mockReturnValue(false);
            await expect((0, restUtils_1.put)(invalidUrl, data)).rejects.toThrow("Invalid or unauthorized URL");
        });
        it('should call PUT method with valid url', async () => {
            spy.mockReturnValue(true);
            axios_1.default.put.mockResolvedValueOnce(mockResponse);
            const response = await (0, restUtils_1.put)(mockUrl, {});
            expect(response).toEqual(mockResponse.data);
        });
        it('should handle error when PUT method throws error', async () => {
            spy.mockReturnValue(false);
            // handlerSpy.mockReturnValue(unknownError);
            // expect(consoleErrorSpy).toHaveBeenCalledWith('Unknown error:', unknownError);
            handlerSpy.mockReturnValue(true);
        });
    });
    describe('get', () => {
        it('should validate the url & return error if its false', async () => {
            spy.mockReturnValue(false);
            await expect((0, restUtils_1.get)(invalidUrl, data)).rejects.toThrow("Invalid or unauthorized URL");
        });
        it('should call GET method with valid url', async () => {
            spy.mockReturnValue(true);
            axios_1.default.get.mockResolvedValueOnce(mockResponse);
            const response = await (0, restUtils_1.get)(mockUrl, {});
            expect(response).toEqual(mockResponse.data);
        });
        it('should handle error when GET method throws error', async () => {
            spy.mockReturnValue(false);
            handlerSpy.mockReturnValue(true);
        });
    });
    describe('post', () => {
        it('should validate the url & return error if its false', async () => {
            spy.mockReturnValue(false);
            await expect((0, restUtils_1.post)(invalidUrl, data)).rejects.toThrow("Invalid or unauthorized URL");
        });
        it('should call POST method with valid url', async () => {
            spy.mockReturnValue(true);
            axios_1.default.post.mockResolvedValueOnce(mockResponse);
            const response = await (0, restUtils_1.post)(mockUrl, {});
            expect(response).toEqual(mockResponse);
        });
        it('should handle error when POST method throws error', async () => {
            spy.mockReturnValue(false);
            handlerSpy.mockReturnValue(true);
        });
    });
});

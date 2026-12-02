"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const veracodeService_1 = require("../../service/veracodeService"); // Adjust path as needed
const RestUtil_1 = require("../../utils/RestUtil");
const util_1 = require("../../utils/util");
const logging_1 = require("../../utils/logging");
const axios_1 = require("axios");
jest.mock('../../utils/RestUtil', () => ({
    RestUtil: {
        get: jest.fn()
    }
}));
jest.mock('../../utils/util', () => ({
    calculateAuthorizationHeader: jest.fn()
}));
jest.mock('../../utils/logging', () => ({
    logger: {
        info: jest.fn(),
        error: jest.fn()
    }
}));
describe('validateVeracodeCreds', () => {
    const mockVid = 'abc-12345';
    const mockVkey = 'xyz-67890';
    const mockUri = 'api.veracode.com';
    const mockSelfUri = '/self';
    const mockUser = 'testUser';
    const expectedAuthHeader = 'mocked-auth-header';
    beforeEach(() => {
        util_1.calculateAuthorizationHeader.mockReturnValue(expectedAuthHeader);
    });
    it('should call validateVeracodeCreds with correct parameters and return response on success', async () => {
        const mockResponse = { status: 200, data: { message: 'success' } };
        RestUtil_1.RestUtil.get.mockResolvedValue(mockResponse);
        const result = await (0, veracodeService_1.validateVeracodeCreds)(mockVid, mockVkey, mockUri, mockSelfUri, mockUser);
        expect(logging_1.logger.info).toHaveBeenCalledWith(`Validating veracode credentials for ${mockUser} user`);
        expect(RestUtil_1.RestUtil.get).toHaveBeenCalledWith(`https://${mockUri}${mockSelfUri}`, {
            Authorization: expectedAuthHeader,
            'Content-Type': 'application/json',
        });
        expect(result).toEqual(mockResponse);
    });
    it('should return error response and log error on failure', async () => {
        const mockError = new Error('Request failed');
        RestUtil_1.RestUtil.get.mockRejectedValue(mockError);
        const result = await (0, veracodeService_1.validateVeracodeCreds)(mockVid, mockVkey, mockUri, mockSelfUri, mockUser);
        expect(logging_1.logger.error).toHaveBeenCalledWith(`Error while validating veracode credentials for ${mockUser} user: ${mockError}`);
        expect(result).toEqual({
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while validating veracode credentials: ${mockError}`,
        });
    });
    it('should handle EU URI case by splitting vid and vkey', async () => {
        const mockResponse = { status: 200, data: { data: 'success' } };
        RestUtil_1.RestUtil.get.mockResolvedValue(mockResponse);
        const euVid = 'eu-vidPart';
        const euVkey = 'eu-vkeyPart';
        const resourceUri = 'api.veracode.eu';
        await (0, veracodeService_1.validateVeracodeCreds)(euVid, euVkey, resourceUri, mockSelfUri, mockUser);
        expect(util_1.calculateAuthorizationHeader).toHaveBeenCalledWith(expect.objectContaining({ id: 'vidPart', key: 'vkeyPart', host: resourceUri }));
    });
});

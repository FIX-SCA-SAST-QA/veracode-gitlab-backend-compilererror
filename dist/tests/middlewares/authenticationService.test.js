"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const authenticationService_1 = require("../../middlewares/authenticationService");
const node_principal_1 = require("@repo-tools/node-principal");
const he_1 = require("he");
jest.mock('@repo-tools/node-principal', () => ({
    getClaims: jest.fn(),
}));
describe('Principal Validation Middleware and Helpers', () => {
    const PRINCIPAL_HEADER_KEY = 'x-auth-token';
    beforeEach(() => {
        jest.clearAllMocks();
    });
    const mockRequest = (data) => ({
        headers: data.headers || {},
        body: data.body || {},
        query: data.query || {},
        params: data.params || {},
    });
    const mockResponse = () => {
        const res = {};
        res.status = jest.fn().mockReturnValue(res);
        res.send = jest.fn().mockReturnValue(res);
        return res;
    };
    const mockNext = jest.fn();
    describe('getClaimsFromPrincipal', () => {
        it('should throw error if userId is missing in claims', async () => {
            const mockClaims = { sub: {} };
            node_principal_1.getClaims.mockResolvedValue(mockClaims);
            await expect((0, authenticationService_1.getClaimsFromPrincipal)('principal')).rejects.toThrow(authenticationService_1.PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR);
        });
        it('should throw error if organizationId is missing in claims', async () => {
            const mockClaims = { sub: { userId: '123' } };
            node_principal_1.getClaims.mockResolvedValue(mockClaims);
            await expect((0, authenticationService_1.getClaimsFromPrincipal)('principal')).rejects.toThrow(authenticationService_1.PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR);
        });
        it('should return claims when userId and organizationId are present', async () => {
            const mockClaims = { sub: { userId: '123', organizationId: '456' } };
            node_principal_1.getClaims.mockResolvedValue(mockClaims);
            const claims = await (0, authenticationService_1.getClaimsFromPrincipal)('principal');
            expect(claims).toEqual(mockClaims);
        });
    });
    describe('isAuthorized', () => {
        it('should return true if user has appropriate permissions and features', () => {
            const claims = { sub: { permissions: ['repoScanDiscovery'], features: ['ENABLE_REPO_SCANNING'] } };
            expect((0, authenticationService_1.isAuthorized)(claims)).toBe(true);
        });
        it('should return false if user lacks permissions', () => {
            const claims = { sub: { permissions: [], features: ['ENABLE_REPO_SCANNING'] } };
            expect((0, authenticationService_1.isAuthorized)(claims)).toBe(false);
        });
        it('should return false if user lacks features', () => {
            const claims = { sub: { permissions: ['repoScanDiscovery'], features: [] } };
            expect((0, authenticationService_1.isAuthorized)(claims)).toBe(false);
        });
    });
    describe('validatePrincipal (middleware)', () => {
        it('should call next() if the principal is valid and authorized', async () => {
            const claims = { sub: { userId: '123', organizationId: '456' } };
            node_principal_1.getClaims.mockResolvedValue(claims);
            const req = mockRequest({ headers: { 'x-auth-token': 'valid-token' } });
            const res = mockResponse();
            await (0, authenticationService_1.validatePrincipal)(req, res, mockNext);
            expect(mockNext).toHaveBeenCalled();
        });
        it('should call next with error if principal is unauthorized', async () => {
            const claims = { sub: { userId: '123', organizationId: '456', permissions: [], features: [] } };
            node_principal_1.getClaims.mockResolvedValue(claims);
            const req = mockRequest({ headers: { 'x-auth-token': 'invalid-token' } });
            const res = mockResponse();
            await (0, authenticationService_1.validatePrincipal)(req, res, mockNext);
            expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
            const errorArg = mockNext.mock.calls[0][0];
            if (errorArg instanceof Error) {
                expect(errorArg.message).toBe(authenticationService_1.PRINCIPAL_UNAUTHORIZED);
            }
        });
        it('should call next with error if an exception occurs', async () => {
            node_principal_1.getClaims.mockRejectedValue(new Error('Some error'));
            const req = mockRequest({ headers: { 'x-auth-token': 'error-token' } });
            const res = mockResponse();
            await (0, authenticationService_1.validatePrincipal)(req, res, mockNext);
            expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
        });
    });
    describe('sanitizeRequest (middleware)', () => {
        it('should sanitize strings in body, query, and params', () => {
            const req = mockRequest({
                query: { search: 'hello <b>world</b>' },
                params: { id: '123 <img>' },
            });
            const res = mockResponse();
            const next = jest.fn();
            (0, authenticationService_1.sanitizeRequest)(req, res, next);
            expect(req.query.search).toBe((0, he_1.encode)('hello <b>world</b>'));
            expect(req.params.id).toBe((0, he_1.encode)('123 <img>'));
            expect(next).toHaveBeenCalled();
        });
    });
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("../index");
const supertest_1 = __importDefault(require("supertest"));
const logging_1 = __importDefault(require("../utils/logging"));
const config_1 = require("../config/config");
const service_1 = require("../service/service");
const authenticationService_1 = require("../middlewares/authenticationService");
jest.mock('../db', () => ({
    connectDatabase: jest.fn().mockResolvedValue('Connected to mock DB'),
}));
jest.mock('../config/config', () => ({
    appConfig: jest.fn().mockReturnValue({
        appName: 'TestApp',
        userPat: 'vc-user-access-token',
        installationToken: 'vc-user-installation-token',
        veracodeProjectId: 'vc-veracode-project-id',
        supportedEvents: ['Push Hook', 'Merge Request Hook', 'Issue Hook', 'Note Hook'],
        pushEventName: 'Push Hook',
        pullRequestEventName: 'Merge Request Hook',
        issueEventName: 'Issue Hook',
        commentEventName: 'Note Hook',
        nonceSize: 16,
        gitlabHost: 'gitlab.com',
        requestVersion: 'vcode_request_version_1',
        authorizationScheme: 'VERACODE-HMAC-SHA-256',
        noteAbleType: 'Issue',
        zeroHash: '0000000000000000000000000000000000000000',
    }),
}));
jest.mock('../utils/logging');
jest.mock('../service/service', () => ({
    veracodeScan: jest.fn(),
    onDemandveracodeScan: jest.fn(),
    fetchGitlabUserByToken: jest.fn(),
    executeUninstallation: jest.fn(),
    getGroupsByFlag: jest.fn(),
    executeInstallation: jest.fn(),
    executeUpdateCredentials: jest.fn(),
    checkHostExists: jest.fn(),
}));
jest.mock('../middlewares/authenticationService', () => ({
    getClaimsFromPrincipal: jest.fn(),
    getPrincipalFromHeaders: jest.fn(),
    validatePrincipal: jest.fn().mockImplementation((req, res, next) => next()),
    sanitizeRequest: jest.fn().mockImplementation((req, res, next) => next()),
}));
beforeAll(() => {
    expect(logging_1.default).toHaveBeenCalledWith('info', `${(0, config_1.appConfig)().appName} is ready to run`);
});
describe('GET /health route', () => {
    it('should return 200 if the app is ready', async () => {
        (0, index_1.setIsReady)(true);
        const res = await (0, supertest_1.default)(index_1.app).get('/health');
        expect(res.status).toBe(200);
        expect(res.text).toBe('Health check ok');
    });
    it('should return 503 if the app is not ready', async () => {
        (0, index_1.setIsReady)(false);
        const res = await (0, supertest_1.default)(index_1.app).get('/health');
        expect(res.status).toBe(503);
        expect(res.text).toBe('Health check - not ready');
    });
});
describe('POST /event', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });
    it('should return 400 if required headers are missing', async () => {
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Push Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .send();
        expect(res.status).toBe(400);
        expect(res.text).toBe('Please include the following headers: vc-user-access-token, vc-veracode-project-id, vc-user-installation-token');
        expect(logging_1.default).toHaveBeenCalledWith('error', expect.stringContaining('Please include the following headers'));
    });
    it('should return 200 for unsupported event', async () => {
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'unsupported_event')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send();
        expect(res.status).toBe(200);
        expect(res.text).toBe('Unsupported unsupported_event event');
    });
    it('should return 200 for supported event (veracodeScan success)', async () => {
        const mockResponse = { isExecuted: true, statusMessage: 'Veracode scans executed successfully' };
        service_1.veracodeScan.mockResolvedValue(mockResponse);
        const requestBody = { ref: 'refs/heads/main', after: 'abc123' };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Push Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Veracode scans executed successfully');
        expect(service_1.veracodeScan).toHaveBeenCalledWith(requestBody, 'Push Hook', 'user-pat', 'veracode-project-id', 'installation-token');
    });
    it('should handle veracodeScan failure', async () => {
        service_1.veracodeScan.mockRejectedValue(new Error('Test error'));
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Push Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send({ ref: 'refs/heads/main', after: 'abc123' });
        expect(res.status).toBe(200);
        expect(res.text).toContain('Error : Something went wrong while executing Veracode scans');
    });
    it('should handle issue event (onDemandveracodeScan)', async () => {
        const mockResponse = { isExecuted: true, statusMessage: 'Veracode scans executed successfully' };
        service_1.onDemandveracodeScan.mockResolvedValue(mockResponse);
        const requestBody = { object_attributes: { id: 1 } };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Issue Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Veracode scans executed successfully');
        expect(service_1.onDemandveracodeScan).toHaveBeenCalledWith(requestBody, 'Issue Hook', 'user-pat', 'veracode-project-id', 'installation-token');
    });
    it('should return 200 for push event with deleted branch', async () => {
        const requestBody = { ref: 'refs/heads/feature-branch', after: '0000000000000000000000000000000000000000' };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Push Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Unsupported Push Hook event for the deleted branch feature-branch');
        expect(service_1.veracodeScan).not.toHaveBeenCalled();
    });
    it('should handle merge request event (veracodeScan)', async () => {
        const mockResponse = { isExecuted: true, statusMessage: 'Veracode scans executed successfully' };
        service_1.veracodeScan.mockResolvedValue(mockResponse);
        const requestBody = { object_attributes: { iid: 1, source_branch: 'feature', target_branch: 'main' } };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Merge Request Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Veracode scans executed successfully');
        expect(service_1.veracodeScan).toHaveBeenCalledWith(requestBody, 'Merge Request Hook', 'user-pat', 'veracode-project-id', 'installation-token');
    });
    it('should handle comment event with valid noteable_type (onDemandveracodeScan)', async () => {
        const mockResponse = { isExecuted: true, statusMessage: 'Veracode scans executed successfully' };
        service_1.onDemandveracodeScan.mockResolvedValue(mockResponse);
        const requestBody = { object_attributes: { noteable_type: 'Issue', note: 'test comment' } };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Note Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Veracode scans executed successfully');
        expect(service_1.onDemandveracodeScan).toHaveBeenCalledWith(requestBody, 'Note Hook', 'user-pat', 'veracode-project-id', 'installation-token');
    });
    it('should return 200 for comment event with invalid noteable_type', async () => {
        const requestBody = { object_attributes: { noteable_type: 'MergeRequest', note: 'test comment' } };
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/event')
            .set('x-gitlab-event', 'Note Hook')
            .set('x-gitlab-instance', 'gitlab.com')
            .set('vc-user-access-token', 'user-pat')
            .set('vc-user-installation-token', 'installation-token')
            .set('vc-veracode-project-id', 'veracode-project-id')
            .send(requestBody);
        expect(res.status).toBe(200);
        expect(res.text).toBe('Unsupported Note Hook event');
        expect(service_1.onDemandveracodeScan).not.toHaveBeenCalled();
    });
});
describe('POST /uninstall', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });
    it('should return 200 if username is null', async () => {
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: null });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/uninstall')
            .set('Authorization', 'Bearer test-token')
            .send();
        expect(res.status).toBe(200);
    });
    it('should return 200 if uninstallation succeeds', async () => {
        const mockClaims = {
            sub: {
                organizationId: 123,
                userId: 123,
            }
        };
        authenticationService_1.getClaimsFromPrincipal.mockResolvedValue(mockClaims);
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: 'gitlab-user' });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/uninstall')
            .set('Authorization', 'Bearer test-token')
            .send({ hostName: 'gitlab.com', privateToken: 'test-token' });
        expect(res.status).toBe(200);
        expect(service_1.executeUninstallation).toHaveBeenCalled();
    });
});
describe('POST /groups', () => {
    beforeEach(() => jest.clearAllMocks());
    it('should return 200 if username is null', async () => {
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: null });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/groups')
            .set('Authorization', 'Bearer test-token')
            .send({ privateToken: 'test-token' });
        expect(res.status).toBe(200);
    });
    it('should return 200 if getGroupsByFlag succeeds', async () => {
        const mockClaims = {
            analytics_host: 'gitlab.com',
            analytics_organization_id: 'org123',
            account_name: 'Test'
        };
        authenticationService_1.getClaimsFromPrincipal.mockResolvedValue(mockClaims);
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: 'gitlab-user' });
        service_1.getGroupsByFlag.mockResolvedValue({ data: [], status: 200 });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/groups')
            .set('Authorization', 'Bearer test-token')
            .send({ privateToken: 'test-token' });
        expect(res.status).toBe(200);
        expect(service_1.getGroupsByFlag).toHaveBeenCalled();
    });
});
describe('POST /install', () => {
    beforeEach(() => jest.clearAllMocks());
    it('should return 200 if username is null', async () => {
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: null });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/install')
            .set('Authorization', 'Bearer test-token')
            .send();
        expect(res.status).toBe(200);
    });
    it('should return 200 if installation succeeds', async () => {
        const mockClaims = { sub: { organizationId: 123, userId: 123 } };
        authenticationService_1.getClaimsFromPrincipal.mockResolvedValue(mockClaims);
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: 'gitlab-user' });
        const res = await (0, supertest_1.default)(index_1.app)
            .post('/install')
            .set('Authorization', 'Bearer test-token')
            .send({ hostName: 'gitlab.com', privateToken: 'test-token' });
        expect(res.status).toBe(200);
        expect(service_1.executeInstallation).toHaveBeenCalled();
    });
});
describe('PUT /updateCredential', () => {
    beforeEach(() => jest.clearAllMocks());
    it('should return 200 if username is null', async () => {
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: null });
        const res = await (0, supertest_1.default)(index_1.app)
            .put('/updateCredential')
            .set('Authorization', 'Bearer test-token')
            .send({ privateToken: 'abc' });
        expect(res.status).toBe(200);
    });
    it('should call executeUpdateCredentials if username exists', async () => {
        const mockClaims = { sub: { organizationId: 'org123', userId: 'user123' } };
        authenticationService_1.getClaimsFromPrincipal.mockResolvedValue(mockClaims);
        service_1.fetchGitlabUserByToken.mockResolvedValue({ username: 'gitlab-user' });
        await (0, supertest_1.default)(index_1.app)
            .put('/updateCredential')
            .set('Authorization', 'Bearer test-token')
            .send({ privateToken: 'new-token' });
        expect(service_1.executeUpdateCredentials).toHaveBeenCalled();
    });
});
describe('GET /api/v1/validate/:hostName', () => {
    beforeEach(() => jest.clearAllMocks());
    it('should return 404 if hostName is missing', async () => {
        const res = await (0, supertest_1.default)(index_1.app).get('/api/v1/validate/');
        expect(res.status).toBe(404);
    });
    it('should return 200 if host exists', async () => {
        const mockResponse = { status: 200, message: 'Host exists' };
        service_1.checkHostExists.mockResolvedValue(mockResponse);
        const res = await (0, supertest_1.default)(index_1.app).get('/api/v1/validate/example.com');
        expect(res.body).toEqual(mockResponse);
        expect(service_1.checkHostExists).toHaveBeenCalledWith('example.com');
    });
    it('should return 500 if checkHostExists fails', async () => {
        service_1.checkHostExists.mockRejectedValue(new Error('Simulated failure'));
        const res = await (0, supertest_1.default)(index_1.app).get('/api/v1/validate/test-host');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(500);
        expect(res.body.message).toContain('Internal server error');
    });
});

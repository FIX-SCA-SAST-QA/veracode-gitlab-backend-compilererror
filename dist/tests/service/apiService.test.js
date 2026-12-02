"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const apiServices_1 = require("../../service/apiServices");
const RestUtil_1 = require("../../utils/RestUtil");
const logging_1 = require("../../utils/logging");
jest.mock('../../utils/RestUtil', () => ({
    RestUtil: {
        post: jest.fn(),
        get: jest.fn(),
        put: jest.fn(),
        delete: jest.fn(),
    }
}));
jest.mock('../../utils/logging', () => ({
    logger: {
        info: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
    },
}));
describe('GitLab Utility Functions', () => {
    const hostName = 'gitlab.example.com';
    const accessToken = 'dummyToken';
    const groupId = 123;
    const groupPath = 'test-group';
    const projectPath = 'test-project';
    const varKey = 'KEY';
    const varValue = 'VALUE';
    const hookRequest = { url: 'https://example.com/webhook' };
    const page = 1;
    const perPage = 100;
    const isValidVeracodeUser = false;
    const searchQuery = 'ab';
    const sort = "desc";
    const orderBy = "name";
    afterEach(() => {
        jest.clearAllMocks();
    });
    test('createVeracodeProject - success', async () => {
        RestUtil_1.RestUtil.post.mockResolvedValue({ status: 201 });
        const result = await (0, apiServices_1.createVeracodeProject)(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath');
        expect(RestUtil_1.RestUtil.post).toHaveBeenCalled();
        expect(result).toEqual({ status: 201 });
    });
    test('createVeracodeProject - failure', async () => {
        RestUtil_1.RestUtil.post.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.createVeracodeProject)(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath');
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('createAndImportVeracodeProject - success', async () => {
        RestUtil_1.RestUtil.post.mockResolvedValue({ status: 201 });
        const result = await (0, apiServices_1.createAndImportVeracodeProject)(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath', 'importUrl');
        expect(RestUtil_1.RestUtil.post).toHaveBeenCalled();
        expect(result).toEqual({ status: 201 });
    });
    test('createAndImportVeracodeProject - failure', async () => {
        RestUtil_1.RestUtil.post.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.createAndImportVeracodeProject)(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath', 'importUrl');
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('setPipelineVarOnProject - success', async () => {
        RestUtil_1.RestUtil.post.mockResolvedValue({ status: 201 });
        const result = await (0, apiServices_1.setPipelineVarOnProject)(hostName, accessToken, 456, projectPath, varKey, varValue);
        expect(RestUtil_1.RestUtil.post).toHaveBeenCalled();
        expect(result.status).toBe(201);
    });
    test('setPipelineVarOnProject - failure', async () => {
        RestUtil_1.RestUtil.post.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.setPipelineVarOnProject)(hostName, accessToken, 456, projectPath, varKey, varValue);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('createWebhook - success', async () => {
        RestUtil_1.RestUtil.post.mockResolvedValue({ status: 201 });
        const result = await (0, apiServices_1.createWebhook)(hostName, accessToken, groupId, groupPath, hookRequest);
        expect(RestUtil_1.RestUtil.post).toHaveBeenCalled();
        expect(result.status).toBe(201);
    });
    test('createWebhook - failure', async () => {
        RestUtil_1.RestUtil.post.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.createWebhook)(hostName, accessToken, groupId, groupPath, hookRequest);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('fetchGitlabUser - success', async () => {
        RestUtil_1.RestUtil.get.mockResolvedValue({ status: 200, data: { username: 'test' } });
        const result = await (0, apiServices_1.fetchGitlabUser)(hostName, accessToken);
        expect(RestUtil_1.RestUtil.get).toHaveBeenCalled();
        expect(result.data.username).toBe('test');
    });
    test('fetchGitlabUser - failure', async () => {
        RestUtil_1.RestUtil.get.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.fetchGitlabUser)(hostName, accessToken);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('fetchAllGroups - success', async () => {
        RestUtil_1.RestUtil.get.mockResolvedValue({
            status: 200,
            data: [{ id: 1, name: 'group1' }],
            headers: {
                'x-total': '1',
                'x-next-page': '2'
            }
        });
        const result = await (0, apiServices_1.fetchAllGroups)(hostName, accessToken, 'testuser', page, perPage, isValidVeracodeUser, searchQuery, sort, orderBy);
        expect(RestUtil_1.RestUtil.get).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
        expect(result.total).toBe(1);
        expect(result.nextPageNumber).toBe(2);
    });
    test('fetchAllGroups - failure', async () => {
        RestUtil_1.RestUtil.get.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.fetchAllGroups)(hostName, accessToken, 'testuser', page, perPage, isValidVeracodeUser);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('fetchAllGroups - missing headers still returns object', async () => {
        RestUtil_1.RestUtil.get.mockResolvedValue({
            status: 200,
            data: [{ id: 1 }],
            headers: {}
        });
        const result = await (0, apiServices_1.fetchAllGroups)(hostName, accessToken, 'user', 1, 100, isValidVeracodeUser);
        expect(result.total).toBeNaN();
        expect(result.nextPageNumber).toBeNaN();
    });
    test('fetchAllGroups - verifies URL params added', async () => {
        const mockGet = RestUtil_1.RestUtil.get;
        mockGet.mockResolvedValue({
            status: 200,
            data: [],
            headers: { 'x-total': '0', 'x-next-page': '0' }
        });
        await (0, apiServices_1.fetchAllGroups)(hostName, accessToken, 'testuser', 1, 50, isValidVeracodeUser, 'abc', 'desc', 'name');
        const urlCalled = mockGet.mock.calls[0][0];
        expect(urlCalled).toContain('search=abc');
        expect(urlCalled).toContain('sort=desc');
        expect(urlCalled).toContain('order_by=name');
    });
    test('getProjectByPath - success', async () => {
        RestUtil_1.RestUtil.get.mockResolvedValue({ status: 200, data: [{ id: 1, name: 'group1' }] });
        const result = await (0, apiServices_1.getProjectByPath)(hostName, accessToken, 'testuser', 'projectPath');
        expect(RestUtil_1.RestUtil.get).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
    });
    test('getProjectByPath - failure', async () => {
        RestUtil_1.RestUtil.get.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.getProjectByPath)(hostName, accessToken, 'testuser', 'projectPath');
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe('500');
    });
    test('updateVeracodeProject - success', async () => {
        RestUtil_1.RestUtil.put.mockResolvedValue({ status: 200 });
        const result = await (0, apiServices_1.updateVeracodeProject)(hostName, accessToken, groupPath, 999, 'repoName');
        expect(RestUtil_1.RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });
    test('updateVeracodeProject - failure', async () => {
        RestUtil_1.RestUtil.put.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.updateVeracodeProject)(hostName, accessToken, groupPath, 999, 'repoName');
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('updateWebhookHeader - success', async () => {
        RestUtil_1.RestUtil.put.mockResolvedValue({ status: 200 });
        const result = await (0, apiServices_1.updateWebhookHeader)(hostName, accessToken, 123, 456, { url: 'https://hook.com' });
        expect(RestUtil_1.RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });
    test('updateWebhookHeader - failure', async () => {
        RestUtil_1.RestUtil.put.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.updateWebhookHeader)(hostName, accessToken, 123, 456, { url: 'https://hook.com' });
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('updatePipelineVarOnProject - success', async () => {
        RestUtil_1.RestUtil.put.mockResolvedValue({ status: 200 });
        const result = await (0, apiServices_1.updatePipelineVarOnProject)(hostName, accessToken, 789, 'VAR_KEY', 'NEW_VALUE');
        expect(RestUtil_1.RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });
    test('updatePipelineVarOnProject - failure', async () => {
        RestUtil_1.RestUtil.put.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.updatePipelineVarOnProject)(hostName, accessToken, 789, 'VAR_KEY', 'NEW_VALUE');
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('deleteProject - success', async () => {
        RestUtil_1.RestUtil.delete.mockResolvedValue({ status: 204 });
        const result = await (0, apiServices_1.deleteProject)(hostName, accessToken, 333);
        expect(RestUtil_1.RestUtil.delete).toHaveBeenCalled();
        expect(result.status).toBe(204);
    });
    test('deleteProject - failure', async () => {
        RestUtil_1.RestUtil.delete.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.deleteProject)(hostName, accessToken, 333);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
    test('deleteWebhook - success', async () => {
        RestUtil_1.RestUtil.delete.mockResolvedValue({ status: 204 });
        const result = await (0, apiServices_1.deleteWebhook)(hostName, accessToken, 123, 999);
        expect(RestUtil_1.RestUtil.delete).toHaveBeenCalled();
        expect(result.status).toBe(204);
    });
    test('deleteWebhook - failure', async () => {
        RestUtil_1.RestUtil.delete.mockRejectedValue(new Error('API error'));
        const result = await (0, apiServices_1.deleteWebhook)(hostName, accessToken, 123, 999);
        expect(logging_1.logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
});

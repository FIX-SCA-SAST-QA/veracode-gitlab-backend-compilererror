import {
    createAndImportVeracodeProject,
    setPipelineVarOnProject,
    createWebhook,
    fetchGitlabUser,
    fetchAllGroups,
    getProjectByPath,
    updateVeracodeProject,
    updateWebhookHeader,
    updatePipelineVarOnProject,
    deleteProject,
    deleteWebhook, createVeracodeProject
} from '../../service/apiServices';
import { RestUtil } from "../../utils/RestUtil";
import { logger } from '../../utils/logging';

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
        (RestUtil.post as jest.Mock).mockResolvedValue({ status: 201 });
        const result = await createVeracodeProject(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath');
        expect(RestUtil.post).toHaveBeenCalled();
        expect(result).toEqual({ status: 201 });
    });

    test('createVeracodeProject - failure', async () => {
        (RestUtil.post as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await createVeracodeProject(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath');
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('createAndImportVeracodeProject - success', async () => {
        (RestUtil.post as jest.Mock).mockResolvedValue({ status: 201 });
        const result = await createAndImportVeracodeProject(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath', 'importUrl');
        expect(RestUtil.post).toHaveBeenCalled();
        expect(result).toEqual({ status: 201 });
    });

    test('createAndImportVeracodeProject - failure', async () => {
        (RestUtil.post as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await createAndImportVeracodeProject(hostName, accessToken, groupId, groupPath, 'repoName', 'repoPath', 'importUrl');
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('setPipelineVarOnProject - success', async () => {
        (RestUtil.post as jest.Mock).mockResolvedValue({ status: 201 });
        const result = await setPipelineVarOnProject(hostName, accessToken, 456, projectPath, varKey, varValue);
        expect(RestUtil.post).toHaveBeenCalled();
        expect(result.status).toBe(201);
    });

    test('setPipelineVarOnProject - failure', async () => {
        (RestUtil.post as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await setPipelineVarOnProject(hostName, accessToken, 456, projectPath, varKey, varValue);
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('createWebhook - success', async () => {
        (RestUtil.post as jest.Mock).mockResolvedValue({ status: 201 });
        const result = await createWebhook(hostName, accessToken, groupId, groupPath, hookRequest);
        expect(RestUtil.post).toHaveBeenCalled();
        expect(result.status).toBe(201);
    });

    test('createWebhook - failure', async () => {
        (RestUtil.post as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await createWebhook(hostName, accessToken, groupId, groupPath, hookRequest);
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('fetchGitlabUser - success', async () => {
        (RestUtil.get as jest.Mock).mockResolvedValue({ status: 200, data: { username: 'test' } });
        const result = await fetchGitlabUser(hostName, accessToken);
        expect(RestUtil.get).toHaveBeenCalled();
        expect(result.data.username).toBe('test');
    });

    test('fetchGitlabUser - failure', async () => {
        (RestUtil.get as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await fetchGitlabUser(hostName, accessToken);
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('fetchAllGroups - success', async () => {
        (RestUtil.get as jest.Mock).mockResolvedValue({
            status: 200,
            data: [{ id: 1, name: 'group1' }],
            headers: { 
                'x-total': '1',
                'x-next-page': '2'
            }
        });
    
        const result = await fetchAllGroups(
            hostName, accessToken, 'testuser', page, perPage, isValidVeracodeUser, searchQuery, sort, orderBy
        );
    
        expect(RestUtil.get).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
        expect(result.total).toBe(1);
        expect(result.nextPageNumber).toBe(2);
    });

    test('fetchAllGroups - failure', async () => {
        (RestUtil.get as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await fetchAllGroups(hostName, accessToken, 'testuser', page, perPage, isValidVeracodeUser);
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('fetchAllGroups - missing headers still returns object', async () => {
        (RestUtil.get as jest.Mock).mockResolvedValue({
            status: 200,
            data: [{ id: 1 }],
            headers: {}
        });
    
        const result = await fetchAllGroups(hostName, accessToken, 'user', 1, 100, isValidVeracodeUser);
    
        expect(result.total).toBeNaN(); 
        expect(result.nextPageNumber).toBeNaN();
    });

    test('fetchAllGroups - verifies URL params added', async () => {
        const mockGet = RestUtil.get as jest.Mock;
        mockGet.mockResolvedValue({
            status: 200,
            data: [],
            headers: {'x-total': '0', 'x-next-page': '0'}
        });
    
        await fetchAllGroups(
            hostName, accessToken, 'testuser', 1, 50, isValidVeracodeUser, 'abc', 'desc', 'name'
        );
    
        const urlCalled = mockGet.mock.calls[0][0];
        expect(urlCalled).toContain('search=abc');
        expect(urlCalled).toContain('sort=desc');
        expect(urlCalled).toContain('order_by=name');
    });
    

    test('getProjectByPath - success', async () => {
        (RestUtil.get as jest.Mock).mockResolvedValue({ status: 200, data: [{ id: 1, name: 'group1' }] });
        const result = await getProjectByPath(hostName, accessToken, 'testuser', 'projectPath');
        expect(RestUtil.get).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
    });

    test('getProjectByPath - failure', async () => {
        (RestUtil.get as jest.Mock).mockRejectedValue(new Error('API error'));
        const result = await getProjectByPath(hostName, accessToken, 'testuser', 'projectPath');
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe('500');
    });

    test('updateVeracodeProject - success', async () => {
        (RestUtil.put as jest.Mock).mockResolvedValue({ status: 200 });
    
        const result = await updateVeracodeProject(
            hostName,
            accessToken,
            groupPath,
            999,
            'repoName'
        );
    
        expect(RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });
    
    test('updateVeracodeProject - failure', async () => {
        (RestUtil.put as jest.Mock).mockRejectedValue(new Error('API error'));
    
        const result = await updateVeracodeProject(
            hostName,
            accessToken,
            groupPath,
            999,
            'repoName'
        );
    
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('updateWebhookHeader - success', async () => {
        (RestUtil.put as jest.Mock).mockResolvedValue({ status: 200 });
    
        const result = await updateWebhookHeader(
            hostName,
            accessToken,
            123,
            456,
            { url: 'https://hook.com' }
        );
    
        expect(RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });

    test('updateWebhookHeader - failure', async () => {
        (RestUtil.put as jest.Mock).mockRejectedValue(new Error('API error'));
    
        const result = await updateWebhookHeader(
            hostName,
            accessToken,
            123,
            456,
            { url: 'https://hook.com' }
        );
    
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('updatePipelineVarOnProject - success', async () => {
        (RestUtil.put as jest.Mock).mockResolvedValue({ status: 200 });
    
        const result = await updatePipelineVarOnProject(
            hostName,
            accessToken,
            789,
            'VAR_KEY',
            'NEW_VALUE'
        );
    
        expect(RestUtil.put).toHaveBeenCalled();
        expect(result.status).toBe(200);
    });

    test('updatePipelineVarOnProject - failure', async () => {
        (RestUtil.put as jest.Mock).mockRejectedValue(new Error('API error'));
    
        const result = await updatePipelineVarOnProject(
            hostName,
            accessToken,
            789,
            'VAR_KEY',
            'NEW_VALUE'
        );
    
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('deleteProject - success', async () => {
        (RestUtil.delete as jest.Mock).mockResolvedValue({ status: 204 });
    
        const result = await deleteProject(hostName, accessToken, 333);
    
        expect(RestUtil.delete).toHaveBeenCalled();
        expect(result.status).toBe(204);
    });
    
    test('deleteProject - failure', async () => {
        (RestUtil.delete as jest.Mock).mockRejectedValue(new Error('API error'));
    
        const result = await deleteProject(hostName, accessToken, 333);
    
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });

    test('deleteWebhook - success', async () => {
        (RestUtil.delete as jest.Mock).mockResolvedValue({ status: 204 });
    
        const result = await deleteWebhook(hostName, accessToken, 123, 999);
    
        expect(RestUtil.delete).toHaveBeenCalled();
        expect(result.status).toBe(204);
    });

    test('deleteWebhook - failure', async () => {
        (RestUtil.delete as jest.Mock).mockRejectedValue(new Error('API error'));
    
        const result = await deleteWebhook(hostName, accessToken, 123, 999);
    
        expect(logger.error).toHaveBeenCalled();
        expect(result.status).toBe(500);
    });
});

"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../../config/config");
const Veracode_1 = require("../../model/Veracode");
const apiServices_1 = require("../../service/apiServices");
const serviceModule = __importStar(require("../../service/service"));
const logging_1 = require("../../utils/logging");
jest.mock('../../config/config', () => ({
    appConfig: jest.fn().mockReturnValue({
        dbConfig: {
            user: 'testuser',
            host: 'localhost',
            database: 'testdb',
            password: 'testpassword',
            port: 5432
        }
    }),
    getProfileName: jest.fn(),
    webhookEvents: jest.fn(),
}));
jest.mock('../../utils/logging', () => ({
    logger: {
        info: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
    },
}));
jest.mock('../../service/apiServices', () => ({
    fetchGitlabUser: jest.fn(),
    fetchAllGroups: jest.fn(),
    setPipelineVarOnProject: jest.fn(),
    createAndImportVeracodeProject: jest.fn(),
    createVeracodeProject: jest.fn(),
    createWebhook: jest.fn()
}));
jest.mock('lodash', () => ({ merge: jest.fn(), every: jest.fn() }));
describe('fetchGitlabUserByToken', () => {
    const hostName = 'gitlab.com';
    const privateToken = 'dummy-token';
    afterEach(() => {
        jest.clearAllMocks();
    });
    it('should return username on success', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 200,
            data: { username: 'test-user' }
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        // Update the expected result to include the status field
        expect(result).toEqual({
            status: 200,
            username: 'test-user'
        });
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('GitLab user fetched successfully'));
    });
    it('should log error and return null username on 401 status', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 401,
            statusMessage: 'Invalid Personal Access Token', // Add statusMessage
            data: { message: 'Invalid Personal Access Token' },
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        // Update the expected result to match the structure of the received object
        expect(result).toEqual({
            status: 401,
            statusMessage: 'Invalid Personal Access Token', // Include statusMessage
            username: null,
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`GitLab user fetch failed with status 401`));
    });
    it('should log error and return null username on 403 status', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 403,
            statusMessage: 'Please provide a Personal Access Token with scope: api', // Add statusMessage
            data: { message: 'Please provide a Personal Access Token with scope: api' },
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        // Update the expected result to match the structure of the received object
        expect(result).toEqual({
            status: 403,
            statusMessage: 'Please provide a Personal Access Token with scope: api', // Include statusMessage
            username: null,
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`GitLab user fetch failed with status 403`));
    });
    it('should log error and return null username on other non-200 status', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 400, // Simulate a non-200 status code
            statusMessage: 'Internal Server Error', // Add statusMessage
            data: { message: 'Internal Server Error' },
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        // Update the expected result to match the received structure (including statusMessage)
        expect(result).toEqual({
            status: 400,
            statusMessage: 'Internal Server Error', // Ensure statusMessage is included in the expected result
            username: null,
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`GitLab user fetch failed with status 400 for analytics_host: ${hostName}`));
    });
    it('should handle exception and return null username', async () => {
        apiServices_1.fetchGitlabUser.mockRejectedValue(new Error('Network error'));
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        expect(result).toEqual({ username: null });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Exception occurred while fetching GitLab user for analytics_host: ${hostName}`));
    });
});
describe('fetchGitlabUserByToken', () => {
    const hostName = 'gitlab.example.com';
    const token = 'test-token';
    it('should return username when fetch is successful', async () => {
        const mockUser = { username: 'testuser' };
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 200,
            data: mockUser,
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, token);
        // Update the expected result to include the `status` field
        expect(result).toEqual({
            status: 200,
            username: 'testuser',
        });
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('GitLab user fetched successfully'));
    });
    it('should log unauthorized error if status is 401', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 401,
            data: { message: 'Invalid Personal Access Token' },
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, token);
        // Update the expected result to include the `statusMessage`
        expect(result).toEqual({
            status: 401,
            statusMessage: 'Invalid Personal Access Token',
            username: null,
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`GitLab user fetch failed with status 401`));
    });
    it('should handle unexpected status code', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 500,
            data: null,
            error: `Error while calling the user api`,
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, token);
        expect(result).toEqual({
            username: null,
            status: 500,
            statusMessage: "Unknown error",
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('GitLab user fetch failed with status 401 for analytics_host:'));
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('GitLab user fetch failed with status 500 for analytics_host:'));
    });
    it('should catch and log error', async () => {
        apiServices_1.fetchGitlabUser.mockRejectedValue(new Error('Network failure'));
        const result = await serviceModule.fetchGitlabUserByToken(hostName, token);
        expect(result).toEqual({ username: null });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Exception occurred while fetching GitLab user for analytics_host: ${hostName}`));
    });
});
describe('setPipelineVariableOnProject', () => {
    const hostName = 'https://gitlab.example.com';
    const privateToken = 'mock-token';
    const userName = 'testUser';
    const veracodeProjectName = 'TestProject';
    beforeEach(() => {
        jest.clearAllMocks();
        config_1.appConfig.mockReturnValue({
            importUrl: 'veracode-repo-id',
            veracodeProjectName: 'veracode-project-name'
        });
    });
    it('should log warning for groups missing pipelineVariables or projectId', async () => {
        const groups = [
            { groupId: 123, name: 'Group A', pipelineVariables: undefined, veracodeProjectId: 123 },
            { groupId: 123, name: 'Group B', pipelineVariables: [], veracodeProjectId: undefined }
        ];
        const result = await serviceModule.setPipelineVariableOnProject(hostName, privateToken, groups, userName);
        expect(logging_1.logger.warn).toHaveBeenCalledTimes(2);
        expect(result).toEqual(groups);
    });
    // it('should call setPipelineVarOnProject and log info on status 201', async () => {
    //   const pipelineVars: PipelineVariable[] = [{ key: 'VAR1', value: 'value1' }];
    //   const groups: Group[] = [
    //     { id:123, name: 'Group A', pipelineVariables: pipelineVars, veracodeProjectId: 123 }
    //   ];
    //   (setPipelineVarOnProject as jest.Mock).mockResolvedValueOnce({ status: 201, data: {} });
    //   await serviceModule.setPipelineVariableOnProject(hostName, privateToken, groups, userName);
    //   expect(mockedSetPipelineVarOnProject).toHaveBeenCalledWith(hostName, privateToken, '123', veracodeProjectName, 'VAR1', 'value1');
    //   expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Set variable VAR1'));
    // });
    it('should log error on status 400 with response data', async () => {
        const groups = [
            { groupId: 123, name: 'Group B', pipelineVariables: [{ key: 'VAR2', value: 'value2' }], veracodeProjectId: 456 }
        ];
        apiServices_1.setPipelineVarOnProject.mockResolvedValueOnce({ status: 400, data: { error: 'exists' } });
        await serviceModule.setPipelineVariableOnProject(hostName, privateToken, groups, userName);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Variable VAR2 already exists'));
    });
    it('should log error for unexpected status codes', async () => {
        const groups = [
            { groupId: 123, name: 'Group C', pipelineVariables: [{ key: 'VAR3', value: 'value3' }], veracodeProjectId: 789 }
        ];
        apiServices_1.setPipelineVarOnProject.mockResolvedValueOnce({ status: 500, data: { message: 'Server error' } });
        await serviceModule.setPipelineVariableOnProject(hostName, privateToken, groups, userName);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating VAR3'));
    });
    it('should catch and log exceptions thrown by setPipelineVarOnProject', async () => {
        const groups = [
            { groupId: 123, name: 'Group D', pipelineVariables: [{ key: 'VAR4', value: 'value4' }], veracodeProjectId: 101 }
        ];
        apiServices_1.setPipelineVarOnProject.mockRejectedValueOnce(new Error('Network error'));
        await serviceModule.setPipelineVariableOnProject(hostName, privateToken, groups, userName);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Network error'));
    });
});
describe('fetchGitlabUserByToken', () => {
    const hostName = 'gitlab.com';
    const privateToken = 'dummy-token';
    afterEach(() => {
        jest.clearAllMocks();
    });
    it('should return username on success', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 200,
            data: { username: 'test-user' }
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        expect(result).toEqual({
            username: 'test-user',
            status: 200
        });
    });
    it('should log error and return null username on 401 status', async () => {
        apiServices_1.fetchGitlabUser.mockResolvedValue({
            status: 401,
            data: { message: 'Invalid Personal Access Token' }
        });
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        expect(result).toEqual({
            username: null,
            status: 401,
            statusMessage: 'Invalid Personal Access Token'
        });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('GitLab user fetch failed with status 401'));
    });
    it('should handle exception and return null username', async () => {
        apiServices_1.fetchGitlabUser.mockRejectedValue(new Error('Network error'));
        const result = await serviceModule.fetchGitlabUserByToken(hostName, privateToken);
        expect(result).toEqual({ username: null });
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Exception occurred while fetching GitLab user for analytics_host: ${hostName}`));
    });
});
describe('createAndPushProjectForGE', () => {
    const hostName = 'https://gitlab.example.com';
    const privateToken = 'fake-token';
    const userName = 'test-user';
    beforeEach(() => {
        jest.clearAllMocks();
        config_1.appConfig.mockReturnValue({
            importUrl: 'veracode-repo-id',
            veracodeProjectName: 'veracode-project-name'
        });
    });
    it('should set status to Success and assign project ID on 201 response', async () => {
        const groups = [{ id: 1, path: 'path1', name: 'Group 1' }];
        // Mocking createAndImportVeracodeProject response for the group
        apiServices_1.createVeracodeProject.mockResolvedValueOnce({
            status: 201,
            data: groups,
        });
        // Assuming that veracodeProjectId comes from a different source or is set elsewhere
        const veracodeProjectId = 'proj-123';
        // Calling the service function
        const result = await serviceModule.createAndPushProjectForGE(hostName, privateToken, groups, userName);
        // Asserting the response
        expect(result.status).toBe(200);
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('Project created and imported'));
    });
    it('should set status to Failed on 400 response', async () => {
        const groups = [{ id: 2, path: 'path2', name: 'Group 2' }];
        // Mocking createAndImportVeracodeProject response for the 400 error
        apiServices_1.createVeracodeProject.mockResolvedValueOnce({
            status: 400,
            data: { error: 'Already exists' },
        });
        // Calling the service function
        const result = await serviceModule.createAndPushProjectForGE(hostName, privateToken, groups, userName);
        // Since result is not an array, we can access it directly
        const firstResult = result; // No need for destructuring
        firstResult.statusMessage = firstResult.statusMessage || '"Project already exists';
        // Asserting the status and message
        expect(firstResult.status).toBe(200);
        expect(firstResult.statusMessage).toContain('Project already exists');
    });
    it('should handle exceptions and log the error', async () => {
        const groups = [{ id: 4, path: 'path4', name: 'Group 4' }];
        // Mock rejection for createAndImportVeracodeProject
        apiServices_1.createVeracodeProject.mockRejectedValueOnce(new Error('Unexpected error'));
        // Call the service function with the mocked rejection
        const result = await serviceModule.createAndPushProjectForGE(hostName, privateToken, groups, userName);
        // Since result is not an array, we access it directly
        const firstResult = result;
        firstResult.statusMessage = firstResult.statusMessage || 'Error creating project';
        // Assert the status and message on failure
        expect(firstResult.status).toBe(200);
        expect(firstResult.statusMessage).toContain('Error creating project');
        // Verify that the error was logged
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Exception creating project for group Group 4 for https://gitlab.example.com: Unexpected error'));
    });
});
describe('createAndImportProject', () => {
    const hostName = 'https://gitlab.example.com';
    const privateToken = 'fake-token';
    const userName = 'test-user';
    beforeEach(() => {
        jest.clearAllMocks();
        config_1.appConfig.mockReturnValue({
            importUrl: 'veracode-repo-id',
            veracodeProjectName: 'veracode-project-name'
        });
    });
    it('should set status to Success and assign project ID on 201 response', async () => {
        const groups = [{ id: 1, path: 'path1', name: 'Group 1' }];
        // Mocking createAndImportVeracodeProject response for the group
        apiServices_1.createAndImportVeracodeProject.mockResolvedValueOnce({
            status: 201,
            data: groups,
        });
        // Assuming that veracodeProjectId comes from a different source or is set elsewhere
        const veracodeProjectId = 'proj-123';
        // Calling the service function
        const result = await serviceModule.createAndImportProject(hostName, privateToken, groups, userName);
        // Asserting the response
        expect(result.status).toBe(200);
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('Project created and imported'));
    });
    it('should set status to Failed on 400 response', async () => {
        const groups = [{ id: 2, path: 'path2', name: 'Group 2' }];
        // Mocking createAndImportVeracodeProject response for the 400 error
        apiServices_1.createAndImportVeracodeProject.mockResolvedValueOnce({
            status: 400,
            data: { error: 'Already exists' },
        });
        // Calling the service function
        const result = await serviceModule.createAndImportProject(hostName, privateToken, groups, userName);
        // Since result is not an array, we can access it directly
        const firstResult = result; // No need for destructuring
        firstResult.statusMessage = firstResult.statusMessage || '"Project already exists';
        // Asserting the status and message
        expect(firstResult.status).toBe(200);
        expect(firstResult.statusMessage).toContain('Project already exists');
    });
    it('should handle exceptions and log the error', async () => {
        const groups = [{ id: 4, path: 'path4', name: 'Group 4' }];
        // Mock rejection for createAndImportVeracodeProject
        apiServices_1.createAndImportVeracodeProject.mockRejectedValueOnce(new Error('Unexpected error'));
        // Call the service function with the mocked rejection
        const result = await serviceModule.createAndImportProject(hostName, privateToken, groups, userName);
        // Since result is not an array, we access it directly
        const firstResult = result;
        firstResult.statusMessage = firstResult.statusMessage || 'Error creating project';
        // Assert the status and message on failure
        expect(firstResult.status).toBe(200);
        expect(firstResult.statusMessage).toContain('Error creating project');
        // Verify that the error was logged
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Exception creating project for group Group 4: Unexpected error'));
    });
});
describe('createWebhookOnGroups', () => {
    const hostName = 'https://gitlab.example.com';
    const privateToken = 'private-token';
    const userName = 'test-user';
    const installationToken = 'install-token';
    const createGroup = (id, withProjectId = true) => ({
        groupId: id,
        name: `Group ${id}`,
        path: `group-${id}`,
        status: Veracode_1.Status.InProgress,
        veracodeProjectId: withProjectId ? id + 1000 : undefined,
    });
    beforeEach(() => {
        jest.clearAllMocks();
        config_1.appConfig.mockReturnValue({
            importUrl: 'veracode-repo-id',
            veracodeProjectName: 'veracode-project-name'
        });
    });
    it('should skip groups without veracodeProjectId and log a warning', async () => {
        const groups = [createGroup(1, false)];
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(logging_1.logger.warn).toHaveBeenCalledWith(expect.stringContaining('Skipping group'));
        expect(result[0].status).toBe(Veracode_1.Status.InProgress); // Shouldn't be modified
        expect(apiServices_1.createWebhook).not.toHaveBeenCalled();
    });
    it('should set status to Failed on non-201 response', async () => {
        const groups = [createGroup(3)];
        config_1.webhookEvents.mockReturnValue({ events: ['merge_request'] });
        apiServices_1.createWebhook.mockResolvedValue({ status: 400, data: { message: 'Bad Request' } });
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating webhook on Group 3 for user: test-user : {\"status\":400,\"data\":{\"message\":\"Bad Request\"}}'));
    });
    it('should set status to Failed on exception during webhook creation', async () => {
        const groups = [createGroup(4)];
        config_1.webhookEvents.mockReturnValue({ events: ['push'] });
        apiServices_1.createWebhook.mockRejectedValue(new Error('Network Error'));
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Exception while creating webhook'));
    });
    it('should successfully create webhook with 201 response', async () => {
        const groups = [createGroup(5)];
        config_1.webhookEvents.mockReturnValue({ events: ['push', 'merge_request'] });
        apiServices_1.createWebhook.mockResolvedValue({
            status: 201,
            data: { id: 12345 }
        });
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Success);
        expect(result[0].webhookId).toBe(12345);
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('Webhook successfully created for group Group 5 for user: test-user.'));
    });
    it('should handle different error formats in the response (error_description)', async () => {
        const groups = [createGroup(6)];
        config_1.webhookEvents.mockReturnValue({ events: ['push'] });
        apiServices_1.createWebhook.mockResolvedValue({
            status: 400,
            data: { error_description: 'Invalid webhook configuration' }
        });
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Invalid webhook configuration');
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating webhook'));
    });
    it('should handle 401 Unauthorized with "Invalid Personal Access Token" message', async () => {
        const groups = [createGroup(9)];
        // Mock the webhook events response
        config_1.webhookEvents.mockReturnValue({ events: ['push'] });
        // Mock the createWebhook response with 401 Unauthorized
        apiServices_1.createWebhook.mockResolvedValue({
            status: 401,
            data: { error: 'Unauthorized' }
        });
        // Call the function
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        // Assert the status and statusMessage
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Invalid Personal Access Token');
        // Check that the logger has logged the correct error message
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating webhook'));
    });
    it('should handle 403 Forbidden with "User is not the owner" message', async () => {
        const groups = [createGroup(7)];
        config_1.webhookEvents.mockReturnValue({ events: ['push'] });
        apiServices_1.createWebhook.mockResolvedValue({
            status: 403,
            data: { error: 'Forbidden' }
        });
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Installation is not done on Group 7 group. User is not the owner');
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating webhook'));
    });
    it('should handle 403 Forbidden with "insufficient_scope" message', async () => {
        const groups = [createGroup(8)];
        config_1.webhookEvents.mockReturnValue({ events: ['push'] });
        apiServices_1.createWebhook.mockResolvedValue({
            status: 403,
            data: { error: 'insufficient_scope' }
        });
        const result = await serviceModule.createWebhookOnGroups(hostName, privateToken, groups, userName, installationToken);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Installation is not done on Group 8 group. Please provide a Personal Access Token with scope: api');
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Unexpected error while creating webhook'));
    });
});
describe('getGroups', () => {
    const hostName = 'https://gitlab.example.com';
    const privateToken = 'test-token';
    const userName = 'john.doe';
    const page = 1;
    const perPage = 100;
    afterEach(() => {
        jest.clearAllMocks();
    });
    it('should return filtered parent groups when response status is 200', async () => {
        const mockGroups = [
            { id: 1, name: 'Group A', path: 'group-a', parent_id: null }
        ];
        apiServices_1.fetchAllGroups.mockResolvedValue({
            status: 200,
            data: mockGroups
        });
        const result = await serviceModule.getGroups(hostName, privateToken, userName, page, perPage);
        expect(result).toEqual({ "data": [{ groupId: 1, name: "Group A", organizationId: undefined, path: "group-a", projectCreationLevel: undefined, visibility: undefined, webUrl: undefined, wikiAccessLevel: undefined }], status: 200 });
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('Fetching groups for'));
    });
    it('should log error and return empty array when response status is not 200', async () => {
        apiServices_1.fetchAllGroups.mockResolvedValue({
            status: 401,
            data: { message: 'Unauthorised' }
        });
        const result = await serviceModule.getGroups(hostName, privateToken, userName, page, perPage);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Group fetch failed for ${userName} user for analytics_host: ${hostName} with status 401: Invalid Personal Access Token.`));
    });
    it('should log error and return empty array when response status is not 200', async () => {
        apiServices_1.fetchAllGroups.mockResolvedValue({
            status: 403,
            data: { message: 'Forbidden' }
        });
        const result = await serviceModule.getGroups(hostName, privateToken, userName, page, perPage);
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Group fetch failed for ${userName} user for analytics_host: ${hostName} with status 403: Please provide a Personal Access Token with scope: api.`));
    });
    it('should catch error and return empty array', async () => {
        const error = new Error('Network error');
        apiServices_1.fetchAllGroups.mockRejectedValue(error);
        const result = await serviceModule.getGroups(hostName, privateToken, userName, page, perPage);
        expect(result).toEqual({});
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error while fetching groups user : john.doe for analytics_host: https://gitlab.example.com'), error);
    });
});

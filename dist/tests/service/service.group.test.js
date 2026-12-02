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
const serviceModule = __importStar(require("../../service/service"));
const databaseservice = __importStar(require("../../service/databaseService"));
const ApiService = __importStar(require("../../service/apiServices"));
const service_1 = require("../../service/service");
const databaseService_1 = require("../../service/databaseService");
const Veracode_1 = require("../../model/Veracode");
const logging_1 = require("../../utils/logging");
jest.mock('../../utils/logging', () => ({
    __esModule: true, // This ensures ES module imports are handled correctly
    default: jest.fn(), // Mock the default export
    logger: {
        error: jest.fn(), // Mock the error method of logger
        info: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
    },
}));
jest.mock('../../service/databaseService', () => ({
    fetchGroupsByVeracodeOrganizationId: jest.fn(),
    fetchUserByVeracodeOrgIdAndUserId: jest.fn(),
    upsertGroups: jest.fn(),
    updateWebhookHeader: jest.fn()
}));
jest.mock('../../service/apiServices', () => ({
    fetchAllGroups: jest.fn(), // Mock the fetchAllGroups method 
    updateWebhookHeader: jest.fn(),
    updatePipelineVarOnProject: jest.fn(),
    setPipelineVarOnProject: jest.fn(),
}));
jest.mock('../../service/service', () => {
    const actualModule = jest.requireActual('../../service/service');
    return {
        ...actualModule,
        getGroups: jest.fn(),
        deleteVeracodeProject: jest.fn(),
        deleteWebhookFromGroups: jest.fn(),
        updateVeracodeSetup: jest.fn(),
        updatePipelineVariableOnProject: jest.fn(),
        // Mock any other functions you need here...
    };
});
jest.mock('../../utils/restUtils', () => ({
    ...jest.requireActual('../../utils/restUtils'), // Keep other actual exports
    post: jest.fn(), // Mock the `post` function
    get: jest.fn(), // Mock the `get` function
    del: jest.fn(), // Mock the `del` function
    handleError: jest.fn(),
}));
// Mock the `appConfig` function in the `config/config.js` module
jest.mock('../../config/config', () => ({
    appConfig: jest.fn().mockReturnValue({
        dbConfig: {
            user: 'testuser',
            host: 'localhost',
            database: 'testdb',
            password: 'testpassword',
            port: 5432
        },
        veracodeScanConfig: {
            scaAgentUsUrl: "https://scaAgentEuUrl.us",
            scaAgentEuUrl: "https://scaAgentEuUrl.eu",
            scaAgentCommercialUrl: "https://scaAgentCommercialUrl.com",
        }
    }),
    getProfileName: jest.fn(),
    webhookEvents: jest.fn(),
}));
jest.mock('../../utils/util', () => ({
    ...jest.requireActual('../../utils/util'), // Keep other actual exports
    createInstallationFile: jest.fn(),
    readFile: jest.fn(),
    scansToTrigger: jest.fn(),
    shouldRunForRepository: jest.fn(),
    getBaseUrl: jest.fn(),
    extractBranchNamePrefix: jest.fn(),
    getHostName: jest.fn(),
    onDemandScanTrigger: jest.fn(),
    shouldRunScanTypeForUserCommand: jest.fn()
}));
jest.mock('lodash', () => ({ merge: jest.fn(), every: jest.fn() })); // Mocking merge function
describe('getGroupsByFlag', () => {
    const hostName = 'gitlab.com';
    const privateToken = 'privateToken';
    const userName = 'user';
    const veracodeOrganizationId = 'veracodeOrgId';
    const page = 1;
    const perPage = 100;
    beforeEach(() => {
        // Reset all mocks before each test to ensure no test state carries over
        jest.clearAllMocks();
    });
    it('should return only installed groups when isInstalled is true', async () => {
        // Arrange
        const installedGroups = [
            { groupId: 1, name: 'Group 1', path: '/group1', veracodeProjectId: 1, webhookId: 1 },
            { groupId: 2, name: 'Group 2', path: '/group2', veracodeProjectId: 2, webhookId: 2 },
        ];
        // Mocking the database service to return installed groups
        databaseservice.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        const isInstalled = true;
        ApiService.fetchAllGroups.mockResolvedValue({
            status: 200,
            data: [
                { id: 1, name: 'Group 1', path: '/group1', parent_id: null, web_url: '/group1', visibility: 'public', organization_id: 1, wiki_access_level: 'enabled', project_creation_level: 'developer' },
                { id: 2, name: 'Group 2', path: '/group2', parent_id: null, web_url: '/group2', visibility: 'private', organization_id: 1, wiki_access_level: 'disabled', project_creation_level: 'maintainer' }
            ]
        });
        // Act
        const result = await (0, service_1.getGroupsByFlag)(hostName, privateToken, userName, isInstalled, veracodeOrganizationId, page, perPage);
        // Assert
        expect(result.status).toBe(200);
        expect(result.data).toEqual(installedGroups);
    });
    it('should return non-installed groups when isInstalled is false', async () => {
        const installedGroups = [
            { groupId: 1, name: 'Group 1', path: '/group1' },
            { groupId: 2, name: 'Group 2', path: '/group2' },
        ];
        const allGroupsResponse = {
            status: 200,
            data: [
                { groupId: 1, name: 'Group 1', path: '/group1', webUrl: '/group1', visibility: 'public', organizationId: 1, wikiAccessLevel: 'enabled', projectCreationLevel: 'developer' },
                { groupId: 2, name: 'Group 2', path: '/group2', webUrl: '/group2', visibility: 'private', organizationId: 1, wikiAccessLevel: 'disabled', projectCreationLevel: 'maintainer' },
                { groupId: 3, name: 'Group 3', path: '/group3', webUrl: '/group3', visibility: 'private', organizationId: 1, wikiAccessLevel: 'disabled', projectCreationLevel: 'maintainer' }
            ]
        };
        databaseservice.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        serviceModule.getGroups.mockResolvedValue(allGroupsResponse);
        const result = await (0, service_1.getGroupsByFlag)(hostName, privateToken, userName, false, veracodeOrganizationId, page, perPage);
        expect(result.status).toBe(200);
    });
    it('should return the full set of groups if no installed groups exist', async () => {
        const installedGroups = [];
        const allGroupsResponse = {
            status: 200,
            data: [
                {
                    groupId: 1, name: 'Group 1', path: '/group1',
                    webUrl: '/group1', visibility: 'public',
                    organizationId: 1, wikiAccessLevel: 'enabled',
                    projectCreationLevel: 'developer',
                },
                {
                    groupId: 2, name: 'Group 2', path: '/group2',
                    webUrl: '/group2', visibility: 'private',
                    organizationId: 1, wikiAccessLevel: 'disabled',
                    projectCreationLevel: 'maintainer',
                },
            ],
        };
        databaseservice.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        serviceModule.getGroups.mockResolvedValue(allGroupsResponse);
        const result = await (0, service_1.getGroupsByFlag)(hostName, privateToken, userName, false, veracodeOrganizationId, page, perPage);
        expect(result.status).toBe(200);
    });
    it('should return the response from getGroups if no groups are found', async () => {
        // Arrange
        const installedGroups = [
            { groupId: 1, name: 'Group 1', path: '/group1' },
        ];
        const allGroupsResponse = { data: [] }; // Empty data from getGroups
        databaseservice.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        serviceModule.getGroups.mockResolvedValue(allGroupsResponse);
        const isInstalled = false;
        // Act
        const result = await (0, service_1.getGroupsByFlag)(hostName, privateToken, userName, isInstalled, veracodeOrganizationId, page, perPage);
        // Assert
        expect(result.status).toBe(200);
    });
});
describe('executeUninstallation', () => {
    const deleteRequest = {
        region: Veracode_1.Region.US,
        privateToken: 'fake-token',
        hostName: 'gitlab.com',
        groups: [
            { groupId: 1, name: 'Group 1', path: '/group1' }
        ]
    };
    // 1. Test: Return 400 if userDataResponse is a string
    it('should return 400 if userDataResponse is a string', async () => {
        databaseService_1.fetchUserByVeracodeOrgIdAndUserId.mockResolvedValue('User not found');
        const result = await (0, service_1.executeUninstallation)('gitlab.com', deleteRequest, 'testUser', 'org-123', 'user-456');
        expect(result.status).toBe(400);
        expect(result.statusMessage).toBe('User not found');
    });
    // 2. Test: Return 400 if no installed groups exist
    it('should return 400 if no installed groups exist', async () => {
        databaseService_1.fetchUserByVeracodeOrgIdAndUserId.mockResolvedValue({ installationId: 'inst-123' });
        databaseService_1.fetchGroupsByVeracodeOrganizationId.mockResolvedValue([]);
        const result = await (0, service_1.executeUninstallation)('gitlab.com', deleteRequest, 'testUser', 'org-123', 'user-456');
        expect(result.status).toBe(400);
        expect(result.statusMessage).toBe('No installed groups found');
    });
    // 3. Test: Successfully uninstall Veracode setup
    it('should uninstall Veracode integration and return updated group data', async () => {
        const userData = { installationId: 'inst-123' };
        const installedGroups = [
            {
                groupId: 1,
                webhookId: 111,
                veracodeProjectId: 222,
                name: 'Group 1',
                path: '/group1'
            }
        ];
        const updatedGroup = {
            groupId: 1,
            name: 'Group 1',
            path: '/group1',
            webhookId: 111,
            veracodeProjectId: 222
        };
        databaseService_1.fetchUserByVeracodeOrgIdAndUserId.mockResolvedValue(userData);
        databaseService_1.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        service_1.deleteVeracodeProject.mockResolvedValue([updatedGroup]);
        service_1.deleteWebhookFromGroups.mockResolvedValue([updatedGroup]);
        const result = await (0, service_1.executeUninstallation)('gitlab.com', deleteRequest, 'testUser', 'org-123', 'user-456');
        expect(result.status).toBe(200);
    });
    // 4. Test: Error thrown during processing
    it('should log and rethrow error if unexpected failure happens', async () => {
        databaseService_1.fetchUserByVeracodeOrgIdAndUserId.mockRejectedValue(new Error('Something broke'));
        await expect((0, service_1.executeUninstallation)('gitlab.com', deleteRequest, 'testUser', 'org-123', 'user-456')).rejects.toThrow('Something broke');
    });
});
describe('executeUpdateCredentials', () => {
    it('should return empty data if no installed groups exist', async () => {
        // Arrange
        const updateRequest = {
            region: Veracode_1.Region.US,
            privateToken: 'fake-token',
            hostName: 'gitlab.com',
            veracodeSecrets: {
                VERACODE_API_ID: 'fake-api-id',
                VERACODE_API_KEY: 'fake-api-key',
                VERACODE_AGENT_TOKEN: 'fake-agent-token'
            }
        };
        const installedGroups = []; // No groups installed
        const groupResponse = { data: [], status: 200 };
        // Mock fetchGroupsByVeracodeOrganizationId to return no groups
        databaseService_1.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        // Act
        const result = await serviceModule.executeUpdateCredentials('gitlab.com', updateRequest, 'testUser', 'veracodeOrgId', 'veracodeUserId');
        // Assert
        expect(result.status).toBe(200);
        expect(result.data).toEqual([]);
    });
    it('should return updated group data if groups are found and update succeeds', async () => {
        // Arrange
        const updateRequest = {
            region: Veracode_1.Region.US,
            privateToken: 'fake-token',
            hostName: 'gitlab.com',
            veracodeSecrets: {
                VERACODE_API_ID: 'fake-api-id',
                VERACODE_API_KEY: 'fake-api-key',
                VERACODE_AGENT_TOKEN: 'fake-agent-token'
            }
        };
        const installedGroups = [
            { groupId: 1, name: 'Group 1', veracodeProjectId: 'project-1', webhookId: 'webhook-1' }
        ];
        const updatedGroup = [
            { groupId: 1, name: 'Group 1', path: '/group1', status: 'updated', statusMessage: 'Success' }
        ];
        // Mock fetchGroupsByVeracodeOrganizationId to return installed groups
        databaseService_1.fetchGroupsByVeracodeOrganizationId.mockResolvedValue(installedGroups);
        // Mock updateVeracodeSetup to simulate successful update
        serviceModule.updateVeracodeSetup.mockResolvedValue(updatedGroup);
        // Act
        const result = await serviceModule.executeUpdateCredentials('gitlab.com', updateRequest, 'testUser', 'veracodeOrgId', 'veracodeUserId');
        // Assert
        expect(result.status).toBe(200);
    });
});
describe('updateWebhookHeaderOnGroups', () => {
    const hostName = 'gitlab.com';
    const privateToken = 'fake-token';
    const userName = 'test-user';
    const mockGroups = [
        {
            groupId: 1,
            name: 'Group 1',
            path: 'group-1',
            webhookId: 123,
            status: Veracode_1.Status.Success,
            veracodeProjectId: 456,
            pipelineVariables: [{ key: 'VERACODE_API_KEY', value: 'fake-api-key' }]
        },
        {
            groupId: 2,
            name: 'Group 2',
            path: 'group-2',
            webhookId: 789,
            status: Veracode_1.Status.Success,
            veracodeProjectId: 987,
            pipelineVariables: [{ key: 'VERACODE_API_KEY', value: 'another-fake-api-key' }]
        }
    ];
    beforeEach(() => {
        jest.clearAllMocks(); // Reset mocks before each test
    });
    it('should successfully update the webhook header for each group', async () => {
        const mockResponse = { data: { id: 'new-webhook-id' }, status: 200 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Success);
        expect(result[1].status).toBe(Veracode_1.Status.Success);
        expect(result[0].webhookId).toBe('new-webhook-id');
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining(`Starting webhook updation for 2 group(s) for analytics_host: ${hostName}`));
        expect(logging_1.logger.info).toHaveBeenCalledWith('Webhook header successfully updated for group group-1 of webhookId new-webhook-id for analytics_host: gitlab.com and user: test-user.');
        expect(logging_1.logger.info).toHaveBeenCalledWith('Webhook header successfully updated for group group-2 of webhookId new-webhook-id for analytics_host: gitlab.com and user: test-user.');
    });
    it('should handle 404 error and mark group status as failed', async () => {
        const mockResponse = { data: { message: 'Group not found' }, status: 404 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toContain('Group 1 not found for group group-1');
        expect(logging_1.logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-1 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Group not found\"},\"status\":404}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-2 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Group not found\"},\"status\":404}');
    });
    it('should handle 404 error and mark webhook status as failed', async () => {
        const mockResponse = { data: { message: 'Webhook not found' }, status: 404 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toContain('WebhookId new-webhook-id not found for group group-1');
        expect(logging_1.logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-1 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Webhook not found\"},\"status\":404}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-2 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Webhook not found\"},\"status\":404}');
    });
    it('should handle 401 errors and log appropriate messages', async () => {
        const mockResponse = { data: { message: 'Invalid Personal Access Token' }, status: 401 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Invalid Personal Access Token');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Invalid Personal Access Token\"},\"status\":401}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Invalid Personal Access Token\"},\"status\":401}');
    });
    it('should handle 403 errors for "insufficient_scope" and log appropriate messages', async () => {
        const mockResponse = { data: { error_description: 'insufficient_scope' }, status: 403 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group. Please provide a Personal Access Token with scope: api');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"insufficient_scope\"},\"status\":403}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"insufficient_scope\"},\"status\":403}');
    });
    it('should handle 403 errors for "Forbidden" and log appropriate messages', async () => {
        const mockResponse = { data: { error_description: 'Forbidden' }, status: 403 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group. User is not the owner.');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Forbidden\"},\"status\":403}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Forbidden\"},\"status\":403}');
    });
    it('should handle other errors and log an error message', async () => {
        const mockResponse = { data: { error_description: 'Some other error' }, status: 500 };
        ApiService.updateWebhookHeader.mockResolvedValue(mockResponse);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Some other error');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Some other error\"},\"status\":500}');
        expect(logging_1.logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Some other error\"},\"status\":500}');
    });
    it('should handle exceptions and log an error message', async () => {
        const error = new Error('Network Error');
        ApiService.updateWebhookHeader.mockRejectedValue(error);
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);
        expect(result[0].status).toBe(Veracode_1.Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group.');
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Exception while updating webhook header for group group-1 for analytics_host: ${hostName}`));
    });
    it('should return an empty array when no groups are provided', async () => {
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, [], userName);
        expect(result).toEqual([]);
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining(`Starting webhook updation for 0 group(s) for analytics_host: ${hostName} and user test-user.`));
    });
});

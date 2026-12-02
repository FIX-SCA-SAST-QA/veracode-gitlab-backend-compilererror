import * as serviceModule from '../../service/service';
import * as databaseservice from '../../service/databaseService';
import * as ApiService from '../../service/apiServices';
import { deleteVeracodeProject, deleteWebhookFromGroups, executeUninstallation, getGroupsByFlag } from '../../service/service';
import { fetchGroupsByVeracodeOrganizationId, fetchUserByVeracodeOrgIdAndUserId, upsertGroups } from '../../service/databaseService';
import { DeleteRequest, Group, Region, Status, UpdateRequest } from '../../model/Veracode';
import { logger } from '../../utils/logging';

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
    fetchAllGroups: jest.fn(),  // Mock the fetchAllGroups method 
    updateWebhookHeader: jest.fn(),
    updatePipelineVarOnProject: jest.fn() as jest.Mock<Promise<any>, any[]>,
    setPipelineVarOnProject: jest.fn() as jest.Mock<Promise<any>, any[]>,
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
    const page =1 ;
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
        (databaseservice.fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);

        const isInstalled = true;
        (ApiService.fetchAllGroups as jest.Mock).mockResolvedValue({
            status: 200,
            data: [
                { id: 1, name: 'Group 1', path: '/group1', parent_id: null, web_url: '/group1', visibility: 'public', organization_id: 1, wiki_access_level: 'enabled', project_creation_level: 'developer' },
                { id: 2, name: 'Group 2', path: '/group2', parent_id: null, web_url: '/group2', visibility: 'private', organization_id: 1, wiki_access_level: 'disabled', project_creation_level: 'maintainer' }
            ]
        });

        // Act
        const result = await getGroupsByFlag(hostName, privateToken, userName, isInstalled, veracodeOrganizationId, page, perPage);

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

        (databaseservice.fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);
        (serviceModule.getGroups as jest.Mock).mockResolvedValue(allGroupsResponse);

        const result = await getGroupsByFlag(hostName, privateToken, userName, false, veracodeOrganizationId, page, perPage);

        expect(result.status).toBe(200);

    });

    it('should return the full set of groups if no installed groups exist', async () => {
        const installedGroups: any[] = [];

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

        (databaseservice.fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);
        (serviceModule.getGroups as jest.Mock).mockResolvedValue(allGroupsResponse);

        const result = await getGroupsByFlag(hostName, privateToken, userName, false, veracodeOrganizationId, page, perPage);

        expect(result.status).toBe(200);
    });

    it('should return the response from getGroups if no groups are found', async () => {
        // Arrange
        const installedGroups = [
            { groupId: 1, name: 'Group 1', path: '/group1' },
        ];
        const allGroupsResponse: any = { data: [] }; // Empty data from getGroups
        (databaseservice.fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);
        (serviceModule.getGroups as jest.Mock).mockResolvedValue(allGroupsResponse);

        const isInstalled = false;

        // Act
        const result = await getGroupsByFlag(hostName, privateToken, userName, isInstalled, veracodeOrganizationId, page, perPage);

        // Assert
        expect(result.status).toBe(200);
    });
});


describe('executeUninstallation', () => {
    const deleteRequest: DeleteRequest = {
        region: Region.US,
        privateToken: 'fake-token',
        hostName: 'gitlab.com',
        groups: [
            { groupId: 1, name: 'Group 1', path: '/group1' }
        ]
    };

    // 1. Test: Return 400 if userDataResponse is a string
    it('should return 400 if userDataResponse is a string', async () => {
        (fetchUserByVeracodeOrgIdAndUserId as jest.Mock).mockResolvedValue('User not found');

        const result = await executeUninstallation(
            'gitlab.com',
            deleteRequest,
            'testUser',
            'org-123',
            'user-456'
        );

        expect(result.status).toBe(400);
        expect(result.statusMessage).toBe('User not found');
    });

    // 2. Test: Return 400 if no installed groups exist
    it('should return 400 if no installed groups exist', async () => {
        (fetchUserByVeracodeOrgIdAndUserId as jest.Mock).mockResolvedValue({ installationId: 'inst-123' });
        (fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue([]);

        const result = await executeUninstallation(
            'gitlab.com',
            deleteRequest,
            'testUser',
            'org-123',
            'user-456'
        );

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

        (fetchUserByVeracodeOrgIdAndUserId as jest.Mock).mockResolvedValue(userData);
        (fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);
        (deleteVeracodeProject as jest.Mock).mockResolvedValue([updatedGroup]);
        (deleteWebhookFromGroups as jest.Mock).mockResolvedValue([updatedGroup]);

        const result = await executeUninstallation(
            'gitlab.com',
            deleteRequest,
            'testUser',
            'org-123',
            'user-456'
        );

        expect(result.status).toBe(200);
    });

    // 4. Test: Error thrown during processing
    it('should log and rethrow error if unexpected failure happens', async () => {
        (fetchUserByVeracodeOrgIdAndUserId as jest.Mock).mockRejectedValue(new Error('Something broke'));

        await expect(
            executeUninstallation('gitlab.com', deleteRequest, 'testUser', 'org-123', 'user-456')
        ).rejects.toThrow('Something broke');
    });

});


describe('executeUpdateCredentials', () => {

    it('should return empty data if no installed groups exist', async () => {
        // Arrange
        const updateRequest: UpdateRequest = {
            region: Region.US,
            privateToken: 'fake-token',
            hostName: 'gitlab.com',
            veracodeSecrets: {
                VERACODE_API_ID: 'fake-api-id',
                VERACODE_API_KEY: 'fake-api-key',
                VERACODE_AGENT_TOKEN: 'fake-agent-token'
            }
        };
        const installedGroups: any = []; // No groups installed
        const groupResponse = { data: [], status: 200 };

        // Mock fetchGroupsByVeracodeOrganizationId to return no groups
        (fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);

        // Act
        const result = await serviceModule.executeUpdateCredentials(
            'gitlab.com',
            updateRequest,
            'testUser',
            'veracodeOrgId',
            'veracodeUserId'
        );

        // Assert
        expect(result.status).toBe(200);
        expect(result.data).toEqual([]);
    });

    it('should return updated group data if groups are found and update succeeds', async () => {
        // Arrange
        const updateRequest: UpdateRequest = {
            region: Region.US,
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
        (fetchGroupsByVeracodeOrganizationId as jest.Mock).mockResolvedValue(installedGroups);

        // Mock updateVeracodeSetup to simulate successful update
        (serviceModule.updateVeracodeSetup as jest.Mock).mockResolvedValue(updatedGroup);

        // Act
        const result = await serviceModule.executeUpdateCredentials(
            'gitlab.com',
            updateRequest,
            'testUser',
            'veracodeOrgId',
            'veracodeUserId'
        );

        // Assert
        expect(result.status).toBe(200);
    });
});


describe('updateWebhookHeaderOnGroups', () => {
    const hostName = 'gitlab.com';
    const privateToken = 'fake-token';
    const userName = 'test-user';

    const mockGroups: Group[] = [
        {
            groupId: 1,
            name: 'Group 1',
            path: 'group-1',
            webhookId: 123,
            status: Status.Success,
            veracodeProjectId: 456,
            pipelineVariables: [{ key: 'VERACODE_API_KEY', value: 'fake-api-key' }]
        },
        {
            groupId: 2,
            name: 'Group 2',
            path: 'group-2',
            webhookId: 789,
            status: Status.Success,
            veracodeProjectId: 987,
            pipelineVariables: [{ key: 'VERACODE_API_KEY', value: 'another-fake-api-key' }]
        }
    ];

    beforeEach(() => {
        jest.clearAllMocks();  // Reset mocks before each test
    });

    it('should successfully update the webhook header for each group', async () => {
        const mockResponse = { data: { id: 'new-webhook-id' }, status: 200 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Success);
        expect(result[1].status).toBe(Status.Success);
        expect(result[0].webhookId).toBe('new-webhook-id');
        expect(logger.info).toHaveBeenCalledWith(
            expect.stringContaining(`Starting webhook updation for 2 group(s) for analytics_host: ${hostName}`)
        );
          
        expect(logger.info).toHaveBeenCalledWith('Webhook header successfully updated for group group-1 of webhookId new-webhook-id for analytics_host: gitlab.com and user: test-user.');
        expect(logger.info).toHaveBeenCalledWith('Webhook header successfully updated for group group-2 of webhookId new-webhook-id for analytics_host: gitlab.com and user: test-user.');
    });

    it('should handle 404 error and mark group status as failed', async () => {
        const mockResponse = { data: { message: 'Group not found' }, status: 404 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toContain('Group 1 not found for group group-1');
        expect(logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-1 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Group not found\"},\"status\":404}');
        expect(logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-2 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Group not found\"},\"status\":404}');
    });

    it('should handle 404 error and mark webhook status as failed', async () => {
        const mockResponse = { data: { message: 'Webhook not found' }, status: 404 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toContain('WebhookId new-webhook-id not found for group group-1');
        expect(logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-1 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Webhook not found\"},\"status\":404}');
        expect(logger.error).toHaveBeenCalledWith('WebhookId new-webhook-id not found for group group-2 for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Webhook not found\"},\"status\":404}');
    });

    it('should handle 401 errors and log appropriate messages', async () => {
        const mockResponse = { data: { message: 'Invalid Personal Access Token' }, status: 401 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toBe('Invalid Personal Access Token');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Invalid Personal Access Token\"},\"status\":401}');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"message\":\"Invalid Personal Access Token\"},\"status\":401}');
    });

    it('should handle 403 errors for "insufficient_scope" and log appropriate messages', async () => {
        const mockResponse = { data: { error_description: 'insufficient_scope' }, status: 403 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group. Please provide a Personal Access Token with scope: api');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"insufficient_scope\"},\"status\":403}');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"insufficient_scope\"},\"status\":403}');
    });

    it('should handle 403 errors for "Forbidden" and log appropriate messages', async () => {
        const mockResponse = { data: { error_description: 'Forbidden' }, status: 403 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group. User is not the owner.');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Forbidden\"},\"status\":403}');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Forbidden\"},\"status\":403}');
    });

    it('should handle other errors and log an error message', async () => {
        const mockResponse = { data: { error_description: 'Some other error' }, status: 500 };
        (ApiService.updateWebhookHeader as jest.Mock).mockResolvedValue(mockResponse);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toBe('Some other error');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-1 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Some other error\"},\"status\":500}');
        expect(logger.error).toHaveBeenCalledWith('Unexpected error while updating webhook header on group-2 group for analytics_host: gitlab.com and user: test-user : {\"data\":{\"error_description\":\"Some other error\"},\"status\":500}');
    });

    it('should handle exceptions and log an error message', async () => {
        const error = new Error('Network Error');
        (ApiService.updateWebhookHeader as jest.Mock).mockRejectedValue(error);

        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, mockGroups, userName);

        expect(result[0].status).toBe(Status.Failed);
        expect(result[0].statusMessage).toBe('Update webhook is not done on Group 1 group.');
        expect(logger.error).toHaveBeenCalledWith(
            expect.stringContaining(`Exception while updating webhook header for group group-1 for analytics_host: ${hostName}`)
        );          
    });

    it('should return an empty array when no groups are provided', async () => {
        const result = await serviceModule.updateWebhookHeaderOnGroups(hostName, privateToken, [], userName);

        expect(result).toEqual([]);
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining(`Starting webhook updation for 0 group(s) for analytics_host: ${hostName} and user test-user.`));
    });
});


 
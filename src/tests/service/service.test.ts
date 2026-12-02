import { every, merge } from 'lodash';
import { appConfig, getProfileName } from '../../config/config';
import * as serviceModule from '../../service/service';
import { deleteVeracodeProject, deleteWebhookFromGroups, getGroups, getGroupsByFlag, getShaByBranch, getShaFromCacheOrApi, getValidVeracodeScanComand, onDemandveracodeScan, triggerPipeline, validateVeracodeCredential, veracodeScan, verifyConfig, getHostByVeracodeOrgId, checkHostExists } from '../../service/service';
import logMessage, { logger } from '../../utils/logging';
import { get, post } from '../../utils/restUtils';
import { extractBranchNamePrefix, getBaseUrl, getHostName, isValidValue, mergeGroups, onDemandScanTrigger, readFile, scansToTrigger, shouldRunForRepository, shouldRunScanTypeForUserCommand, isHostExists, isHostReachable } from '../../utils/util';
import { fetchGroupsByVeracodeOrganizationId, fetchHostByVeracodeOrgId } from '../../service/databaseService';
import { HttpStatusCode } from 'axios';
import { Group, Region, Status } from '../../model/Veracode';
import { validateVeracodeCreds } from '../../service/veracodeService';
import { deleteProject, deleteWebhook } from '../../service/apiServices';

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

jest.mock('../../service/apiServices', () => ({
  deleteWebhook: jest.fn(),
  deleteProject: jest.fn(),
})); 

jest.mock('../../service/databaseService', () => ({
  fetchGroupsByVeracodeOrganizationId: jest.fn(),
    fetchHostByVeracodeOrgId: jest.fn(),
})); 

jest.mock('../../service/veracodeService', () => ({
  validateVeracodeCreds: jest.fn(),
})); 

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
  shouldRunScanTypeForUserCommand: jest.fn(),
  isHostExists: jest.fn(),
  isHostReachable: jest.fn(),
}));

jest.mock('lodash', () => ({ merge: jest.fn(), every: jest.fn() })); // Mocking merge function


describe('getShaByBranch', () => {
  const mockHostName = 'https://example.com';
  const mockPrivateToken = 'fake-token';
  const mockBranch = 'main';
  const mockProjectId = 123;

  beforeEach(() => {
    jest.clearAllMocks(); // Reset mocks before each test
  });

  it('should return commit id when the API call is successful', async () => {
    const mockResponse = { commit: { id: 'abcdef123456' } };

    // Mocking the successful API response
    (get as jest.Mock).mockResolvedValue(mockResponse);

    const result = await getShaByBranch(mockHostName, mockPrivateToken, mockBranch, mockProjectId);

    expect(result).toBe('abcdef123456');  // Check if commit ID is returned
    expect(get).toHaveBeenCalledWith(`${mockHostName}/api/v4/projects/${mockProjectId}/repository/branches/${mockBranch}`, {
      Authorization: `Bearer ${mockPrivateToken}`
    });
    expect(logMessage).not.toHaveBeenCalled(); // Ensure no log message is created
  });

  it('should return false and log a warning when the API call fails', async () => {
    // Mocking the failed API request
    const mockError = new Error('API request failed');
    (get as jest.Mock).mockRejectedValue(mockError);

    const result = await getShaByBranch(mockHostName, mockPrivateToken, mockBranch, mockProjectId);

    expect(result).toBe(false);  // Check if false is returned on failure
    expect(logMessage).toHaveBeenCalledWith(
      'warn',
      `Error in getting the branch commit id: ${mockBranch}`
    );  // Check if logMessage is called with the correct warning message
  });
});

describe('getShaFromCacheOrApi', () => {
  const mockHostName = 'https://example.com';
  const mockAccessToken = 'fake-token';
  const mockProjectId = 123;
  let mockBranchShaCache: Record<string, string> = {};
  beforeEach(() => {
    jest.clearAllMocks(); // Clear any previous mock calls before each test
  });
  afterEach(() => {
    jest.resetAllMocks();
  })
  it('should return cached SHA if exists', async () => {
    const mockBranch = 'feature-branch';
    mockBranchShaCache['123-feature-branch'] = 'cached-sha';

    const sha = await getShaFromCacheOrApi(mockHostName, mockAccessToken, mockBranch, mockProjectId, mockBranchShaCache);
    expect(sha).toBe('cached-sha');
    expect(get).not.toHaveBeenCalled(); // Should not call the API
  });

  it('should fetch from API and cache the SHA if not in cache', async () => {
    const mockResponse = 'sha456';
    const mockBranch = 'test-branch';
    // Mocking the successful API response
    jest.spyOn(serviceModule, 'getShaByBranch').mockResolvedValue(mockResponse);

    const sha = await getShaFromCacheOrApi(mockHostName, mockAccessToken, mockBranch, mockProjectId, mockBranchShaCache);
    expect(getShaByBranch).toHaveBeenCalledWith(mockHostName, mockAccessToken, mockBranch, mockProjectId);
    expect(sha).toBe('sha456');
    expect(mockBranchShaCache['123-feature-branch']).toBe('cached-sha'); // SHA should be cached
  });

  it('should return false if SHA is not found in cache or API', async () => {
    mockBranchShaCache = {}
    const mockBranch = 'error-branch';
    const mockResponse = null;
    // Mocking the successful API response
    jest.spyOn(serviceModule, 'getShaByBranch').mockResolvedValue(mockResponse);

    const sha = await getShaFromCacheOrApi(mockHostName, mockAccessToken, mockBranch, mockProjectId, mockBranchShaCache);
    expect(getShaByBranch).toHaveBeenCalled();
    expect(sha).toBe(false);
  });
});


describe('getValidVeracodeScanComand', () => {
  const mockHostName = 'https://example.com';
  const mockAccessToken = 'fake-token';
  const mockProjectId = 123;
  const mockDefaultBranch = 'main';
  const mockBranchShaCache: Record<string, string> = {};
  const mockScanType = 'veracode_static_scan';

  beforeEach(() => {
    jest.clearAllMocks();
  });
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('should handle default branch and get the SHA from cache or API', async () => {
    const mockVeracodeScans = [{ scanType: "veracode_static_scan", branch: "default_branch", sha: "sha123" }];
    (shouldRunScanTypeForUserCommand as jest.Mock).mockReturnValue(mockVeracodeScans);
    jest.spyOn(serviceModule, 'getShaFromCacheOrApi').mockResolvedValue('sha123');
    const result = await getValidVeracodeScanComand({
      veracodeScans: mockVeracodeScans,
      scanType: mockScanType,
      hostName: mockHostName,
      accessToken: mockAccessToken,
      projectId: mockProjectId,
      defaultBranch: mockDefaultBranch,
      branchShaCache: mockBranchShaCache
    });
    expect(getShaFromCacheOrApi).toHaveBeenCalled();

    expect(result).toEqual([
      {
        branch: 'main', // Default branch set
        sha: 'sha123',
        scanType: mockScanType,
      },
    ]);
  });

  it('should handle non-default branch and get the SHA from cache or API', async () => {
    const mockVeracodeScans = [{ scanType: "veracode_static_scan", branch: "feature-branch", sha: "sha123" }];
    (shouldRunScanTypeForUserCommand as jest.Mock).mockReturnValue(mockVeracodeScans);
    jest.spyOn(serviceModule, 'getShaFromCacheOrApi').mockResolvedValue('sha456');

    const result = await getValidVeracodeScanComand({
      veracodeScans: mockVeracodeScans,
      scanType: mockScanType,
      hostName: mockHostName,
      accessToken: mockAccessToken,
      projectId: mockProjectId,
      defaultBranch: mockDefaultBranch,
      branchShaCache: mockBranchShaCache
    });
    expect(getShaFromCacheOrApi).toHaveBeenCalled();
    expect(result).toEqual([
      {
        branch: 'feature-branch',
        sha: 'sha456',
        scanType: mockScanType,
      },
    ]);
  });

  it('should fall back to default branch if SHA for a branch is not found', async () => {
    const mockVeracodeScans = [{ scanType: "veracode_static_scan", branch: "feature-new-branch", sha: "sha758" }];
    (shouldRunScanTypeForUserCommand as jest.Mock).mockReturnValue(mockVeracodeScans);
    jest.spyOn(serviceModule, 'getShaFromCacheOrApi')
      .mockResolvedValueOnce(false)  // First call for featureBranch1 returns false
      .mockResolvedValueOnce('sha123');  // Second call for default_branch returns a valid sha
    const result = await getValidVeracodeScanComand({
      veracodeScans: mockVeracodeScans,
      scanType: mockScanType,
      hostName: mockHostName,
      accessToken: mockAccessToken,
      projectId: mockProjectId,
      defaultBranch: mockDefaultBranch,
      branchShaCache: mockBranchShaCache,
    });

    // Verify the getShaFromCacheOrApi calls
    expect(serviceModule.getShaFromCacheOrApi).toHaveBeenCalledTimes(2);
    expect(serviceModule.getShaFromCacheOrApi).toHaveBeenCalledWith(mockHostName, mockAccessToken, 'feature-new-branch', mockProjectId, mockBranchShaCache);
    expect(serviceModule.getShaFromCacheOrApi).toHaveBeenCalledWith(mockHostName, mockAccessToken, mockDefaultBranch, mockProjectId, mockBranchShaCache);

    // Ensure that the sha for the default branch was used for fallback
    expect(result).toEqual([
      {
        branch: 'main',
        sha: 'sha123',
        scanType: mockScanType,
      },
    ]);

  });
});

describe('triggerPipeline', () => {
  const mockAccessToken = 'mockAccessToken';
  const mockVeracodeProjectId = 12345;
  const mockHostName = 'https://gitlab.com';
  const mockSha = 'mockSha';
  const mockRepoName = 'test-repo';
  const mockSourceBranch = 'main';
  const mockTargetBranch = 'dev';
  const mockProfileName = 'testProfile';
  const mockMergeRequestId = 'mockMergeRequestId';
  const mockInstallationToken = 'mockInstallationToken';
  const mockCloneUrl = 'mockCloneUrl';
  const mockRepoUrl = 'mockRepoUrl';
  const mockEventName = 'pullRequestEventName';
  const mockRepoPath = 'mockRepoPath';
  const data = {
    eventName: mockEventName,
    sourceBranch: mockSourceBranch,
    default_branch: 'main',
    accessToken: mockAccessToken,
    veracodeProjectId: mockVeracodeProjectId,
    hostName: mockHostName,
    repoName: mockRepoName,
    sha: mockSha,
    projectId: 'mockProjectId',
    cloneUrl: mockCloneUrl,
    profileName: mockProfileName,
    targetBranch: mockTargetBranch,
    mergeRequestId: mockMergeRequestId,
    installationToken: mockInstallationToken,
    repoUrl: mockRepoUrl,
    repoPath: mockRepoPath
  }

  const pipelineVeracodeScans = [
    {
      executePipelineScan: true,
      breakBuildOnError: true,
      breakBuildOnPolicyFinding: true,
      breakBuildOnInvalidPolicy: true,
      createIssue: true,
      profileName: 'profile1',
      errorMessage: 'error',
      policy: 'policy1',
      filterMitigatedFlaws: true,
    }
  ];

  const pipelineVariable = [{ key: 'pipelineScanVar', value: true },
  { key: 'policyName', value: 'policy1' },
  { key: undefined, value: true },
  { key: 'BREAK_BUILD_ON_FINDING', value: true },
  { key: 'BREAK_BUILD_ON_ERR', value: true },
  { key: 'ERROR_MESSAGE', value: 'error' },
  { key: 'BREAK_BUILD_ON_INVALID_POLICY', value: true },
  { key: 'CREATE_ISSUE', value: true }];

  let variables: any[] = [];

  beforeEach(() => {
    jest.clearAllMocks();

    // Mocking appConfig to return appropriate values
    (appConfig as jest.Mock).mockReturnValue({
      webhookURL: 'https://mockwebhook.com/event',
      defaultBranch: 'main',
      breakBuildOnErr: 'BREAK_BUILD_ON_ERR',
      userErrMessage: 'ERROR_MESSAGE',
      breakBuildOnFinding: 'BREAK_BUILD_ON_FINDING',
      breakBuildOnInvalidPolicy: 'BREAK_BUILD_ON_INVALID_POLICY',
      createIssue: 'CREATE_ISSUE',
      repoName: 'repoName',
      commitSha: 'commitSha',
      userProjectId: 'userProjectId',
      sourceBranch: 'sourceBranch',
      cloneUrl: 'cloneUrl',
      profileName: 'profileName',
      privateToken: 'privateToken',
      baseUrl: 'baseUrl',
      eventName: 'eventName',
      mergeRequestId: 'mergeRequestId',
      userInstallationToken: 'userInstallationToken',
      repoUrl: 'repoUrl',
      pipelineScanVar: 'pipelineScanVar',
      policyName: 'policyName',
      pullRequestEventName: 'pullRequestEventName',
      sandboxScanVar: 'sandboxScanVar',
      removeSandboxScanVar: 'removeSandboxScanVar',
      scaScanVar: 'scaScanVar',
      iacScanVar: 'iacScanVar',
      policyScanVar: 'policyScanVar',
      repoPath: 'repoPath',
    });

    variables = [
      { key: 'repoName', value: mockRepoName },
      { key: 'commitSha', value: mockSha },
      { key: 'userProjectId', value: 'mockProjectId' },
      { key: 'sourceBranch', value: mockSourceBranch },
      { key: 'cloneUrl', value: mockCloneUrl },
      { key: 'profileName', value: 'profile1' },
      { key: 'privateToken', value: mockAccessToken },
      { key: 'baseUrl', value: 'https://mockwebhook.com' },
      { key: 'eventName', value: mockEventName },
      { key: 'mergeRequestId', value: mockMergeRequestId },
      { key: 'userInstallationToken', value: mockInstallationToken },
      { key: 'repoUrl', value: mockRepoUrl },
      { key: 'repoPath', value: mockRepoPath }
    ]


  });

  it('should trigger the pipeline scan successfully (201)', async () => {

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(pipelineVeracodeScans, data);
    // // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [
    //         { key: 'repoName', value: mockRepoName }
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Pipeline scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Pipeline triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should handle failed scenario for the pipeline scan(409)', async () => {

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 409 });

    const result = await triggerPipeline(pipelineVeracodeScans, data);

    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...variables,
    //     ...pipelineVariable
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Pipeline scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": false, "statusMessage": "Pipeline triggered failed on pullRequestEventName event on test-repo repo."});
  });

  it('should trigger the policy scan successfully', async () => {

    const veracodeScans = [
      {
        executePolicyScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        errorMessage: 'error',
        policy: 'policy1',
      }
    ];

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(veracodeScans, data);
    const updatedVariables = variables.map(item => {
      if (item.key === 'sourceBranch') {
        item.value = mockTargetBranch;
      }
      return item;  // Ensure to return the modified item
    });
    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...updatedVariables,
    //     { key: 'policyScanVar', value: true },
    //     { key: 'policyName', value: 'policy1' },
    //     { key: 'BREAK_BUILD_ON_FINDING', value: true },
    //     { key: 'BREAK_BUILD_ON_ERR', value: true },
    //     { key: 'ERROR_MESSAGE', value: 'error' },
    //     { key: 'BREAK_BUILD_ON_INVALID_POLICY', value: true },
    //     { key: 'CREATE_ISSUE', value: true }
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Policy scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Policy triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should trigger the sandbox scan successfully', async () => {

    const veracodeScans = [
      {
        executeSandboxScan: true,
        breakBuildOnInvalidPolicy: true,
        policy: 'policy1',
        profileName: 'profile1',
      }
    ];

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(veracodeScans, data);

    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...variables, { key: 'sandboxScanVar', value: true },
    //     { key: 'policyName', value: 'policy1' },
    //     { key: 'BREAK_BUILD_ON_INVALID_POLICY', value: true }
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Sandbox scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Sandbox triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should trigger the remove sandbox scan successfully', async () => {

    const veracodeScans = [
      {
        executeRemoveSandboxScan: true,
        profileName: 'profile1',
      }
    ];

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(veracodeScans, data);

    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...variables, { key: 'removeSandboxScanVar', value: true }]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Remove Sandbox scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Remove Sandbox triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should trigger the sca scan successfully', async () => {

    const veracodeScans = [
      {
        executeScaScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        createIssue: true,
        profileName: 'profile1',
        errorMessage: 'error',
      }
    ];

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(veracodeScans, data);

    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...variables, { key: 'scaScanVar', value: true },
    //     { key: 'BREAK_BUILD_ON_FINDING', value: true },
    //     { key: 'BREAK_BUILD_ON_ERR', value: true },
    //     { key: 'ERROR_MESSAGE', value: 'error' },
    //     { key: 'CREATE_ISSUE', value: true }
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Sca scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Sca triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should trigger the iac scan successfully', async () => {

    const veracodeScans = [
      {
        executeIacScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        profileName: 'profile1',
        errorMessage: 'error',
      }
    ];

    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const result = await triggerPipeline(veracodeScans, data);

    // Check if post was called with correct URL and request data
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: [...variables,
    //     { key: 'BREAK_BUILD_ON_FINDING', value: true },
    //     { key: 'BREAK_BUILD_ON_ERR', value: true },
    //     { key: 'ERROR_MESSAGE', value: 'error' },
    //     { key: 'iacScanVar', value: true }
    //     ]
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );

    // Check if logMessage was called with success information
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Iac scan repo test-repo :'));

    // Verify result
    expect(result).toStrictEqual({"isExecuted": true, "statusMessage": "Iac triggered successfully on pullRequestEventName event on test-repo repo."});
  });

  it('should handle errors during pipeline triggering', async () => {

    const veracodeScans = [
      {
        executePipelineScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        errorMessage: 'error',
        policy: 'policy1',
        filterMitigatedFlaws: true,
      }
    ];


    // Mock the post call to reject with an error
    (post as jest.Mock).mockRejectedValue(new Error('Pipeline triggering failed'));

    const result = await triggerPipeline(veracodeScans, data);

    // Check if post was called
    expect(post).toHaveBeenCalled();

    // Verify result
    expect(result).toStrictEqual({"isExecuted": false, "statusMessage": "Error while triggering pipeline for test-repo : error : Error: Pipeline triggering failed"});

    // Check if error was logged
    expect(logMessage).toHaveBeenCalledWith('info', expect.stringContaining('Trigger Pipeline scan repo test-repo :'));
  });

  it('should include default runner from veracodeScan.default.runs_on', async () => {

    const veracodeScans = [
      {
        executePipelineScan: true,
        default: { runs_on: "custom-runner-1" },
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        errorMessage: 'error',
        policy: 'policy1',
        filterMitigatedFlaws: true,
      }
    ];
  
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });
  
    const result = await triggerPipeline(veracodeScans, data);
  
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: expect.arrayContaining([
    //       { key: 'defaultRunner', value: 'custom-runner-1' },
    //     ])
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );
  
    expect(result.isExecuted).toBe(true);
  });

  it('should use appConfig defaultRunner when scan default runner is not provided', async () => {

    const veracodeScans = [
      {
        executePipelineScan: true,
        profileName: 'profile1'
      }
    ];
  
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });
  
    const result = await triggerPipeline(veracodeScans, data);
  
    // expect(post).toHaveBeenCalledWith(
    //   `${mockHostName}/api/v4/projects/${mockVeracodeProjectId}/pipeline`,
    //   {
    //     ref: 'main',
    //     variables: expect.arrayContaining([
    //       { key: 'defaultRunner', value: appConfig().defaultRunner },
    //     ])
    //   },
    //   { Authorization: `Bearer ${mockAccessToken}` }
    // );
  
    expect(result.isExecuted).toBe(true);
  });  
});


describe('verifyConfig', () => {
  const mockEventName = 'push';
  const mockSourceBranch = 'main';
  const mockTargetBranch = 'dev';
  const mockDefaultBranch = 'main';
  const mockAccessToken = 'mockAccessToken';
  const mockVeracodeProjectId = '123';
  const mockHostName = 'https://gitlab.com';
  const mockRepoName = 'test-repo';
  const mockAction = 'merge';
  const mockProjectId = 'mockProjectId';

  const data = {
    eventName: mockEventName,
    sourceBranch: mockSourceBranch,
    targetBranch: mockTargetBranch,
    default_branch: mockDefaultBranch,
    accessToken: mockAccessToken,
    veracodeProjectId: mockVeracodeProjectId,
    hostName: mockHostName,
    repoName: mockRepoName,
    action: mockAction,
    projectId: mockProjectId
  }

  beforeEach(() => {
    jest.clearAllMocks();
    // Mocking appConfig
    (appConfig as jest.Mock).mockReturnValue({
      veracodeConfigFile: 'veracode_config.json',
      defaultBranch: 'main'
    });
  });

  it('should trigger Veracode scans when valid configuration is provided', async () => {

    // Mocking scansToTrigger to return the same scans array
    (scansToTrigger as jest.Mock).mockResolvedValue([
      {
        executePipelineScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        policy: 'policy1'
      }
    ]);

    // Mocking readFile to simulate file reading
    (readFile as jest.Mock).mockResolvedValue({
      scans: [
        {
          executePipelineScan: true,
          breakBuildOnError: true,
          breakBuildOnPolicyFinding: true,
          breakBuildOnInvalidPolicy: true,
          createIssue: true,
          profileName: 'profile1',
          policy: 'policy1'
        }
      ]
    });

    // Mocking merge to return a combined configuration
    (merge as jest.Mock).mockReturnValue({
      scans: [
        {
          executePipelineScan: true,
          breakBuildOnError: true,
          breakBuildOnPolicyFinding: true,
          breakBuildOnInvalidPolicy: true,
          createIssue: true,
          profileName: 'profile1',
          policy: 'policy1'
        }
      ]
    });

    const result = await verifyConfig(data);

    // Verify that the readFile was called with correct arguments
    expect(readFile).toHaveBeenCalledWith(
      mockHostName,
      'veracode_config.json',
      mockAccessToken,
      mockVeracodeProjectId,
      mockDefaultBranch
    );
    expect(readFile).toHaveBeenCalledWith(
      mockHostName,
      'veracode_config.json',
      mockAccessToken,
      mockProjectId,
      mockDefaultBranch
    );

    // Verify that merge was called to combine configurations
    expect(merge).toHaveBeenCalledWith(
      {
        scans: [
          {
            executePipelineScan: true,
            breakBuildOnError: true,
            breakBuildOnPolicyFinding: true,
            breakBuildOnInvalidPolicy: true,
            createIssue: true,
            profileName: 'profile1',
            policy: 'policy1'
          }
        ]
      },
      {
        scans: [
          {
            executePipelineScan: true,
            breakBuildOnError: true,
            breakBuildOnPolicyFinding: true,
            breakBuildOnInvalidPolicy: true,
            createIssue: true,
            profileName: 'profile1',
            policy: 'policy1'
          }
        ]
      }
    );

    // Verify that scansToTrigger was called with merged configuration and event info
    expect(scansToTrigger).toHaveBeenCalledWith(
      {
        scans: [
          {
            executePipelineScan: true,
            breakBuildOnError: true,
            breakBuildOnPolicyFinding: true,
            breakBuildOnInvalidPolicy: true,
            createIssue: true,
            profileName: 'profile1',
            policy: 'policy1'
          }
        ]
      },
      {
        eventName: mockEventName,
        sourceBranch: mockSourceBranch,
        defaultBranch: mockDefaultBranch,
        targetBranch: mockTargetBranch,
        action: mockAction
      }
    );

    // Verify that the correct log messages are logged
    expect(logMessage).toHaveBeenCalledWith('debug', expect.stringContaining(`eventInfo for ${mockRepoName} repo on ${mockEventName} event:`));

    // Verify that the function returns the expected result
    expect(result).toEqual([
      {
        executePipelineScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        policy: 'policy1'
      }
    ]);
  });

  it('should skip processing if no scans are configured', async () => {
    // Mocking scansToTrigger to return an empty array
    (scansToTrigger as jest.Mock).mockResolvedValue([]);

    const result = await verifyConfig(data);

    // Verify that logMessage was called with a warning
    expect(logMessage).toHaveBeenCalledWith(
      'warn',
      expect.stringContaining(`Processing was skipped on ${mockEventName} event`)
    );

    // Verify that the result is an empty array
    expect(result).toEqual([]);
  });
});

describe('veracodeScan', () => {
  const mockWebhookPayload = {
    ref: 'refs/heads/main',
    project: { default_branch: 'main', git_http_url: 'https://gitlab.com/test-repo.git', web_url: 'https://gitlab.com/test-repo', id: '1', path_with_namespace: 'namespace/test-repo', namespace: 'veracodeGroupId' },
    repository: { homepage: 'https://gitlab.com/test-repo', name: 'test-repo' },
    after: '1234567890abcdef',
    object_attributes: {
      source_branch: 'feature-branch',
      target_branch: 'main',
      action: 'merge',
      state: 'merged',
      merge_commit_sha: 'abcdef1234567890',
      iid: '10',
      last_commit: { id: '1234567890abcdef' }
    },
    total_commits_count:1
  };

  const mockEventName = 'push';
  const mockAccessToken = 'mockAccessToken';
  const mockVeracodeProjectId = 'veracodeProjectId';
  const mockVeracodeGroupId = 'veracodeGroupId';
  const mockInstallationToken = 'installationToken';

  beforeEach(() => {
    jest.clearAllMocks();
    // Mock appConfig
    (appConfig as jest.Mock).mockReturnValue({
      pushEventName: 'push',
      pullRequestEventName: 'merge_request',
      veracodeRepoListConfigFile: 'veracode_repo_list.json',
      defaultBranch: 'main'
    });

    // Mock utility functions
    (getBaseUrl as jest.Mock).mockReturnValue('https://gitlab.com');
    (extractBranchNamePrefix as jest.Mock).mockReturnValue('main');
    (getHostName as jest.Mock).mockReturnValue('gitlab.com');
    (getProfileName as jest.Mock).mockReturnValue('profile1');

  });

  afterEach(() => {
    jest.resetAllMocks();
  })


  it('should process scans and trigger the pipeline successfully', async () => {

    (shouldRunForRepository as jest.Mock).mockResolvedValue(true);
    // Mocking post to resolve with a mock response
    (post as jest.Mock).mockResolvedValue({ status: 201, data: { id: 1 } });

    const mockVeracodeScans = [
      {
        executePipelineScan: true,
        breakBuildOnError: true,
        breakBuildOnPolicyFinding: true,
        breakBuildOnInvalidPolicy: true,
        createIssue: true,
        profileName: 'profile1',
        policy: 'policy1',
      },
    ];

    const mockResponse = {
      isExecuted: true,
      statusMessage: "Pipeline triggered successfully"
    }

    // Spy on the verifyConfig function inside serviceModule and mock its behavior
    jest.spyOn(serviceModule, 'verifyConfig').mockResolvedValue(mockVeracodeScans);

    // Mock the triggerPipeline function to resolve with true
    jest.spyOn(serviceModule, 'triggerPipeline').mockResolvedValue(mockResponse);

    const result = await veracodeScan(mockWebhookPayload, mockEventName, mockAccessToken, mockVeracodeProjectId, mockInstallationToken);

    // Verify that the required functions are called with expected arguments
    expect(logMessage).toHaveBeenCalledWith('info', `Processing scans for ${mockEventName} event`);
    expect(shouldRunForRepository).toHaveBeenCalledWith(
      'https://gitlab.com',
      'veracode_repo_list.json',
      mockAccessToken,
      mockVeracodeProjectId,
      'main',
      'namespace/test-repo'
    );
    // Spy and track verifyConfig call
    expect(verifyConfig).toHaveBeenCalledWith({
      eventName: mockEventName,
      sourceBranch: 'main',
      targetBranch: 'main',
      default_branch: 'main',
      accessToken: mockAccessToken,
      veracodeProjectId: mockVeracodeProjectId,
      hostName: 'https://gitlab.com',
      repoName: 'test-repo',
      totalCommitsCount: 1,
      action: 'merge',
      projectId: '1'
    });

    expect(triggerPipeline).toHaveBeenCalledWith(
      [
        {
          executePipelineScan: true,
          breakBuildOnError: true,
          breakBuildOnPolicyFinding: true,
          breakBuildOnInvalidPolicy: true,
          createIssue: true,
          profileName: 'profile1',
          policy: 'policy1'
        }
      ],
      {
        eventName: mockEventName,
        sourceBranch: 'main',
        default_branch: 'main',
        accessToken: mockAccessToken,
        veracodeProjectId: mockVeracodeProjectId,
        hostName: 'https://gitlab.com',
        sha: '1234567890abcdef',
        repoName: 'test-repo',
        repoPath: "test-repo",
        projectId: '1',
        cloneUrl: 'https://oauth2:mockAccessToken@gitlab.com/test-repo.git',
        profileName: 'profile1',
        targetBranch: 'main',
        mergeRequestId: '',
        installationToken: mockInstallationToken,
        repoUrl: 'https://gitlab.com/test-repo'
      }
    );

    // Verify that the function returns true (pipeline triggered successfully)
    expect(result).toBe(mockResponse);
  });

  it('should skip processing if the repository is not included in the Veracode scan list', async () => {
    // Mocking shouldRunForRepository to return false
    (shouldRunForRepository as jest.Mock).mockResolvedValue(false);

    const result = await veracodeScan(mockWebhookPayload, mockEventName, mockAccessToken, mockVeracodeProjectId, mockInstallationToken);

    // Verify that the function returns false
    expect(result).toStrictEqual({"isExecuted": false, "statusMessage": "Processing skipped for event: push - (projectId: 1, groupId: veracodeGroupId, installationToken: installationToken) - namespace: namespace/test-repo not in repository configuration list."});
  });

  it('should handle errors gracefully and return false', async () => {
    // Simulating an error in the process
    (shouldRunForRepository as jest.Mock).mockRejectedValue(new Error('Some error'));

    const result = await veracodeScan(mockWebhookPayload, mockEventName, mockAccessToken, mockVeracodeProjectId, mockInstallationToken);

    // Verify that the error is logged
    expect(logMessage).toHaveBeenCalledWith(
      'info',
      'Processing scans for push event'
    );

    // Verify that the function returns false
    expect(result).toStrictEqual({"isExecuted": false, "statusMessage": "Error while executing veracode scans on test-repo during push event - (projectId: 1, groupId: veracodeGroupId, installationToken: installationToken)"});
  });
});


describe('onDemandveracodeScan', () => {
  const mockWebhookPayload = {
    project: { default_branch: 'main', id: 123, git_http_url: 'https://gitlab.com/repo.git', path_with_namespace: 'namespace/repo', namespace: 'veracodeGroupId' },
    repository: { name: 'test-repo', homepage: 'https://github.com/test-repo' },
    object_attributes: { action: 'opened' }
  };

  const mockEventName = 'push';
  const mockAccessToken = 'mockAccessToken';
  const mockVeracodeProjectId = 'veracodeProjectId';
  const mockInstallationToken = 'installation-token';

  const mockVeracodeScanResult = [
    {
      executePipelineScan: true,
      breakBuildOnError: true,
      breakBuildOnPolicyFinding: true,
      breakBuildOnInvalidPolicy: true,
      createIssue: true,
      profileName: 'profile1',
      policy: 'policy1',
    },
  ];

  // Setup mocks for shared setup across all tests
  beforeEach(() => {
    jest.clearAllMocks();

    // Mock the return value of `appConfig()`
    (appConfig as jest.Mock).mockReturnValue({
      veracodeConfigFile: 'veracode_config.json',
      defaultBranch: 'main',
    });

  });
  afterEach(() => {
    jest.resetAllMocks();
  })

  it('should process scans and trigger the pipeline successfully', async () => {

    (readFile as jest.Mock).mockResolvedValueOnce({}).mockResolvedValueOnce({
      scans: [
        {
          executePipelineScan: true,
          breakBuildOnError: true,
          breakBuildOnPolicyFinding: true,
          breakBuildOnInvalidPolicy: true,
          createIssue: true,
          profileName: 'profile1',
          policy: 'policy1'
        }
      ]
    });
    (merge as jest.Mock).mockReturnValue({
      scans: [
        {
          executePipelineScan: true,
          breakBuildOnError: true,
          breakBuildOnPolicyFinding: true,
          breakBuildOnInvalidPolicy: true,
          createIssue: true,
          profileName: 'profile1',
          policy: 'policy1'
        }
      ]
    });

    const mockResponse = {
      isExecuted: false,
      statusMessage: "Pipeline triggered successfully"
    }

    jest.spyOn(serviceModule, 'getValidVeracodeScanComand').mockResolvedValue([{ branch: 'main', sha: 'abc123', scanType: "static" }]);
    (onDemandScanTrigger as jest.Mock).mockReturnValue(mockVeracodeScanResult);
    jest.spyOn(serviceModule, 'triggerPipeline').mockResolvedValue(mockResponse);
    // Mocking every to return a boolean
    // (every as jest.Mock).mockReturnValue(true);

    const result = await onDemandveracodeScan(mockWebhookPayload, mockEventName, mockAccessToken, mockVeracodeProjectId, mockInstallationToken);

    //Verifying the expected calls
    expect(logMessage).toHaveBeenCalledWith('info', `Processing OnDemand scans for ${mockEventName} event`);
    expect(readFile).toHaveBeenCalledTimes(2);
    expect(merge).toHaveBeenCalledTimes(1);
    expect(getValidVeracodeScanComand).toHaveBeenCalled();

    expect(onDemandScanTrigger).toHaveBeenCalled();
    expect(triggerPipeline).toHaveBeenCalled();

    // Verify that the pipeline was triggered

    // expect(every).toHaveBeenCalledWith([true], Boolean); // If `every` was used

    // Verify the final result
    expect(result).toStrictEqual(mockResponse);


  });

  it('should return false when an error occurs', async () => {
    const mockErrorResponse = new Error('Something went wrong');
    // Simulate an error in readFile
    (readFile as jest.Mock).mockRejectedValueOnce(mockErrorResponse);

    const result = await onDemandveracodeScan(mockWebhookPayload, mockEventName, mockAccessToken, mockVeracodeProjectId, mockInstallationToken);

    // Verify that the function returns false in case of error
    expect(logMessage).toHaveBeenCalledWith('info', `Processing OnDemand scans for push event`);
    expect(result).toStrictEqual({"isExecuted": false, "statusMessage": "Error while executing OnDemand veracode scans on test-repo repository on push event - (projectId: 123, groupId: veracodeGroupId, installationToken: installation-token)"});
  });

});

describe('validateVeracodeCredential', () => {
  const userName = 'testUser';
  const veracodeApiId = 'testApiId';
  const veracodeApiKey = 'testApiKey';
  // Mocked values
  const mockAppConfig = {
    selfUserUri: '/api/authn/v2/users/self',
    veracodeEuBaseUri: 'http://veracodeeu.com',
    veracodeUsBaseUri: 'http://veracodeus.com',
    veracodeComBaseUri: 'http://veracodecom.com'
  };
  beforeEach(() => {
    jest.clearAllMocks(); // Reset mocks before each test
    // Mock appConfig to return mocked URIs
    (appConfig as jest.Mock).mockReturnValue(mockAppConfig);

});

  it('should return valid response when Veracode credentials are valid', async () => {
      // Arrange: Mock successful response from validateVeracodeCreds
      const mockValidResponse = {
          status: HttpStatusCode.Ok,
          data: {
              api_credentials: {
                  expiration_ts: new Date().getTime() + 10000 // Future expiration date
              }
          }
      };
      (validateVeracodeCreds as jest.Mock).mockResolvedValue(mockValidResponse);

      // Act: Call the function
      const result = await validateVeracodeCredential(userName, veracodeApiId, veracodeApiKey, Region.US);

      // Assert: Verify the correct result
      expect(result.status).toBe(200);
      expect(result.statusMessage).toBe('Veracode credentials are valid');
      expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('Validation response for testUser'));
  });

  it('should return unauthorized when Veracode credentials are invalid', async () => {
      // Arrange: Mock response with unauthorized status
      const mockUnauthorizedResponse = {
          status: HttpStatusCode.Unauthorized,
          error: 'Invalid credentials'
      };
      (validateVeracodeCreds as jest.Mock).mockResolvedValue(mockUnauthorizedResponse);

      // Act: Call the function
      const result = await validateVeracodeCredential(userName, veracodeApiId, veracodeApiKey, Region.US);

      // Assert: Verify the result
      expect(result.status).toBe(HttpStatusCode.Unauthorized);
      expect(result.statusMessage).toBe('Veracode credentials are not valid');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Veracode credentials are not valid'));
  });

// it('should return unauthorized when Veracode credentials are expired', async () => {
//   // Arrange: Mock expired credentials
//   const expiredTimestamp = new Date('2020-01-01T00:00:00Z').getTime();
//   const mockExpiredResponse = {
//       status: HttpStatusCode.Ok,
//       data: {
//           api_credentials: {
//               expiration_ts: expiredTimestamp // Expired timestamp
//           }
//       }
//   };

//   // Mock the validateVeracodeCreds function to return the mocked response
//   (validateVeracodeCreds as jest.Mock).mockResolvedValue(mockExpiredResponse);

//   // Act: Call the function
//   const result = await validateVeracodeCredential(userName, veracodeApiId, veracodeApiKey, Region.US);

//   // Assert: Verify the result
//   expect(result.status).toBe(HttpStatusCode.Unauthorized);
//   expect(result.statusMessage).toBe('Veracode credentials is expired');
//   expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Veracode credentials have expired'));
// });

  it('should return bad request when something goes wrong with the validation', async () => {
      // Arrange: Mock an error response from validateVeracodeCreds
      const mockErrorResponse = {
          status: HttpStatusCode.BadRequest,
          error: 'Something went wrong'
      };
      (validateVeracodeCreds as jest.Mock).mockResolvedValue(mockErrorResponse);

      // Act: Call the function
      const result = await validateVeracodeCredential(userName, veracodeApiId, veracodeApiKey, Region.US);

      // Assert: Verify the result
      expect(result.status).toBe(HttpStatusCode.BadRequest);
      expect(result.statusMessage).toBe('Something went wrong while validating veracode credentials.');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Something went wrong while validating veracode credentials'));
  });
});

describe('deleteWebhookFromGroups', () => {
  const hostName = 'test-host';
  const privateToken = 'test-token';
  const userName = 'test-user';

  beforeEach(() => {
      jest.clearAllMocks();
  });

  it('should skip group with missing veracodeProjectId', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              webhookId: undefined, // Missing Veracode Webhook ID
              veracodeProjectId: 9999,  
              path: '/path/to/group1' 
          }
      ];

      await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Skipping group Group 1 for analytics_host: test-host and user: test-user - Missing Webhook ID'));
  });

  it('should successfully delete webhook and update group status', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1',
              webhookId: 1001, 
              veracodeProjectId: 9999,  // Valid Veracode project ID
              path: '/path/to/group1' 
          }
      ];

      // Mock successful response from deleteWebhook
      (deleteWebhook as jest.Mock).mockResolvedValue({
          status: 204
      });

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.UnInstalled);
      expect(response[0].statusMessage).toBe('Webhook has been successfully marked for deletion from group /path/to/group1 for user: test-user.');
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Webhook successfully deleted from the group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle 404 bad request', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              webhookId: 1001, 
              veracodeProjectId: 9999, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for 400 Bad Request (Webhook not found)
      (deleteWebhook as jest.Mock).mockResolvedValue({
          status: 400,
          data: { error: 'bad request' }
      });

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].statusMessage).toBe('bad request');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Webhook deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle 401 (Unauthorized) error', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              webhookId: 1001, 
              veracodeProjectId: 9999, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for 401 Unauthorized (Invalid Personal Access Token)
      (deleteWebhook as jest.Mock).mockResolvedValue({
          status: 401,
          data: { error: 'Unauthorized' }
      });

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].statusMessage).toBe('Invalid Personal Access Token');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(
          'Webhook deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'
        )
      );      
  });

  it('should handle 403 (Forbidden) error - Not the owner', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1',  
              webhookId: 1001, 
              veracodeProjectId: 9999, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for 403 Forbidden (User not the owner)
      (deleteWebhook as jest.Mock).mockResolvedValue({
          status: 403,
          data: { error: 'Forbidden' }
      });

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group. User is not the owner');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Webhook deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle 403 (Forbidden) error - Insufficient Scope', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              webhookId: 1001, 
              veracodeProjectId: 9999, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for 403 Forbidden (Insufficient scope)
      (deleteWebhook as jest.Mock).mockResolvedValue({
          status: 403,
          data: { error: 'insufficient_scope' }
      });

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group. Please provide a Personal Access Token with scope: api');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Webhook deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle 404 Webhook Not Found error', async () => {
    const groups: Group[] = [
        { 
            groupId: 1, 
            name: 'Group 1', 
            webhookId: 1001, 
            veracodeProjectId: 9999, 
            path: '/path/to/group1' 
        }
    ];

    // Mock response for 404 not found
    (deleteWebhook as jest.Mock).mockResolvedValue({
        status: 404,
        data: { message: '404 not found' }
    });

    const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

    expect(response[0].statusMessage).toBe('Webhook not found in /path/to/group1 group.');
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Starting webhook deletion for 1 group(s) for analytics_host: test-host and user test-user.'));
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Webhook not found for deletion from group /path/to/group1 for analytics_host: test-host and user: test-user.'));
});

  it('should catch and handle errors during execution', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1',  
              webhookId: 1001, 
              veracodeProjectId: 9999, 
              path: '/path/to/group1' 
          }
      ];

      // Simulate an error during deletion
      (deleteWebhook as jest.Mock).mockRejectedValue(new Error('Network error'));

      const response = await deleteWebhookFromGroups(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.Failed);
      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group.');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("Error deleting project"));
  });
});

describe('deleteVeracodeProject', () => {
  const hostName = 'test-host';
  const privateToken = 'test-token';
  const userName = 'test-user';

  beforeEach(() => {
      jest.clearAllMocks();
  });

  it('should skip group if veracodeProjectId is missing', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: undefined, // Missing Veracode project ID
              path: '/path/to/group1' 
          }
      ];

      await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Skipping group Group 1 for analytics_host: test-host and user: test-user - Missing project ID'));
  });

  it('should successfully delete a Veracode project', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, // Valid Veracode project ID
              path: '/path/to/group1' 
          }
      ];

      // Mock response for successful project deletion (status 202)
      (deleteProject as jest.Mock).mockResolvedValue({
          status: 202
      });

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.UnInstalled);
      expect(response[0].statusMessage).toBe('Project has been successfully marked for deletion from group /path/to/group1.');
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Project successfully deleted from group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle project not found error (status 404)', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for project not found (status 400)
      (deleteProject as jest.Mock).mockResolvedValue({
          status: 404
      });

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.UnInstalled);
      expect(response[0].statusMessage).toBe('Project not found in /path/to/group1 group.');
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Project not found for deletion from group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle project not found error (status 400) and Project has already been marked for deletion', async () => {
    const groups: Group[] = [
        { 
            groupId: 1, 
            name: 'Group 1', 
            veracodeProjectId: 1234, 
            path: '/path/to/group1' 
        }
    ];

    // Mock response for project not found (status 400)
    (deleteProject as jest.Mock).mockResolvedValue({
        status: 400,
        data: { message: "Project has already been marked for deletion"}
    });

    const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

    expect(response[0].status).toBe(Status.UnInstalled);
    expect(response[0].statusMessage).toBe('Project has already been marked for deletion in /path/to/group1 group.');
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Project has already been marked for deletion from group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle unauthorized error (status 401)', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for unauthorized (status 401)
      (deleteProject as jest.Mock).mockResolvedValue({
          status: 401,
          data: { message: 'Unauthorized' }
      });

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.Failed);
      expect(response[0].statusMessage).toBe('Invalid Personal Access Token');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Project deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle forbidden error (status 403) - User is not the owner', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for forbidden (status 403) due to user not being the owner
      (deleteProject as jest.Mock).mockResolvedValue({
          status: 403,
          data: { error_description: 'Forbidden' }
      });

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.Failed);
      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group. User is not the owner');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Project deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle forbidden error (status 403) - Insufficient scope', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, 
              path: '/path/to/group1' 
          }
      ];

      // Mock response for forbidden (status 403) due to insufficient scope
      (deleteProject as jest.Mock).mockResolvedValue({
          status: 403,
          data: { error_description: 'insufficient_scope' }
      });

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.Failed);
      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group. Please provide a Personal Access Token with scope: api');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Project deletion failed for group /path/to/group1 for analytics_host: test-host and user: test-user.'));
  });

  it('should handle unexpected errors during deletion', async () => {
      const groups: Group[] = [
          { 
              groupId: 1, 
              name: 'Group 1', 
              veracodeProjectId: 1234, 
              path: '/path/to/group1' 
          }
      ];

      // Simulate an unexpected error during deletion
      (deleteProject as jest.Mock).mockRejectedValue(new Error('Network error'));

      const response = await deleteVeracodeProject(hostName, privateToken, groups, userName);

      expect(response[0].status).toBe(Status.Failed);
      expect(response[0].statusMessage).toBe('Uninstallation is not done on Group 1 group.');
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Exception while deleting project for group /path/to/group1 for analytics_host: test-host and user: test-user: Network error'));
  });
});

describe('getHostByVeracodeOrgId', () => {
  const mockVeracodeOrgId = 'org-123';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return hosts with status OK when fetchHostByVeracodeOrgId succeeds', async () => {
    const mockHosts = [
      { id: 1, name: 'host1' },
      { id: 2, name: 'host2' }
    ];
    (fetchHostByVeracodeOrgId as jest.Mock).mockResolvedValue(mockHosts);
    const result = await getHostByVeracodeOrgId(mockVeracodeOrgId);

    expect(fetchHostByVeracodeOrgId).toHaveBeenCalledWith(mockVeracodeOrgId);
    expect(result.status).toBe(HttpStatusCode.Ok);
    expect(result.data).toEqual(mockHosts);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('should return InternalServerError when fetchHostByVeracodeOrgId throws an error', async () => {
    const mockError = new Error('Database connection failed');
    (fetchHostByVeracodeOrgId as jest.Mock).mockRejectedValue(mockError);

    const result = await getHostByVeracodeOrgId(mockVeracodeOrgId);

    expect(fetchHostByVeracodeOrgId).toHaveBeenCalledWith(mockVeracodeOrgId);
    expect(result.status).toBe(HttpStatusCode.InternalServerError);
    expect(result.message).toBe('Failed to retrieve host details due to an unexpected error.');
    expect(result.error).toBe(mockError.message);
    expect(result.data).toEqual([]);
  });

  it('should handle non-Error thrown values gracefully', async () => {
    // Arrange
    (fetchHostByVeracodeOrgId as jest.Mock).mockRejectedValue('Something went wrong');

    // Act
    const result = await getHostByVeracodeOrgId(mockVeracodeOrgId);

    // Assert
    expect(result.status).toBe(HttpStatusCode.InternalServerError);
    expect(result.error).toBe('Something went wrong');
    expect(result.data).toEqual([]);
  });
});

describe('checkHostExists', () => {
  afterEach(() => {
    jest.clearAllMocks();
    jest.resetAllMocks();
  });

  it('should return 200 OK when host exists', async () => {
    (isHostExists as jest.Mock).mockResolvedValue({
      isHostExists: true,
      message: 'Host found',
    });

    const result = await checkHostExists('example.com');

    // Assert status and allow either flattened or nested payload shapes
    expect(result.status).toBe(HttpStatusCode.Ok);
    const payload = (result as any).data ?? { isHostExists: (result as any).isHostExists, message: (result as any).message };
    expect(payload).toEqual({ isHostExists: true, message: 'Host found' });
    expect(isHostExists).toHaveBeenCalledWith('example.com');
  });

  it('should return 503 ServiceUnavailable when host does not exist', async () => {
    (isHostExists as jest.Mock).mockResolvedValue({
      isHostExists: false,
      message: 'Host not reachable',
    });
    
    const result = await checkHostExists('sample213.badhost.com');
    expect(result.status).toBe(HttpStatusCode.ServiceUnavailable);
    const payload = (result as any).data ?? { isHostExists: (result as any).isHostExists, message: (result as any).message };
    expect(payload).toEqual({ isHostExists: false, message: 'Host not reachable' });
  });
});
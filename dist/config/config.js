"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.appConfig = appConfig;
exports.getProfileName = getProfileName;
exports.webhookEvents = webhookEvents;
const dotenv_1 = require("dotenv");
(0, dotenv_1.config)({ path: '.env.local' });
function appConfig() {
    return {
        appName: process.env.APP_NAME || "Veracode Gitlab Extension",
        releasedVersion: process.env.APP_VERSION || "1.1.5",
        port: process.env.PORT || 3000,
        logLevel: process.env.LOG_LEVEL || 'info',
        veracodeProjectName: process.env.PROJECT_NAME ?? 'veracode',
        importUrl: process.env.WORKFLOW_REPO_GIT_URL || "https://github.com/veracode/gitlab-workflow-integration",
        geImportUrl: process.env.WORKFLOW_REPO_GIT_GE_URL || "https://github.com/veracode/gitlab-enterprise-workflow-integration",
        veracodeSourceProjectName: "gitlab-enterprise-workflow-integration",
        defaultBranch: process.env.DEFAULT_BRANCH ?? 'main',
        veracodeConfigFile: process.env.VERACODE_CONFIG_FILE ?? 'veracode.yml',
        veracodeRepoListConfigFile: process.env.VERACODE_REPO_LIST_CONFIG_FILE ?? 'repo_list.yml',
        pushEventName: "Push Hook",
        pullRequestEventName: "Merge Request Hook",
        issueEventName: "Issue Hook",
        commentEventName: "Note Hook",
        logPrefix: `[veracode]: `,
        pipelineScanVar: 'EXECUTE_PIPELINE',
        policyScanVar: 'EXECUTE_POLICY',
        sandboxScanVar: 'EXECUTE_SANDBOX',
        removeSandboxScanVar: 'EXECUTE_REMOVE_SANDBOX',
        scaScanVar: 'EXECUTE_SCA',
        iacScanVar: 'EXECUTE_IAC',
        breakBuildOnFinding: 'BREAK_BUILD_ON_FINDING',
        breakBuildOnErr: 'BREAK_BUILD_ON_ERROR',
        userErrMessage: 'ERROR_MESSAGE',
        scanSkipped: 'IS_SCAN_SKIPPED',
        supportedEvents: ["Push Hook", "Merge Request Hook", "Issue Hook", "Note Hook"],
        repoName: 'PROJECT_NAME',
        repoPath: 'PROJECT_PATH',
        commitSha: 'COMMIT_SHA',
        userProjectId: 'PROJECT_ID',
        sourceBranch: 'SOURCE_BRANCH',
        cloneUrl: 'CLONE_URL',
        webhookURL: process.env.WEBHOOK_URL || ``,
        gitlabToken: process.env.GITLAB_TOKEN || `test`,
        gitlabHost: 'gitlab.com',
        allowedHosts: ['gitlab.com', `gitlab-static.net`, `gitlab.io`, `gitlab.net`],
        userPat: "vc-user-access-token",
        installationToken: "vc-user-installation-token",
        veracodeProjectId: "vc-veracode-project-id",
        organizationId: "vc-organisation-id",
        profileName: 'PROFILE_NAME',
        policyName: 'POLICY_NAME',
        privateToken: 'PRIVATE_TOKEN',
        baseUrl: 'BASE_URL',
        eventName: 'EVENT_NAME',
        mergeRequestId: 'MERGE_REQUEST_IID',
        userInstallationToken: 'USER_INSTALLATION_TOKEN',
        filterMitigatedFlaws: 'FILTER_MITIGATED_FLAWS',
        breakBuildOnInvalidPolicy: 'BREAK_BUILD_ON_INVALID_POLICY',
        createIssue: 'CREATE_ISSUE',
        repoUrl: 'PROJECT_URL',
        principalValue: process.env.PRINCIPAL_OVERRIDE || '',
        noteAbleType: 'Issue',
        apiVersion: 'api/v4',
        socketTimeOutForNsLookup: 3000,
        excludeFromUpdate: [".git", ".gitignore", "README.md"],
        dbConfig: {
            user: process.env.POSTGRES_DB_USER,
            host: process.env.POSTGRES_DB_HOST,
            database: process.env.POSTGRES_DB_NAME,
            password: process.env.POSTGRES_DB_PASSWORD,
            port: parseInt(process.env.POSTGRES_DB_PORT || '5432', 10),
            // max: parseInt(process.env.POSTGRES_DB_MAX_CONNNECTION || '20', 10), // Limit max connections
            idleTimeoutMillis: parseInt(process.env.POSTGRES_DB_IDLE_TIMEOUTMILLIS || '30000', 10), // Auto-close idle connections after 30s
            connectionTimeoutMillis: parseInt(process.env.POSTGRES_DB_CONNECTION_TIMEOUTMILLIS || '2000', 10), // Fail fast if DB is unresponsive
        },
        authorizationScheme: process.env.VERACODE_HMAC_SHA_256 || "VERACODE-HMAC-SHA-256",
        nonceSize: process.env.NONCE_SIZE || 16,
        requestVersion: process.env.VERACODE_REQUEST_VERSION || "vcode_request_version_1",
        selfUserUri: '/api/authn/v2/users/self',
        veracodeComBaseUri: 'api.veracode.com',
        veracodeEuBaseUri: 'api.veracode.eu',
        veracodeUsBaseUri: 'api.veracode.com', //ToDo: We need to update this URL
        veracodeScanConfig: {
            scaAgentUsUrl: "https://sca-api.veracode.us",
            scaAgentEuUrl: "https://sca-api.veracode.eu",
            scaAgentCommercialUrl: "https://sca-api.veracode.com",
        },
        ownerAccessLevel: 50,
        buildRunsOn: process.env.DEFAULT_BUILD_RUNS_ON || 'ubuntu-latest',
        defaultRunner: process.env.DEFAULT_RUNNER || 'ubuntu-latest',
        defaultRunnerKey: "DEFAULT_RUNNER",
        veracodeRS1GroupId: 102086290,
        veracodeMaintainerAccessLevel: 40,
        debug: "ENABLE_DEBUG",
        defaultDebugValue: "false",
        zeroHash: "0000000000000000000000000000000000000000",
        predependencyCommand: 'PREDEPENDENCY_COMMAND',
    };
}
function getProfileName(pathOfNameSpace) {
    return `GITLAB/${pathOfNameSpace}`;
}
function webhookEvents(accessToken, veracodeProjectId, installationToken) {
    return {
        url: appConfig().webhookURL,
        issues_events: "true",
        note_events: "true",
        push_events: "true",
        merge_requests_events: "true",
        enable_ssl_verification: "true",
        token: appConfig().gitlabToken,
        custom_headers: [{
                key: appConfig().userPat,
                value: accessToken
            },
            {
                key: appConfig().installationToken,
                value: installationToken
            },
            {
                key: appConfig().veracodeProjectId,
                value: veracodeProjectId
            }]
    };
}

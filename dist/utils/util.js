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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pushRepo = exports.preparePipelineVarFromVeracodeSecrets = exports.mergeGroups = exports.mapGroupToEntity = exports.mergeStatus = exports.readFile = void 0;
exports.extractBranchNamePrefix = extractBranchNamePrefix;
exports.getBaseUrl = getBaseUrl;
exports.getHostName = getHostName;
exports.commonVeracodeScan = commonVeracodeScan;
exports.getScanConfig = getScanConfig;
exports.onDemandScanTrigger = onDemandScanTrigger;
exports.scansToTrigger = scansToTrigger;
exports.shouldRunScanType = shouldRunScanType;
exports.shouldRunForBranch = shouldRunForBranch;
exports.shouldRunForTargetBranch = shouldRunForTargetBranch;
exports.shouldRunForRepository = shouldRunForRepository;
exports.shouldRunScanTypeForUserCommand = shouldRunScanTypeForUserCommand;
exports.getUniqueCommands = getUniqueCommands;
exports.getCommandDetails = getCommandDetails;
exports.shouldRunScanTypeForIssue = shouldRunScanTypeForIssue;
exports.deleteKeyFromGlobalConfig = deleteKeyFromGlobalConfig;
exports.isValidValue = isValidValue;
exports.calculateAuthorizationHeader = calculateAuthorizationHeader;
exports.newNonce = newNonce;
exports.calulateDataSignature = calulateDataSignature;
exports.computeHashHex = computeHashHex;
exports.toHexBinary = toHexBinary;
exports.isHostExists = isHostExists;
exports.isHostReachable = isHostReachable;
const yaml = __importStar(require("js-yaml"));
const lodash_1 = require("lodash");
const config_1 = require("../config/config");
const group_entity_1 = require("../entities/group.entity");
const Veracode_1 = require("../model/Veracode");
const logging_1 = __importStar(require("./logging"));
const restUtils_1 = require("./restUtils");
const sjcl_1 = __importDefault(require("sjcl"));
const crypto = __importStar(require("crypto"));
const promises_1 = __importDefault(require("dns/promises"));
const net_1 = __importDefault(require("net"));
const axios_1 = require("axios");
const simple_git_1 = require("simple-git");
const node_path_1 = __importDefault(require("node:path"));
const fs = __importStar(require("fs-extra"));
function extractBranchNamePrefix(ref) {
    if (ref) {
        if (ref.startsWith('refs/heads/')) {
            return ref.replace('refs/heads/', '');
        }
        else if (ref.startsWith('refs/tags/')) {
            return ref.replace('refs/tags/', '');
        }
        else if (ref.startsWith('refs/pull/')) {
            const match = ref.match(/^refs\/pull\/(\d+)\/(merge|head)$/);
            return match ? `PR-${match[1]}` : null;
        }
        else if (ref.startsWith('refs/remotes/')) {
            const parts = ref.split('/');
            return parts.slice(3).join('/');
        }
    }
    return null;
}
function getBaseUrl(fullUrl) {
    const urlObject = new URL(fullUrl);
    const baseUrl = `${urlObject.protocol}//${urlObject.hostname}`;
    return baseUrl;
}
function getHostName(baseUrl) {
    const url = new URL(baseUrl);
    const hostname = url.hostname;
    return hostname;
}
function commonVeracodeScan(veracodeConfig, scanType, isPipelineScanExist, defaultRunner, debug) {
    const veracodeScans = [];
    const commonScanConfig = {
        debug: debug,
        defaultRunner: defaultRunner,
        breakBuildOnPolicyFinding: veracodeConfig[scanType]?.break_build_policy_findings,
        breakBuildOnError: veracodeConfig[scanType]?.break_build_on_error,
        errorMessage: veracodeConfig[scanType]?.error_message,
        filterMitigatedFlaws: veracodeConfig[scanType]?.filter_mitigated_flaws,
        predependency_command: veracodeConfig?.["actions"]?.[scanType]?.["build"]?.predependency_command,
    };
    if (scanType.includes('static') && !isPipelineScanExist) {
        veracodeScans.push({
            ...commonScanConfig,
            executePipelineScan: true,
            createIssue: veracodeConfig[scanType].create_issue,
            policy: veracodeConfig[scanType].policy,
            breakBuildOnInvalidPolicy: veracodeConfig[scanType].break_build_invalid_policy
        });
    }
    if (scanType.includes('sca_scan')) {
        veracodeScans.push({
            ...commonScanConfig,
            executeScaScan: true,
            createIssue: veracodeConfig[scanType].create_issue,
        });
    }
    if (scanType.includes('iac_secrets_scan')) {
        veracodeScans.push({
            ...commonScanConfig,
            executeIacScan: true,
            policy: veracodeConfig[scanType].policy
        });
    }
    return veracodeScans;
}
function getScanConfig(veracodeConfig, scanType) {
    return {
        breakBuildOnPolicyFinding: veracodeConfig[scanType].break_build_policy_findings,
        breakBuildOnError: veracodeConfig[scanType].break_build_on_error,
        errorMessage: veracodeConfig[scanType].error_message,
        createIssue: veracodeConfig[scanType].create_issue,
        policy: veracodeConfig[scanType].policy,
        filterMitigatedFlaws: veracodeConfig[scanType].filter_mitigated_flaws,
        profileName: veracodeConfig[scanType].profile,
        breakBuildOnInvalidPolicy: veracodeConfig[scanType].break_build_invalid_policy,
        predependency_command: veracodeConfig?.["actions"]?.[scanType]?.["build"]?.predependency_command,
    };
}
function onDemandScanTrigger({ veracodeConfig, scanType, defaultBranch, targetBranch, action, defaultRunner, debug }) {
    const veracodeAction = action == 'open' || action == 'create' ? 'opened' : action == 'update' ? 'synchronize' : action == 'reopen' ? 'reopened' : action;
    let veracodeScans = [];
    let commonVeracodeScans = [];
    let isPipelineScanExist = false;
    if (['opened', 'synchronize', 'reopened'].includes(veracodeAction)) {
        if (scanType.includes('static') && veracodeConfig[scanType].analysis_on_platform) {
            // Update defaultBranch if analysis_branch is 'default_branch'
            let analysisBranch = veracodeConfig[scanType].analysis_branch;
            if (analysisBranch === 'default_branch') {
                analysisBranch = defaultBranch;
            }
            if (analysisBranch === targetBranch || targetBranch == defaultBranch) {
                const scanConfig = getScanConfig(veracodeConfig, scanType);
                veracodeScans.push({ executePolicyScan: true, defaultRunner, debug, ...scanConfig });
                veracodeScans.push({ executePipelineScan: true, defaultRunner, debug, ...scanConfig });
                isPipelineScanExist = true;
            }
        }
        commonVeracodeScans = commonVeracodeScan(veracodeConfig, scanType, isPipelineScanExist, defaultRunner, debug);
    }
    return [...veracodeScans, ...commonVeracodeScans];
}
async function scansToTrigger(veracodeConfig, eventInfo) {
    const { sourceBranch, targetBranch, eventName, defaultBranch, action } = eventInfo;
    const veracodeAction = action == 'open' ? 'opened' : action == 'update' ? 'synchronize' : action == 'reopen' ? 'reopened' : action;
    let veracodeScans = [];
    let isPipelineScanExist = false;
    const defaultRunner = veracodeConfig?.default?.runs_on ?? (0, config_1.appConfig)().defaultRunner;
    const debug = veracodeConfig?.debug ?? (0, config_1.appConfig)().defaultDebugValue;
    for (const scanType of Object.keys(veracodeConfig)) {
        if (scanType === 'default')
            continue;
        if (scanType.includes('static') && veracodeConfig[scanType].analysis_on_platform) {
            // Update defaultBranch if analysis_branch is 'default_branch'
            let analysisBranch = veracodeConfig[scanType].analysis_branch;
            if (analysisBranch === 'default_branch') {
                analysisBranch = defaultBranch;
            }
            const scanConfig = getScanConfig(veracodeConfig, scanType);
            if (eventInfo.totalCommitsCount == 1 && eventName === (0, config_1.appConfig)().pushEventName && (analysisBranch === sourceBranch || sourceBranch == defaultBranch)) {
                veracodeScans.push({ executePolicyScan: true, defaultRunner, debug, ...scanConfig });
            }
            if (eventName === (0, config_1.appConfig)().pullRequestEventName && (analysisBranch === targetBranch || targetBranch == defaultBranch)) {
                if (['merge'].includes(veracodeAction)) {
                    veracodeScans.push({ executeRemoveSandboxScan: true, defaultRunner, debug, profileName: veracodeConfig[scanType].profile, });
                    veracodeScans.push({ executePolicyScan: true, defaultRunner, debug, ...scanConfig });
                }
                else if (['opened', 'synchronize', 'reopened'].includes(veracodeAction)) {
                    veracodeScans.push({ executeSandboxScan: true, defaultRunner, debug, ...scanConfig });
                    veracodeScans.push({ executePipelineScan: true, defaultRunner, debug, ...scanConfig });
                    isPipelineScanExist = true;
                }
            }
        }
        if (!shouldRunScanType(eventName, sourceBranch, defaultBranch, veracodeConfig[scanType], veracodeAction, targetBranch)) {
            continue;
        }
        const commonVeracodeScans = commonVeracodeScan(veracodeConfig, scanType, isPipelineScanExist, defaultRunner, debug);
        veracodeScans = [...veracodeScans, ...commonVeracodeScans];
    }
    const sandboxScanIndex = veracodeScans.findIndex(item => item.executeSandboxScan !== undefined);
    if (sandboxScanIndex !== -1) {
        const [sandboxScanElement] = veracodeScans.splice(sandboxScanIndex, 1);
        veracodeScans.push(sandboxScanElement);
    }
    return veracodeScans;
}
function shouldRunScanType(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch) {
    ['push', 'pull_request'].forEach(eventTrigger => {
        ['branches_to_run', 'branches_to_exclude', 'target_branch'].forEach(attribute => {
            const attributeValue = veracodeScanConfig?.[eventTrigger]?.[attribute];
            if (Array.isArray(attributeValue)) {
                const index = attributeValue.indexOf('default_branch');
                if (index !== -1) {
                    attributeValue[index] = defaultBranch;
                }
            }
        });
    });
    if (eventName === (0, config_1.appConfig)().pushEventName && veracodeScanConfig?.push?.trigger) {
        return shouldRunForBranch(sourceBranch, veracodeScanConfig.push);
    }
    if (eventName === (0, config_1.appConfig)().pullRequestEventName && veracodeScanConfig?.pull_request?.trigger && veracodeScanConfig?.pull_request?.action?.includes(veracodeAction)) {
        return shouldRunForTargetBranch(targetBranch, veracodeScanConfig.pull_request.target_branch);
    }
    return false;
}
function shouldRunForBranch(branch, config) {
    const toRegex = (pattern) => new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    const branchesToRun = config?.branches_to_run || [];
    const branchesToExclude = config?.branches_to_exclude || [];
    // Check if branch matches any pattern in branches_to_run
    const isIncludeMatch = branchesToRun.some((pattern) => toRegex(pattern).test(branch));
    // If branch doesn't match any include pattern, return false
    if (!isIncludeMatch)
        return false;
    // Handle case where branches_to_exclude is ['*'] but branch matches a specific include pattern
    const hasUniversalExclude = branchesToExclude.includes('*');
    if (hasUniversalExclude && isIncludeMatch)
        return true;
    // Check if branch matches any pattern in branches_to_exclude
    const isExcludeMatch = branchesToExclude.some((pattern) => toRegex(pattern).test(branch));
    // If it's excluded, return false, otherwise true
    return !isExcludeMatch;
}
function shouldRunForTargetBranch(targetBranch, pullRequestTargetBranches) {
    if (!pullRequestTargetBranches) {
        return false;
    }
    return pullRequestTargetBranches.some(branchToRun => {
        const regex = new RegExp('^' + branchToRun.replace(/\*/g, '.*') + '$');
        return regex.test(targetBranch);
    });
}
const readFile = async (hostName, fileName, accessToken, projectId, branch) => {
    try {
        const response = await (0, restUtils_1.get)(`${hostName}/api/v4/projects/${projectId}/repository/files/${fileName}/raw?ref=${branch}`, { Authorization: `Bearer ${accessToken}` });
        const yamlContent = yaml.load(response);
        const jsonString = JSON.stringify(yamlContent, null, 2);
        return JSON.parse(jsonString);
    }
    catch (error) {
        (0, logging_1.default)('warn', `Error while reading ${fileName} from project Id ${projectId} for ${hostName} host`);
        return null;
    }
};
exports.readFile = readFile;
async function shouldRunForRepository(hostName, fileName, accessToken, projectId, branch, repositoryName) {
    try {
        const repoGroupConfig = await (0, exports.readFile)(hostName, fileName, accessToken, projectId, branch);
        (0, logging_1.default)('info', `Validating if ${repositoryName} repo config is available in ${fileName} file or not for ${hostName} host : ${JSON.stringify(repoGroupConfig)}`);
        const { include_repos: includeRepos = [], exclude_repos: excludeRepos = [] } = repoGroupConfig || {};
        const repoName = repositoryName.split("/").pop() || "";
        const matchesPattern = (pattern, value) => {
            if (!pattern || pattern === "/")
                return false;
            const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
            return regex.test(value);
        };
        const isExplicitlyIncluded = includeRepos?.some((pattern) => matchesPattern(pattern, repositoryName) || matchesPattern(pattern, repoName));
        const isExplicitlyExcluded = excludeRepos?.some((pattern) => matchesPattern(pattern, repositoryName) || matchesPattern(pattern, repoName));
        // Main decision logic
        if (includeRepos?.includes("*") && !excludeRepos?.includes("*")) {
            // Include all, but exclude takes priority
            return !isExplicitlyExcluded;
        }
        if (!includeRepos?.includes("*") && excludeRepos?.includes("*")) {
            // Exclude all, but allow if explicitly included
            return isExplicitlyIncluded;
        }
        if (includeRepos?.includes("*") && excludeRepos?.includes("*")) {
            // Include all and exclude all – only allow if explicitly included
            return isExplicitlyIncluded;
        }
        // Normal case: allow only if explicitly included and not excluded
        return isExplicitlyIncluded && !isExplicitlyExcluded;
    }
    catch (error) {
        (0, logging_1.default)('error', `Error while validating if ${repositoryName} repo config is available in ${fileName} file or not for ${hostName} host :`, error);
        return false;
    }
}
function shouldRunScanTypeForUserCommand(veracodeScanConfig, context) {
    let veracodeScans = [];
    let userCommands = [];
    if (context.event_type == 'issue') {
        userCommands = userCommands.concat(context.object_attributes?.title.split(','));
        if (context.object_attributes?.description) {
            userCommands = (0, lodash_1.uniq)(userCommands.concat(context.object_attributes?.description.split(',')));
        }
    }
    else if (context.event_type == 'note' && context.object_attributes?.noteable_type == (0, config_1.appConfig)().noteAbleType) {
        userCommands = context.object_attributes?.note.split(',');
    }
    const uniqueCommands = getUniqueCommands(userCommands);
    uniqueCommands.map((userComamnd) => {
        let commandDetails = getCommandDetails(userComamnd);
        if (shouldRunScanTypeForIssue(veracodeScanConfig, commandDetails.command)) {
            let scanDetails = {
                scanType: commandDetails.command,
                branch: commandDetails.branch,
                sha: ''
            };
            veracodeScans.push(scanDetails);
        }
    });
    return veracodeScans;
}
function getUniqueCommands(commands) {
    let uniqueCommands = [];
    commands.forEach(command => {
        const trimmedCommand = command.trim();
        if (trimmedCommand && !uniqueCommands.includes(trimmedCommand)) {
            uniqueCommands.push(trimmedCommand);
        }
    });
    return uniqueCommands;
}
function getCommandDetails(issueDetails) {
    const regex = /\[branch:([^\]]+)\]/;
    const outputArray = issueDetails.split(regex).filter(Boolean);
    const command = outputArray[0].trim();
    const branch = (outputArray[1] ? outputArray[1].trim() : outputArray[1]) ?? 'default_branch';
    return { command, branch };
}
function shouldRunScanTypeForIssue(veracodeScanConfig, userComamnd) {
    if (veracodeScanConfig?.issues?.trigger === true) {
        for (const command of veracodeScanConfig.issues?.commands)
            if (userComamnd === command) {
                return true;
            }
    }
    // if issue not exist, or issue trigger is not set to true, or none of the attributes match, return false
    return false;
}
function deleteKeyFromGlobalConfig(veracodeGlobalConfig) {
    delete veracodeGlobalConfig?.veracode_static_scan?.profile;
}
function isValidValue(param) {
    return param !== undefined && param !== null && param !== '';
}
const mergeStatus = (target, update) => {
    target.status = update?.status;
    if (update.veracodeProjectId !== undefined) {
        target.veracodeProjectId = update.veracodeProjectId;
    }
    if (update.webhookId !== undefined) {
        target.webhookId = update.webhookId;
    }
    if (update.pipelineVariables !== undefined) {
        target.pipelineVariables = update.pipelineVariables;
    }
    if (update?.status === Veracode_1.Status.Failed) {
        const existingMessage = target.statusMessage || '';
        const newMessage = update.statusMessage || '';
        if (existingMessage != newMessage && !existingMessage.includes(newMessage))
            target.statusMessage = [existingMessage, newMessage].filter(Boolean).join(' | ');
    }
};
exports.mergeStatus = mergeStatus;
const mapGroupToEntity = (group, installationId, veracodeOrganizationId) => {
    const entity = new group_entity_1.Group();
    entity.groupId = group.groupId;
    entity.name = group.name;
    entity.path = group.path;
    entity.installationStatus = group.status;
    entity.webUrl = group.webUrl ?? '';
    entity.visibility = group.visibility ?? '';
    entity.wikiAccessLevel = group.wikiAccessLevel ?? '';
    entity.projectCreationLevel = group.projectCreationLevel ?? '';
    entity.organizationId = group.organizationId ?? 0;
    entity.statusMessage = group.statusMessage ?? '';
    entity.veracodeProjectId = group.veracodeProjectId;
    entity.webhookId = group.webhookId;
    entity.installationId = installationId;
    entity.veracodeOrganizationId = veracodeOrganizationId;
    return entity;
};
exports.mapGroupToEntity = mapGroupToEntity;
const mergeGroups = (groupRequest, groupApi) => {
    const array2Map = new Map(groupApi.map(group => [group.groupId, group]));
    return groupRequest.map(group => {
        const updatedGroup = array2Map.get(group.groupId);
        return updatedGroup ? { ...group, ...updatedGroup } : group;
    });
};
exports.mergeGroups = mergeGroups;
function calculateAuthorizationHeader(params) {
    const { authorizationScheme } = (0, config_1.appConfig)();
    const uriString = params.url;
    const data = `id=${params.id}&host=${params.host}&url=${uriString}&method=${params.method}`;
    const dateStamp = Date.now().toString();
    const nonceBytes = newNonce();
    const dataSignature = calulateDataSignature(params.key, nonceBytes, dateStamp, data);
    const authorizationParam = `id=${params.id},ts=${dateStamp},nonce=${toHexBinary(nonceBytes)},sig=${dataSignature}`;
    const header = authorizationScheme + " " + authorizationParam;
    return header;
}
function newNonce() {
    const { nonceSize } = (0, config_1.appConfig)();
    return crypto.randomBytes(Number(nonceSize)).toString("hex").toUpperCase();
}
function calulateDataSignature(apiKeyBytes, nonceBytes, dateStamp, data) {
    const { requestVersion } = (0, config_1.appConfig)();
    const kNonce = computeHashHex(nonceBytes, apiKeyBytes);
    const kDate = computeHashHex(dateStamp, kNonce);
    const kSig = computeHashHex(requestVersion, kDate);
    const kFinal = computeHashHex(data, kSig);
    return kFinal;
}
function computeHashHex(message, key_hex) {
    const key_bits = sjcl_1.default.codec.hex.toBits(key_hex);
    const hmac_bits = new sjcl_1.default.misc.hmac(key_bits, sjcl_1.default.hash.sha256).mac(message);
    const hmac = sjcl_1.default.codec.hex.fromBits(hmac_bits);
    return hmac;
}
function toHexBinary(input) {
    return sjcl_1.default.codec.hex.fromBits(sjcl_1.default.codec.utf8String.toBits(input));
}
const preparePipelineVarFromVeracodeSecrets = (veracodeSecrets, region) => {
    const pipelineVariables = Object.entries(veracodeSecrets)
        .filter(([_, value]) => !!value)
        .map(([key, value]) => ({ key, value }));
    if (pipelineVariables.some(item => item.key === "VERACODE_AGENT_TOKEN")) {
        const { veracodeScanConfig } = (0, config_1.appConfig)();
        const scaAgentUrlMap = {
            [Veracode_1.Region.EU]: veracodeScanConfig.scaAgentEuUrl,
            [Veracode_1.Region.US]: veracodeScanConfig.scaAgentUsUrl,
            [Veracode_1.Region.COM]: veracodeScanConfig.scaAgentCommercialUrl,
        };
        const scanAgenUrl = scaAgentUrlMap[region] || veracodeScanConfig.scaAgentCommercialUrl;
        pipelineVariables.push({ key: "VERACODE_SRCCLR_URL", value: scanAgenUrl });
    }
    return pipelineVariables;
};
exports.preparePipelineVarFromVeracodeSecrets = preparePipelineVarFromVeracodeSecrets;
async function isHostExists(hostname) {
    try {
        const { address } = await promises_1.default.lookup(hostname);
        const result = await isHostReachable(hostname, address, 443);
        logging_1.logger.info(`Host ${hostname} exists.`);
        return result;
    }
    catch (error) {
        const message = `Error resolving hostname ${hostname}: ${error}`;
        logging_1.logger.error(message);
        return { status: axios_1.HttpStatusCode.NotFound, isHostExists: false, message }; //Return consistent structure
    }
}
async function isHostReachable(hostName, address, port) {
    return new Promise((resolve) => {
        const socket = net_1.default.connect(port, address);
        socket.on("connect", () => {
            socket.end();
            const message = `${hostName} is reachable on port ${port}.`;
            resolve({ status: axios_1.HttpStatusCode.Ok, isHostExists: true, message });
        });
        socket.on("error", () => {
            socket.destroy();
            const message = `${hostName} is not reachable. Inbound requests may be blocked.`;
            resolve({ status: axios_1.HttpStatusCode.NotFound, isHostExists: false, message });
        });
        socket.setTimeout((0, config_1.appConfig)().socketTimeOutForNsLookup, () => {
            socket.destroy();
            const message = `Timeout while checking ${hostName}. Please try again.`;
            resolve({ status: axios_1.HttpStatusCode.ServiceUnavailable, isHostExists: false, message });
        });
    });
}
const pushRepo = async (hostName, privateToken, namespacePath) => {
    const { veracodeSourceProjectName, excludeFromUpdate, veracodeProjectName, geImportUrl } = (0, config_1.appConfig)();
    const VERACODE_ORG_DIR = node_path_1.default.join(__dirname, `veracode-repo`);
    const uniqueDirName = `${veracodeSourceProjectName}-${namespacePath}-${Date.now()}`;
    const TARGET_DIR = node_path_1.default.resolve(__dirname, uniqueDirName);
    let targetRepo = `https://oauth2:${privateToken}@${hostName}/${namespacePath}/${veracodeProjectName}.git`;
    let response = {
        groupName: namespacePath,
        status: 200,
        message: `${veracodeProjectName} project successfully pushed under the ${namespacePath}`
    };
    try {
        const git = (0, simple_git_1.simpleGit)();
        /* Clone or reuse template repo **/
        if (fs.existsSync(VERACODE_ORG_DIR)) {
            logging_1.logger.info(`Host - ${hostName}, Reusing ${veracodeSourceProjectName} repo at ${VERACODE_ORG_DIR}, pulling latest changes...`);
            const templateGit = (0, simple_git_1.simpleGit)(VERACODE_ORG_DIR);
            await templateGit.fetch();
            await templateGit.reset(["--hard", "origin/main"]);
        }
        else {
            logging_1.logger.info(`Host - ${hostName}, Cloning ${veracodeSourceProjectName} repo into ${VERACODE_ORG_DIR}`);
            await git.clone(geImportUrl, VERACODE_ORG_DIR, ["--depth=1"]);
        }
        // Clone the target repo
        logging_1.logger.info(`Cloning target repo from ${namespacePath} group for host ${hostName} into ${TARGET_DIR}`);
        await git.clone(targetRepo, TARGET_DIR);
        const repoGit = (0, simple_git_1.simpleGit)(TARGET_DIR);
        await repoGit.addConfig("user.name", "veracode");
        await repoGit.addConfig("user.email", "support@veracode.com");
        // Clean target repo
        const files = await fs.readdir(TARGET_DIR);
        await Promise.all(files
            .filter((file) => !excludeFromUpdate.includes(file))
            .map((file) => fs.remove(node_path_1.default.join(TARGET_DIR, file))));
        // Copy files from template (parallel, always overwrite to propagate updates)
        const templateFiles = await fs.readdir(VERACODE_ORG_DIR);
        await Promise.all(templateFiles
            .filter((file) => file !== ".git") // skip .git
            .map(async (file) => {
            const srcPath = node_path_1.default.join(VERACODE_ORG_DIR, file);
            const destPath = node_path_1.default.join(TARGET_DIR, file);
            await fs.copy(srcPath, destPath, { overwrite: true });
            logging_1.logger.info(`Synced ${file} from template to ${veracodeProjectName} for ${namespacePath} group of ${hostName} host.`);
        }));
        // Ensure branch "main" exists
        const branches = await repoGit.branch();
        if (!branches.all.includes("main")) {
            await repoGit.checkoutLocalBranch("main");
        }
        else {
            await repoGit.checkout("main");
        }
        // Commit + push
        await repoGit.add(".");
        await repoGit.commit("Sync workflow files");
        await repoGit.push("origin", "main");
        logging_1.logger.info(`Repo updated and pushed to ${namespacePath} for the hostName ${hostName}`);
    }
    catch (error) {
        if (error instanceof Error) {
            if (error.message.includes('403')) {
                response.status = 403;
                response.message = `Permission denied while pushing ${veracodeProjectName} to ${namespacePath}. Please check access rights.`;
            }
            else if (error.message.includes('404')) {
                response.status = 404;
                response.message = `Repository not found at ${targetRepo}. Please check the repository URL.`;
            }
            else {
                response.status = 500;
                response.message = `An unknown error occurred while pushing ${veracodeProjectName} project under ${namespacePath} :  ${error.message}`;
            }
        }
        else {
            response.status = 500;
            response.message = `An unknown error occurred while pushing ${veracodeProjectName} project under ${namespacePath}.`;
        }
        (0, logging_1.default)('warn', `${response.message} for ${hostName}`);
    }
    finally {
        try {
            await fs.rm(TARGET_DIR, { recursive: true, force: true });
            logging_1.logger.info(`Host - ${hostName}, Cleaned up ${TARGET_DIR} for ${namespacePath} group.`);
        }
        catch (cleanupError) {
            logging_1.logger.warn(`Host - ${hostName}, Cleanup failed for ${TARGET_DIR} for ${namespacePath} group.`, cleanupError);
        }
    }
    return response;
};
exports.pushRepo = pushRepo;

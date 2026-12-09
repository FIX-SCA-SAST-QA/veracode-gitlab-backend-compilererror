import * as yaml from 'js-yaml';
import { uniq } from 'lodash';
import { appConfig } from "../config/config";
import { Group as GroupEntity } from '../entities/group.entity';
import { AuthorizationHeaderParams, EventInfo, Group as GroupInterface, HostReachableResult, PipelineVariable, Region, Status, VeracodeScans, VeracodeSecrets } from "../model/Veracode";
import logMessage, { logger } from './logging';
import { get } from './restUtils';
import sjcl from 'sjcl';
import * as crypto from 'crypto';
import  dns  from "dns/promises";
import net from "net";
import { HttpStatusCode } from 'axios';
import {simpleGit, SimpleGit} from "simple-git";
import path from "node:path";
import * as fs from 'fs-extra';

export function extractBranchNamePrefix(ref: string): string | null {
    if (ref) {
        if (ref.startsWith('refs/heads/')) {
            return ref.replace('refs/heads/', '');
        } else if (ref.startsWith('refs/tags/')) {
            return ref.replace('refs/tags/', '');
        } else if (ref.startsWith('refs/pull/')) {
            const match = ref.match(/^refs\/pull\/(\d+)\/(merge|head)$/);
            return match ? `PR-${match[1]}` : null;
        } else if (ref.startsWith('refs/remotes/')) {
            const parts = ref.split('/');
            return parts.slice(3).join('/');
        }
    }
    return null;
}

export function getBaseUrl(fullUrl: string): string {
    const urlObject = new URL(fullUrl);
    const baseUrl = `${urlObject.protocol}//${urlObject.hostname}`;
    return baseUrl;
}

export function getHostName(baseUrl: string): string {
    const url = new URL(baseUrl);
    const hostname = url.hostname;
    return hostname;
}

export function commonVeracodeScan(veracodeConfig: any, scanType: any, isPipelineScanExist: any, defaultRunner: string, debug: string): VeracodeScans[] {
    const veracodeScans: VeracodeScans[] = [];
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

export function getScanConfig(veracodeConfig: any, scanType: any) {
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

export function onDemandScanTrigger({ veracodeConfig, scanType, defaultBranch, targetBranch, action, defaultRunner, debug }: any): VeracodeScans[] {
    const veracodeAction = action == 'open' || action == 'create' ? 'opened' : action == 'update' ? 'synchronize' : action == 'reopen' ? 'reopened' : action;
    let veracodeScans: VeracodeScans[] = [];
    let commonVeracodeScans: VeracodeScans[] = [];
    let isPipelineScanExist = false;
    if (['opened', 'synchronize', 'reopened'].includes(veracodeAction!)) {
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

export async function scansToTrigger(veracodeConfig: any, eventInfo: EventInfo): Promise<VeracodeScans[]> {
    const { sourceBranch, targetBranch, eventName, defaultBranch, action } = eventInfo;
    const veracodeAction = action == 'open' ? 'opened' : action == 'update' ? 'synchronize' : action == 'reopen' ? 'reopened' : action;
    let veracodeScans: VeracodeScans[] = [];
    let isPipelineScanExist = false;
    const defaultRunner = veracodeConfig?.default?.runs_on ?? appConfig().defaultRunner;
    const debug = veracodeConfig?.debug ?? appConfig().defaultDebugValue;
    for (const scanType of Object.keys(veracodeConfig)) {
        if (scanType === 'default') continue;
        if (scanType.includes('static') && veracodeConfig[scanType].analysis_on_platform) {

            // Update defaultBranch if analysis_branch is 'default_branch'
            let analysisBranch = veracodeConfig[scanType].analysis_branch;
            if (analysisBranch === 'default_branch') {
                analysisBranch = defaultBranch;
            }

            const scanConfig = getScanConfig(veracodeConfig, scanType);
            if (eventInfo.totalCommitsCount == 1 && eventName === appConfig().pushEventName && (analysisBranch === sourceBranch || sourceBranch == defaultBranch)) {
                veracodeScans.push({ executePolicyScan: true, defaultRunner, debug, ...scanConfig });
            }

            if (eventName === appConfig().pullRequestEventName && (analysisBranch === targetBranch || targetBranch == defaultBranch)) {
                if (['merge'].includes(veracodeAction!)) {
                    veracodeScans.push({ executeRemoveSandboxScan: true, defaultRunner, debug, profileName: veracodeConfig[scanType].profile, });
                    veracodeScans.push({ executePolicyScan: true, defaultRunner, debug, ...scanConfig });
                } else if (['opened', 'synchronize', 'reopened'].includes(veracodeAction!)) {
                    veracodeScans.push({ executeSandboxScan: true, defaultRunner, debug, ...scanConfig });
                    veracodeScans.push({ executePipelineScan: true, defaultRunner, debug, ...scanConfig });
                    isPipelineScanExist = true;
                }
            }
        }

        if (!shouldRunScanType(eventName, sourceBranch, defaultBranch!, veracodeConfig[scanType], veracodeAction!, targetBranch!)) {
            continue;
        }
        const commonVeracodeScans = commonVeracodeScan(veracodeConfig, scanType, isPipelineScanExist, defaultRunner, debug)
        veracodeScans = [...veracodeScans, ...commonVeracodeScans];
    }
    const sandboxScanIndex = veracodeScans.findIndex(item => item.executeSandboxScan !== undefined);
    if (sandboxScanIndex !== -1) {
        const [sandboxScanElement] = veracodeScans.splice(sandboxScanIndex, 1);
        veracodeScans.push(sandboxScanElement);
    }
    return veracodeScans;
}

export function shouldRunScanType(eventName: string, sourceBranch: string, defaultBranch: string, veracodeScanConfig: any, veracodeAction: string, targetBranch: string) {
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
    if (eventName === appConfig().pushEventName && veracodeScanConfig?.push?.trigger) {
        return shouldRunForBranch(sourceBranch, veracodeScanConfig.push);
    }
    if (eventName === appConfig().pullRequestEventName && veracodeScanConfig?.pull_request?.trigger && veracodeScanConfig?.pull_request?.action?.includes(veracodeAction)) {
        return shouldRunForTargetBranch(targetBranch, veracodeScanConfig.pull_request.target_branch);
    }
    return false;
}

export function shouldRunForBranch(branch: string, config: any): boolean {
    const toRegex = (pattern: string) => new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
  
    const branchesToRun = config?.branches_to_run || [];
    const branchesToExclude = config?.branches_to_exclude || [];
  
    // Check if branch matches any pattern in branches_to_run
    const isIncludeMatch = branchesToRun.some((pattern: string) => toRegex(pattern).test(branch));
  
    // If branch doesn't match any include pattern, return false
    if (!isIncludeMatch) return false;
  
    // Handle case where branches_to_exclude is ['*'] but branch matches a specific include pattern
    const hasUniversalExclude = branchesToExclude.includes('*');
    if (hasUniversalExclude && isIncludeMatch) return true;
  
    // Check if branch matches any pattern in branches_to_exclude
    const isExcludeMatch = branchesToExclude.some((pattern: string) => toRegex(pattern).test(branch));
  
    // If it's excluded, return false, otherwise true
    return !isExcludeMatch;
  }

export function shouldRunForTargetBranch(targetBranch: string, pullRequestTargetBranches: string[] | null) {
    if (!pullRequestTargetBranches) {
        return false;
    }
    return pullRequestTargetBranches.some(branchToRun => {
        const regex = new RegExp('^' + branchToRun.replace(/\*/g, '.*') + '$');
        return regex.test(targetBranch);
    });
}

export const readFile = async (hostName: string, fileName: string, accessToken: string, projectId: string, branch: string) => {
    try {
        const response: any = await get(`${hostName}/api/v4/projects/${projectId}/repository/files/${fileName}/raw?ref=${branch}`, { Authorization: `Bearer ${accessToken}` });
        const yamlContent: any = yaml.load(response);
        const jsonString: string = JSON.stringify(yamlContent, null, 2);
        return JSON.parse(jsonString);
    } catch (error) {
        logMessage('warn', `Error while reading ${fileName} from project Id ${projectId} for ${hostName} host`);
        return null;
    }
}

export async function shouldRunForRepository(hostName: string, fileName: string, accessToken: string, projectId: string, branch: string, repositoryName: string): Promise<boolean> {
    try {
        const repoGroupConfig: any = await readFile(hostName, fileName, accessToken, projectId, branch);
        logMessage('info', `Validating if ${repositoryName} repo config is available in ${fileName} file or not for ${hostName} host : ${JSON.stringify(repoGroupConfig)}`);

        const { include_repos: includeRepos = [], exclude_repos: excludeRepos = [] } = repoGroupConfig || {};
        const repoName = repositoryName.split("/").pop() || "";

        const matchesPattern = (pattern: string, value: string): boolean => {
            if (!pattern || pattern === "/") return false;
            const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
            return regex.test(value);
        };

        const isExplicitlyIncluded = includeRepos?.some((pattern: string) =>
            matchesPattern(pattern, repositoryName) || matchesPattern(pattern, repoName)
        );

        const isExplicitlyExcluded = excludeRepos?.some((pattern: string) =>
            matchesPattern(pattern, repositoryName) || matchesPattern(pattern, repoName)
        );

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

    } catch (error) {
        logMessage('error', `Error while validating if ${repositoryName} repo config is available in ${fileName} file or not for ${hostName} host :`, error);
        return false;
    }
}

export function shouldRunScanTypeForUserCommand(veracodeScanConfig: any, context: any) {
    let veracodeScans: { scanType: string; branch: string; sha: string; }[] = [];
    let userCommands: string[] = [];
    if (context.event_type == 'issue') {
        userCommands = userCommands.concat(context.object_attributes?.title.split(','));
        if (context.object_attributes?.description) {
            userCommands = uniq(userCommands.concat(context.object_attributes?.description.split(',')));
        }
    } else if (context.event_type == 'note' && context.object_attributes?.noteable_type == appConfig().noteAbleType) {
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
            }
            veracodeScans.push(scanDetails)
        }
    });
    return veracodeScans;
}

export function getUniqueCommands(commands: any[]) {
    let uniqueCommands: any[] = [];
    commands.forEach(command => {
        const trimmedCommand = command.trim();
        if (trimmedCommand && !uniqueCommands.includes(trimmedCommand)) {
            uniqueCommands.push(trimmedCommand);
        }
    });
    return uniqueCommands;
}

export function getCommandDetails(issueDetails: string) {
    const regex = /\[branch:([^\]]+)\]/;
    const outputArray = issueDetails.split(regex).filter(Boolean);
    const command = outputArray[0].trim();
    const branch = (outputArray[1] ? outputArray[1].trim() : outputArray[1]) ?? 'default_branch';
    return { command, branch }
}

export function shouldRunScanTypeForIssue(veracodeScanConfig: { issues: { trigger: boolean; commands: any; }; }, userComamnd: string) {
    if (veracodeScanConfig?.issues?.trigger === true) {
        for (const command of veracodeScanConfig.issues?.commands)
            if (userComamnd === command) {
                return true;
            }
    }
    // if issue not exist, or issue trigger is not set to true, or none of the attributes match, return false
    return false;
}

export function deleteKeyFromGlobalConfig(veracodeGlobalConfig: any) {
    delete veracodeGlobalConfig?.veracode_static_scan?.profile;
  }

export function isValidValue(param: any) {
    return param !== undefined && param !== null && param !== '';
}

export const mergeStatus = (target: GroupInterface, update: GroupInterface) => {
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

    if (update?.status === Status.Failed) {
        const existingMessage = target.statusMessage || '';
        const newMessage = update.statusMessage || '';
        if (existingMessage != newMessage && !existingMessage.includes(newMessage)) target.statusMessage = [existingMessage, newMessage].filter(Boolean).join(' | ');
    }
};

export const mapGroupToEntity = (
    group: GroupInterface,
    installationId: string,
    veracodeOrganizationId: string
): GroupEntity => {
    const entity = new GroupEntity();

    entity.groupId = group.groupId;
    entity.name = group.name;
    entity.path = group.path;
    entity.installationStatus = group.status!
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

export const mergeGroups = (groupRequest: GroupInterface[], groupApi: GroupInterface[]): GroupInterface[] => {
    const array2Map = new Map<number, GroupInterface>(
      groupApi.map(group => [group.groupId, group])
    );
  
    return groupRequest.map(group => {
      const updatedGroup = array2Map.get(group.groupId);
      return updatedGroup ? { ...group, ...updatedGroup } : group;
    });
  };

  export function calculateAuthorizationHeader(params: AuthorizationHeaderParams): string {
    const { authorizationScheme } = appConfig();
    const uriString = params.url;
    const data = `id=${params.id}&host=${params.host}&url=${uriString}&method=${params.method}`;
    const dateStamp = Date.now().toString();
    const nonceBytes = newNonce();
    const dataSignature = calulateDataSignature(params.key, nonceBytes, dateStamp, data);
    const authorizationParam = `id=${params.id},ts=${dateStamp},nonce=${toHexBinary(nonceBytes)},sig=${dataSignature}`;
    const header = authorizationScheme + " " + authorizationParam;
    return header;
}

export function newNonce(): string {
    const { nonceSize } = appConfig();
    return crypto.randomBytes(Number(nonceSize)).toString("hex").toUpperCase();
}

export function calulateDataSignature(apiKeyBytes: string, nonceBytes: string, dateStamp: string, data: string): string {
    const { requestVersion } = appConfig();
    const kNonce = computeHashHex(nonceBytes, apiKeyBytes);
    const kDate = computeHashHex(dateStamp, kNonce);
    const kSig = computeHashHex(requestVersion, kDate);
    const kFinal = computeHashHex(data, kSig);
    return kFinal;
}

export function computeHashHex(message: string, key_hex: string): string {
    const key_bits = sjcl.codec.hex.toBits(key_hex);
    const hmac_bits = new sjcl.misc.hmac(key_bits, sjcl.hash.sha256).mac(message);
    const hmac = sjcl.codec.hex.fromBits(hmac_bits);
    return hmac;
}

export function toHexBinary(input: string): string {
    return sjcl.codec.hex.fromBits(sjcl.codec.utf8String.toBits(input));
}

export const preparePipelineVarFromVeracodeSecrets = (veracodeSecrets: VeracodeSecrets, region: Region): PipelineVariable[] => {
    const pipelineVariables: PipelineVariable[] = Object.entries(veracodeSecrets)
        .filter(([_, value]) => !!value)
        .map(([key, value]) => ({ key, value }));

    if (pipelineVariables.some(item => item.key === "VERACODE_AGENT_TOKEN")) {
        const { veracodeScanConfig } = appConfig();
        const scaAgentUrlMap: Record<Region, string> = {
            [Region.EU]: veracodeScanConfig.scaAgentEuUrl,
            [Region.US]: veracodeScanConfig.scaAgentUsUrl,
            [Region.COM]: veracodeScanConfig.scaAgentCommercialUrl,
        };
        const scanAgenUrl = scaAgentUrlMap[region] || veracodeScanConfig.scaAgentCommercialUrl;
        pipelineVariables.push({ key: "VERACODE_SRCCLR_URL", value: scanAgenUrl });
    }
    return pipelineVariables;
}

export async function isHostExists(hostname: string): Promise<HostReachableResult> {
    try {
        const { address } = await dns.lookup(hostname);
        const result = await isHostReachable(hostname, address, 443);
        logger.info(`Host ${JSON.stringify(hostname)} exists.`);
        return result;
    } catch (error) {
        const message = `Error resolving hostname ${JSON.stringify(hostname)}: ${JSON.stringify(error)}`;
        logger.error(message);
        return { status:HttpStatusCode.NotFound, isHostExists: false, message };  //Return consistent structure
    }    
}

export async function isHostReachable(hostName: string, address: string, port: number): Promise<HostReachableResult> {
    return new Promise((resolve) => {
        const socket = net.connect(port, address);

        socket.on("connect", () => {
            socket.end();
            const message = `${hostName} is reachable on port ${port}.`;
            resolve({ status:HttpStatusCode.Ok,isHostExists: true, message });
        });

        socket.on("error", () => {
            socket.destroy();
            const message = `${hostName} is not reachable. Inbound requests may be blocked.`;
            resolve({ status:HttpStatusCode.NotFound, isHostExists: false, message });
        });

        socket.setTimeout(appConfig().socketTimeOutForNsLookup, () => {
            socket.destroy();
            const message = `Timeout while checking ${hostName}. Please try again.`;
            resolve({ status: HttpStatusCode.ServiceUnavailable,isHostExists: false, message });
        });
    });
}

export const pushRepo = async (hostName: string, privateToken: string, namespacePath: string | undefined): Promise<any> => {
    const {veracodeSourceProjectName, excludeFromUpdate, veracodeProjectName, geImportUrl} = appConfig();

    const VERACODE_ORG_DIR = path.join(__dirname, `veracode-repo`);
    const uniqueDirName = `${veracodeSourceProjectName}-${namespacePath}-${Date.now()}`;
    const TARGET_DIR = path.resolve(__dirname, uniqueDirName);
    let targetRepo = `https://oauth2:${privateToken}@${hostName}/${namespacePath}/${veracodeProjectName}.git`;

    let response = {
        groupName: namespacePath,
        status: 200,
        message: `${veracodeProjectName} project successfully pushed under the ${namespacePath}`
    };

    try {
        const git: SimpleGit = simpleGit();

        /* Clone or reuse template repo **/
        if (fs.existsSync(VERACODE_ORG_DIR)) {
            logger.info(`Host - ${JSON.stringify(hostName)}, Reusing ${JSON.stringify(veracodeSourceProjectName)} repo at ${JSON.stringify(VERACODE_ORG_DIR)}, pulling latest changes...`);
            const templateGit = simpleGit(VERACODE_ORG_DIR);
            await templateGit.fetch();
            await templateGit.reset(["--hard", "origin/main"]);
        } else {
            logger.info(`Host - ${JSON.stringify(hostName)}, Cloning ${JSON.stringify(veracodeSourceProjectName)} repo into ${JSON.stringify(VERACODE_ORG_DIR)}`);
            await git.clone(geImportUrl, VERACODE_ORG_DIR, ["--depth=1"]);
        }

        // Clone the target repo
        logger.info(`Cloning target repo from ${JSON.stringify(namespacePath)} group for host ${JSON.stringify(hostName)} into ${JSON.stringify(TARGET_DIR)}`);
        await git.clone(targetRepo, TARGET_DIR);
        const repoGit = simpleGit(TARGET_DIR);

        await repoGit.addConfig("user.name", "veracode");
        await repoGit.addConfig("user.email", "support@veracode.com");

        // Clean target repo
        const files = await fs.readdir(TARGET_DIR);
        await Promise.all(
            files
                .filter((file: any) => !excludeFromUpdate.includes(file))
                .map((file: string) => fs.remove(path.join(TARGET_DIR, file)))
        );

        // Copy files from template (parallel, always overwrite to propagate updates)
        const templateFiles = await fs.readdir(VERACODE_ORG_DIR);

        await Promise.all(
            templateFiles
                .filter((file) => file !== ".git") // skip .git
                .map(async (file) => {
                    const srcPath = path.join(VERACODE_ORG_DIR, file);
                    const destPath = path.join(TARGET_DIR, file);

                    await fs.copy(srcPath, destPath, {overwrite: true});
                    logger.info(`Synced ${JSON.stringify(file)} from template to ${JSON.stringify(veracodeProjectName)} for ${JSON.stringify(namespacePath)} group of ${JSON.stringify(hostName)} host.`);
                })
        );

        // Ensure branch "main" exists
        const branches = await repoGit.branch();
        if (!branches.all.includes("main")) {
            await repoGit.checkoutLocalBranch("main");
        } else {
            await repoGit.checkout("main");
        }

        // Commit + push
        await repoGit.add(".");
        await repoGit.commit("Sync workflow files");

        await repoGit.push("origin", "main");
        logger.info(`Repo updated and pushed to ${JSON.stringify(namespacePath)} for the hostName ${JSON.stringify(hostName)}`);

    } catch (error) {
        if (error instanceof Error) {
            if (error.message.includes('403')) {
                response.status = 403;
                response.message = `Permission denied while pushing ${veracodeProjectName} to ${namespacePath}. Please check access rights.`;
            } else if (error.message.includes('404')) {
                response.status = 404;
                response.message = `Repository not found at ${targetRepo}. Please check the repository URL.`;
            } else {
                response.status = 500;
                response.message = `An unknown error occurred while pushing ${veracodeProjectName} project under ${namespacePath} :  ${error.message}`;
            }
        } else {
            response.status = 500;
            response.message = `An unknown error occurred while pushing ${veracodeProjectName} project under ${namespacePath}.`;
        }
        logMessage('warn', `${response.message} for ${hostName}`);
    } finally {
        try {
            await fs.rm(TARGET_DIR, {recursive: true, force: true});
            logger.info(`Host - ${JSON.stringify(hostName)}, Cleaned up ${JSON.stringify(TARGET_DIR)} for ${JSON.stringify(namespacePath)} group.`);
        } catch (cleanupError) {
            logger.warn(`Host - ${JSON.stringify(hostName)}, Cleanup failed for ${JSON.stringify(TARGET_DIR)} for ${JSON.stringify(namespacePath)} group.`, JSON.stringify(cleanupError))
        }
    }

    return response;
}
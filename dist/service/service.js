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
exports.getHostByVeracodeOrgId = exports.validateVeracodeCredential = exports.getShaFromCacheOrApi = exports.getValidVeracodeScanComand = exports.getShaByBranch = exports.triggerPipeline = exports.verifyConfig = exports.veracodeScan = exports.onDemandveracodeScan = exports.updateWebhookHeaderOnGroups = exports.updatePipelineVariableOnProject = exports.updateVeracodeSetup = exports.executeUpdateCredentials = exports.deleteWebhookFromGroups = exports.deleteVeracodeProject = exports.executeUninstallation = exports.getGroups = exports.getGroupsByFlag = exports.createWebhookOnGroups = exports.setPipelineVariableOnProject = exports.createAndImportProject = exports.createAndPushProjectForGE = exports.executeVeracodeSetup = exports.executeInstallation = exports.fetchGitlabUserByToken = void 0;
exports.checkHostExists = checkHostExists;
const axios_1 = require("axios");
const lodash_1 = require("lodash");
const config_1 = require("../config/config");
const user_entity_1 = require("../entities/user.entity");
const Veracode_1 = require("../model/Veracode");
const logging_1 = __importStar(require("../utils/logging"));
const restUtils_1 = require("../utils/restUtils");
const util_1 = require("../utils/util");
const databaseService_1 = require("./databaseService");
const apiServices_1 = require("./apiServices");
const veracodeService_1 = require("./veracodeService");
const veracodeUsers_1 = require("./veracodeUsers");
const host_entity_1 = require("../entities/host.entity");
const fetchGitlabUserByToken = async (hostName, privateToken) => {
    const userResponse = { username: null };
    try {
        const response = await (0, apiServices_1.fetchGitlabUser)(hostName, privateToken);
        const { status, data } = response;
        userResponse.status = status;
        if (status === 200) {
            userResponse.username = data?.username;
            logging_1.logger.info(`GitLab user fetched successfully: ${data?.username} for analytics_host: ${hostName}`);
        }
        else {
            userResponse.status = status;
            const responseStr = JSON.stringify(response);
            let message = data?.error_description ?? data?.message ?? 'Unknown error';
            if (status === 401) {
                message = 'Invalid Personal Access Token';
            }
            else if (status === 403) {
                message = 'Please provide a Personal Access Token with scope: api';
            }
            userResponse.statusMessage = message;
            logging_1.logger.error(`GitLab user fetch failed with status ${status} for analytics_host: ${hostName}. Message: ${message}. Response: ${responseStr}`);
        }
    }
    catch (error) {
        logging_1.logger.error(`Exception occurred while fetching GitLab user for analytics_host: ${hostName}: ${error}`);
    }
    return userResponse;
};
exports.fetchGitlabUserByToken = fetchGitlabUserByToken;
const executeInstallation = async (hostName, installRequest, userName, veracodeOrganizationId, veracodeUserId) => {
    const installationResponse = { data: [], status: 200 };
    // Step 1: Store user details in the database
    const user = new user_entity_1.User();
    user.userId = veracodeUserId;
    user.region = installRequest.region;
    user.scmUrl = hostName;
    user.veracodeOrganizationId = veracodeOrganizationId;
    user.installationStatus = Veracode_1.Status.InProgress;
    //If host name is other than cloud then we are storing the host details in the database and mapped installationId to all other entities(User and Group).
    if (hostName !== (0, config_1.appConfig)().gitlabHost) {
        const host = new host_entity_1.Host();
        host.name = hostName;
        host.veracodeOrganizationId = veracodeOrganizationId;
        host.region = installRequest.region;
        host.apiUrl = `https://${hostName}/${(0, config_1.appConfig)().apiVersion}`;
        const hostDataResponse = await (0, databaseService_1.upsertHost)(host);
        if (typeof hostDataResponse === "string") {
            installationResponse.status = 400;
            installationResponse.statusMessage = hostDataResponse;
            return installationResponse;
        }
        user.installationId = hostDataResponse.installationId;
        user.host = hostDataResponse;
    }
    const userDataResponse = await (0, databaseService_1.upsertUserData)(user);
    if (typeof userDataResponse === "string") {
        installationResponse.status = 400;
        installationResponse.statusMessage = userDataResponse;
        return installationResponse;
    }
    const installationId = userDataResponse.installationId;
    const page = installRequest.page || 1;
    const perPage = installRequest.perPage || 100;
    // Step 2: Fetch all accessible GitLab groups and enrich installRequest groups with missing fields
    const allGroupResponse = await (0, exports.getGroups)(hostName, installRequest.privateToken, userName, page, perPage);
    if (allGroupResponse.data?.length === 0) {
        return allGroupResponse;
    }
    installRequest.groups = (0, util_1.mergeGroups)(installRequest.groups, allGroupResponse.data);
    // Step 3: Prepare pipeline variables from Veracode secrets
    const pipelineVariables = (0, util_1.preparePipelineVarFromVeracodeSecrets)(installRequest.veracodeSecrets, installRequest.region);
    installRequest.groups.forEach(group => {
        group.pipelineVariables = pipelineVariables;
    });
    // Step 4: Trigger Veracode setup (project creation, pipeline variables, and webhooks)
    const veracodeSetupGroupsStatus = await (0, exports.executeVeracodeSetup)(hostName, installRequest.privateToken, installRequest.groups, userName, installationId);
    user.installationStatus =
        veracodeSetupGroupsStatus.status === axios_1.HttpStatusCode.Ok
            ? Veracode_1.Status.Success
            : Veracode_1.Status.Failed;
    // Step 5: Persist group details in the database
    const groupsEntity = veracodeSetupGroupsStatus.data?.map(group => {
        let groupEntity = (0, util_1.mapGroupToEntity)(group, installationId, veracodeOrganizationId);
        groupEntity.user = userDataResponse;
        if (user.host)
            groupEntity.host = user.host;
        return groupEntity;
    }) || [];
    await (0, databaseService_1.upsertGroups)(groupsEntity);
    await (0, databaseService_1.upsertUserData)(user);
    // Step 6: Trim down the response to essential fields only
    veracodeSetupGroupsStatus.data = veracodeSetupGroupsStatus.data?.map(({ groupId, name, path, status, statusMessage }) => ({
        groupId,
        name,
        path,
        status,
        statusMessage,
    })) || [];
    return veracodeSetupGroupsStatus;
};
exports.executeInstallation = executeInstallation;
const executeVeracodeSetup = async (hostName, privateToken, groups, userName, installationToken) => {
    // Step 1: Create and Import Projects
    const { gitlabHost } = (0, config_1.appConfig)();
    const createdImportResponse = hostName != gitlabHost ? await (0, exports.createAndPushProjectForGE)(hostName, privateToken, groups, userName) : await (0, exports.createAndImportProject)(hostName, privateToken, groups, userName);
    const projectImportedGroups = createdImportResponse.data;
    if (!projectImportedGroups?.length) {
        return createdImportResponse;
    }
    const successfulGroups = projectImportedGroups.filter(group => group.status === Veracode_1.Status.Success);
    if (!successfulGroups.length) {
        return createdImportResponse;
    }
    logging_1.logger.info(`${projectImportedGroups?.length} project(s) created successfully for user: ${userName}. Proceeding with pipeline variables and webhooks.`);
    const groupMap = new Map();
    projectImportedGroups?.forEach(group => groupMap.set(group.groupId, group));
    const pipelineVarGroups = projectImportedGroups?.map(g => ({ ...g }));
    const webhookGroups = projectImportedGroups?.map(g => ({ ...g }));
    // Step 2 & 3: Set pipeline variables and create webhooks in parallel
    const [pipelineResults, webhookResults] = await Promise.all([
        (0, exports.setPipelineVariableOnProject)(hostName, privateToken, pipelineVarGroups, userName),
        (0, exports.createWebhookOnGroups)(hostName, privateToken, webhookGroups, userName, installationToken),
    ]);
    pipelineResults.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup)
            (0, util_1.mergeStatus)(originalGroup, updatedGroup);
    });
    // Merge updates from webhook result
    webhookResults.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup)
            (0, util_1.mergeStatus)(originalGroup, updatedGroup);
    });
    logging_1.logger.info(`Veracode setup successfully completed for user: ${userName}`);
    return createdImportResponse;
};
exports.executeVeracodeSetup = executeVeracodeSetup;
const createAndPushProjectForGE = async (hostName, privateToken, groups, userName) => {
    const { veracodeProjectName } = (0, config_1.appConfig)();
    logging_1.logger.info(`Starting ${veracodeProjectName} project creation and import for user: ${userName} for ${hostName}`);
    const groupResponse = { data: [], status: 200 };
    const results = await Promise.allSettled(groups.map(async (group) => {
        group.status = Veracode_1.Status.InProgress;
        try {
            const response = await (0, apiServices_1.createVeracodeProject)(hostName, privateToken, group.groupId, group.path, veracodeProjectName, veracodeProjectName);
            const { status, data } = response;
            if (status === 201) {
                group.veracodeProjectId = data?.id;
                group.status = Veracode_1.Status.Success;
                logging_1.logger.info(`Project created and imported for group ${group.name} (ID: ${group.veracodeProjectId}) for user: ${userName} for ${hostName}`);
                const updateProjectRes = await (0, apiServices_1.updateVeracodeProject)(hostName, privateToken, group.path, group.veracodeProjectId, veracodeProjectName);
                if (updateProjectRes.status != 200) {
                    group.status = Veracode_1.Status.Failed;
                    group.statusMessage = `Please set the 'Developer' as minimum role to use pipeline variables.`;
                    const logMessage = updateProjectRes?.error_description ?? updateProjectRes?.message ?? 'Unknown error';
                    logging_1.logger.error(`Project update failed for group ${group.name} with status ${status} for ${hostName}. Reason: ${logMessage}`);
                }
                const pushRepoResponse = await (0, util_1.pushRepo)(hostName, privateToken, group.path);
                if (pushRepoResponse.status != 200) {
                    group.status = Veracode_1.Status.Failed;
                    group.statusMessage = pushRepoResponse.statusMessage;
                }
            }
            else if (status === 400) {
                let errorMessage = data?.message?.path ?? data?.message?.base ?? data?.message?.user ?? 'Unknown error';
                if (errorMessage?.includes("has already been taken")) {
                    /**
                     * This logic handles the scenario where a user with the Maintainer role attempts to perform the setup. In such cases,
                     * the project is created and the Veracode repository is imported, but pipeline creation and webhook setup fail.
                     * The user can then update their role to Owner and re-initiate the setup.
                     * During this retry, we retrieve the project ID of the already imported Veracode repository and complete the remaining steps.
                     */
                    const projectRes = await (0, apiServices_1.getProjectByPath)(hostName, privateToken, group.path, veracodeProjectName);
                    if (projectRes?.status == 200) {
                        group.veracodeProjectId = projectRes?.data?.id;
                        group.status = Veracode_1.Status.Success;
                        errorMessage = undefined;
                    }
                    else {
                        group.status = Veracode_1.Status.Failed;
                        errorMessage = `Installation is not done on ${group.name} group.`;
                    }
                }
                else {
                    group.status = Veracode_1.Status.Failed;
                    if (errorMessage?.includes("undefined method")) {
                        errorMessage = `Installation is not done on ${group.name} group. The Group Id for ${group.name} is missing, invalid, or unrecognized`;
                    }
                    else if (errorMessage?.includes("is not allowed to import projects")) {
                        errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                    }
                    else {
                        errorMessage = `Installation is not done on ${group.name} group.`;
                    }
                }
                group.statusMessage = errorMessage;
                logging_1.logger.error(`${group.statusMessage}. Response for ${hostName}: ${JSON.stringify(response)}`);
            }
            else {
                group.status = Veracode_1.Status.Failed;
                let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 422) {
                    errorMessage = `Installation is not done on ${group.name} group. Unable to reach the Veracode import URL or it may be invalid`;
                }
                else if (status === 401) {
                    errorMessage = 'Invalid Personal Access Token';
                }
                else if (status === 403) {
                    if (errorMessage.includes('Forbidden')) {
                        errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                    }
                    else if (errorMessage.includes('insufficient_scope')) {
                        errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                    }
                }
                group.statusMessage = errorMessage;
                logging_1.logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)} for ${hostName}`);
            }
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Exception creating project for group ${group.name} for ${hostName}: ${error instanceof Error ? error.message : String(error)}`;
            logging_1.logger.error(group.statusMessage);
        }
        return group;
    }));
    // Flatten fulfilled values or capture reasons if needed for debugging
    groupResponse.data = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logging_1.logger.info(`Completed ${veracodeProjectName} project creation process for user: ${userName}`);
    return groupResponse;
};
exports.createAndPushProjectForGE = createAndPushProjectForGE;
const createAndImportProject = async (hostName, privateToken, groups, userName) => {
    const { veracodeProjectName, importUrl, geImportUrl, gitlabHost } = (0, config_1.appConfig)();
    logging_1.logger.info(`Starting ${veracodeProjectName} project creation and import for user: ${userName}`);
    const groupResponse = { data: [], status: 200 };
    // const workflowImportUrl = hostName != gitlabHost ? geImportUrl : importUrl;
    const workflowImportUrl = importUrl;
    const results = await Promise.allSettled(groups.map(async (group) => {
        group.status = Veracode_1.Status.InProgress;
        try {
            const response = await (0, apiServices_1.createAndImportVeracodeProject)(hostName, privateToken, group.groupId, group.path, veracodeProjectName, veracodeProjectName, workflowImportUrl);
            const { status, data } = response;
            if (status === 201) {
                group.veracodeProjectId = data?.id;
                group.status = Veracode_1.Status.Success;
                logging_1.logger.info(`Project created and imported for group ${group.name} (ID: ${group.veracodeProjectId}) for user: ${userName}`);
                const updateProjectRes = await (0, apiServices_1.updateVeracodeProject)(hostName, privateToken, group.path, group.veracodeProjectId, veracodeProjectName);
                if (updateProjectRes.status != 200) {
                    group.status = Veracode_1.Status.Failed;
                    group.statusMessage = `Please set the 'Developer' as minimum role to use pipeline variables.`;
                    const logMessage = updateProjectRes?.error_description ?? updateProjectRes?.message ?? 'Unknown error';
                    logging_1.logger.error(`Project updation failed for group ${group.name} with status ${status}. Reason: ${logMessage}`);
                }
            }
            else if (status === 400) {
                let errorMessage = data?.message?.path ?? data?.message?.base ?? data?.message?.user ?? 'Unknown error';
                if (errorMessage?.includes("has already been taken")) {
                    /**
                     * This logic handles the scenario where a user with the Maintainer role attempts to perform the setup. In such cases,
                     * the project is created and the Veracode repository is imported, but pipeline creation and webhook setup fail.
                     * The user can then update their role to Owner and re-initiate the setup.
                     * During this retry, we retrieve the project ID of the already imported Veracode repository and complete the remaining steps.
                     */
                    const projectRes = await (0, apiServices_1.getProjectByPath)(hostName, privateToken, group.path, veracodeProjectName);
                    if (projectRes?.status == 200) {
                        group.veracodeProjectId = projectRes?.data?.id;
                        group.status = Veracode_1.Status.Success;
                        errorMessage = undefined;
                    }
                    else {
                        group.status = Veracode_1.Status.Failed;
                        errorMessage = `Installation is not done on ${group.name} group.`;
                    }
                }
                else {
                    group.status = Veracode_1.Status.Failed;
                    if (errorMessage?.includes("undefined method")) {
                        errorMessage = `Installation is not done on ${group.name} group. The Group Id for ${group.name} is missing, invalid, or unrecognized`;
                    }
                    else if (errorMessage?.includes("is not allowed to import projects")) {
                        errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                    }
                    else {
                        errorMessage = `Installation is not done on ${group.name} group.`;
                    }
                }
                group.statusMessage = errorMessage;
                logging_1.logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)}`);
            }
            else {
                group.status = Veracode_1.Status.Failed;
                let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 422) {
                    errorMessage = `Installation is not done on ${group.name} group. Unable to reach the Veracode import URL or it may be invalid`;
                }
                else if (status === 401) {
                    errorMessage = 'Invalid Personal Access Token';
                }
                else if (status === 403) {
                    if (errorMessage.includes('Forbidden')) {
                        errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                    }
                    else if (errorMessage.includes('insufficient_scope')) {
                        errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                    }
                }
                group.statusMessage = errorMessage;
                logging_1.logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)}`);
            }
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Exception creating project for group ${group.name}: ${error instanceof Error ? error.message : String(error)}`;
            logging_1.logger.error(group.statusMessage);
        }
        return group;
    }));
    // Flatten fulfilled values or capture reasons if needed for debugging
    groupResponse.data = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logging_1.logger.info(`Completed ${veracodeProjectName} project creation process for user: ${userName}`);
    return groupResponse;
};
exports.createAndImportProject = createAndImportProject;
const setPipelineVariableOnProject = async (hostName, privateToken, groups, userName) => {
    const { veracodeProjectName } = (0, config_1.appConfig)();
    logging_1.logger.info(`Starting pipeline variable setup for ${veracodeProjectName} projects for user: ${userName}`);
    await Promise.allSettled(groups.map(async (group) => {
        try {
            if (!group.pipelineVariables || !group.veracodeProjectId) {
                logging_1.logger.warn(`Skipping group ${group.name} for user: ${userName} - Missing pipeline variables or ${veracodeProjectName} project Id`);
                return;
            }
            group?.pipelineVariables?.map(async (pipelineVar) => {
                try {
                    const apiRes = await (0, apiServices_1.setPipelineVarOnProject)(hostName, privateToken, group.veracodeProjectId, veracodeProjectName, pipelineVar.key, pipelineVar.value);
                    const { status, data } = apiRes;
                    if (status === 201) {
                        group.status = Veracode_1.Status.Success;
                        logging_1.logger.info(`Set variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} for user: ${userName}`);
                    }
                    else if (status === 400) {
                        group.status = Veracode_1.Status.Failed;
                        let errorMessage = data?.message?.value ?? data?.message?.key ?? 'Unknown error';
                        if (errorMessage?.includes("is invalid")) {
                            errorMessage = `Installation is not done on ${group.name} group. ${pipelineVar.key} has invalid value.`;
                        }
                        else if (errorMessage?.includes("has already been taken")) {
                            group.status = Veracode_1.Status.Success;
                            logging_1.logger.warn(`Installation is not done on ${group.name} group. Variable ${pipelineVar.key} already exists.`);
                            return;
                        }
                        else {
                            errorMessage = `Installation is not done on ${group.name} group. Error while creating ${pipelineVar.key} variable`;
                        }
                        group.statusMessage = errorMessage;
                        logging_1.logger.error(`Variable ${pipelineVar.key} already exists in group ${group.name} for user: ${userName}. Response: ${JSON.stringify(apiRes)}`);
                    }
                    else {
                        group.status = Veracode_1.Status.Failed;
                        let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                        if (status === 401) {
                            errorMessage = 'Invalid Personal Access Token';
                        }
                        else if (status === 403) {
                            if (data?.error?.includes("insufficient_scope")) {
                                errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                            }
                            else if (errorMessage.includes('Forbidden')) {
                                errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                            }
                        }
                        group.statusMessage = errorMessage;
                        logging_1.logger.error(`Unexpected error while creating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for user: ${userName} : ${JSON.stringify(apiRes)}`);
                    }
                }
                catch (error) {
                    group.status = Veracode_1.Status.Failed;
                    logging_1.logger.error(`Failed to process pipeline variables for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
                }
            });
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Installation is not done on ${group.name} group.`;
            logging_1.logger.error(`Failed to process pipeline variables for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }));
    logging_1.logger.info(`Pipeline variable setup process completed for user ${userName}`);
    return groups;
};
exports.setPipelineVariableOnProject = setPipelineVariableOnProject;
const createWebhookOnGroups = async (hostName, privateToken, groups, userName, installationToken) => {
    logging_1.logger.info(`Starting webhook creation for ${groups.length} group(s) for user ${userName}.`);
    await Promise.allSettled(groups.map(async (group) => {
        try {
            if (!group.veracodeProjectId) {
                logging_1.logger.warn(`Skipping group ${group.name} for user: ${userName} - Missing project ID`);
                return;
            }
            const hookRequest = (0, config_1.webhookEvents)(privateToken, group.veracodeProjectId, installationToken);
            const response = await (0, apiServices_1.createWebhook)(hostName, privateToken, group.groupId, group.path, hookRequest);
            const { status, data } = response;
            if (response.status === 201) {
                group.webhookId = response.data?.id;
                group.status = Veracode_1.Status.Success;
                logging_1.logger.info(`Webhook successfully created for group ${group.name} for user: ${userName}.`);
            }
            else {
                group.status = Veracode_1.Status.Failed;
                let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 401) {
                    errorMessage = 'Invalid Personal Access Token';
                }
                else if (status === 403) {
                    if (errorMessage.includes('Forbidden')) {
                        errorMessage = `Installation is not done on ${group.name} group. User is not the owner`;
                    }
                    else if (errorMessage.includes('insufficient_scope')) {
                        errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                    }
                }
                group.statusMessage = errorMessage;
                logging_1.logger.error(`Unexpected error while creating webhook on ${group.name} for user: ${userName} : ${JSON.stringify(response)}`);
            }
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Installation is not done on ${group.name} group.`;
            logging_1.logger.error(`Exception while creating webhook for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }));
    logging_1.logger.info(`Webhook setup process completed for user ${userName}.`);
    return groups;
};
exports.createWebhookOnGroups = createWebhookOnGroups;
const getGroupsByFlag = async (hostName, privateToken, userName, isInstalled, veracodeOrganizationId, page, perPage, searchQuery, sort, orderBy) => {
    const response = { data: [], status: 200 };
    // Fetch all GitLab groups for the user
    const allGroupsResponse = await (0, exports.getGroups)(hostName, privateToken, userName, page, perPage, searchQuery, sort, orderBy);
    const allGroups = allGroupsResponse.data || [];
    // Early return if no GitLab groups found
    if (!allGroups.length)
        return allGroupsResponse;
    // Fetch already installed groups for the given Veracode organization
    const installedGroups = await (0, databaseService_1.fetchGroupsByVeracodeOrganizationId)(veracodeOrganizationId, Veracode_1.Status.Success);
    const installedGroupIds = new Set(installedGroups.map(g => g.groupId));
    // If nothing is installed and we're filtering installed groups, return empty
    if (!installedGroupIds.size && isInstalled)
        return response;
    // Filter groups based on the `isInstalled` flag
    response.data = allGroups
        .filter(group => isInstalled ? installedGroupIds.has(group.groupId) : !installedGroupIds.has(group.groupId))
        .map(({ groupId, name, path }) => {
        const group = { groupId, name, path };
        if (isInstalled && installedGroupIds.has(groupId)) {
            const dbGroup = installedGroups.find(g => g.groupId === groupId);
            if (dbGroup) {
                group.veracodeProjectId = dbGroup.veracodeProjectId;
                group.webhookId = dbGroup.webhookId;
            }
        }
        return group;
    });
    return response;
};
exports.getGroupsByFlag = getGroupsByFlag;
const getGroups = async (hostName, privateToken, userName, page, perPage, searchQuery, sort, orderBy) => {
    let result = {};
    let nextPage = 1;
    perPage = 20;
    const allGroups = [];
    try {
        while (nextPage) {
            logging_1.logger.info(`Fetching groups for ${nextPage} page of ${userName} user for analytics_host: ${hostName}`);
            // Check if user is a Veracode user (listed in veracode-users.json)
            // Check if veracode-rs-sa1 top-level group exists
            const { isVeracodeUser, veracodeUsers } = (0, veracodeUsers_1.checkIfVeracodeUser)(userName);
            let isValidVeracodeUser = false;
            let hasRS1Group = false;
            if (isVeracodeUser) {
                const expectedEmail = veracodeUsers[userName];
                const emailValidation = await (0, veracodeUsers_1.validateVeracodeUserEmail)(hostName, privateToken, userName, expectedEmail);
                hasRS1Group = await (0, veracodeUsers_1.checkRS1Group)(hostName, privateToken);
                isValidVeracodeUser = emailValidation.isValid && hasRS1Group;
            }
            // If isVeracodeUser is false, isValidVeracodeUser remains false (default value)
            // Veracode User check done
            const response = await (0, apiServices_1.fetchAllGroups)(hostName, privateToken, userName, nextPage, perPage, isValidVeracodeUser, searchQuery, sort, orderBy);
            const { status, data, total, nextPageNumber } = response;
            result.status = status;
            if (status !== 200) {
                const responseStr = JSON.stringify(response);
                let message = data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 401)
                    message = 'Invalid Personal Access Token';
                else if (status === 403)
                    message = 'Please provide a Personal Access Token with scope: api';
                result.statusMessage = message;
                logging_1.logger.error(`Group fetch failed for ${userName} user for analytics_host: ${hostName} with status ${status}: ${message}. Response: ${responseStr}`);
                break;
            }
            let groups;
            if (isVeracodeUser && hasRS1Group) {
                groups = data?.map((parentGroup) => ({
                    groupId: parentGroup.id,
                    name: parentGroup.name,
                    path: parentGroup.full_path,
                    webUrl: parentGroup.web_url,
                    visibility: parentGroup.visibility,
                    organizationId: parentGroup.organization_id,
                    wikiAccessLevel: parentGroup.wiki_access_level,
                    projectCreationLevel: parentGroup.project_creation_level
                }));
            }
            else {
                groups = data?.map((parentGroup) => ({
                    groupId: parentGroup.id,
                    name: parentGroup.name,
                    path: parentGroup.path,
                    webUrl: parentGroup.web_url,
                    visibility: parentGroup.visibility,
                    organizationId: parentGroup.organization_id,
                    wikiAccessLevel: parentGroup.wiki_access_level,
                    projectCreationLevel: parentGroup.project_creation_level
                }));
            }
            allGroups.push(...groups);
            nextPage = nextPageNumber;
        }
        result.data = allGroups;
    }
    catch (error) {
        logging_1.logger.error(`Error while fetching groups user : ${userName} for analytics_host: ${hostName}`, error);
    }
    return result;
};
exports.getGroups = getGroups;
const executeUninstallation = async (hostName, deleteRequest, userName, veracodeOrganizationId, veracodeUserId) => {
    const unInstallationResponse = { data: [], status: 200 };
    const userDataResponse = await (0, databaseService_1.fetchUserByVeracodeOrgIdAndUserId)(veracodeUserId, veracodeOrganizationId, deleteRequest.region);
    if (typeof userDataResponse === "string") {
        unInstallationResponse.status = 400;
        unInstallationResponse.statusMessage = userDataResponse;
        return unInstallationResponse;
    }
    const installedGroups = await (0, databaseService_1.fetchGroupsByVeracodeOrganizationId)(veracodeOrganizationId, Veracode_1.Status.Success);
    const response = { data: [], status: 200 };
    // If 'isInstalled' flag is true, return only the installed groups
    if (installedGroups.length == 0) {
        response.statusMessage = "No installed groups found";
        response.status = axios_1.HttpStatusCode.BadRequest;
        return response;
    }
    //Updating groups details with necessary data which required to delete veracode project and webhook
    const unInstallGroupReq = deleteRequest.groups.map((apiGroup) => {
        const matchedDbGroup = installedGroups.find(dbGroup => dbGroup.groupId === apiGroup.groupId);
        return {
            ...apiGroup,
            webhookId: matchedDbGroup?.webhookId,
            veracodeProjectId: matchedDbGroup?.veracodeProjectId
        };
    });
    const deletedGroupsMap = new Map();
    unInstallGroupReq?.forEach(group => deletedGroupsMap.set(group.groupId, group));
    const [deleteVeracodeSetupProjectStatus, deleteVeracodeWebhookStatus] = await Promise.all([
        (0, exports.deleteVeracodeProject)(hostName, deleteRequest.privateToken, unInstallGroupReq, userName),
        (0, exports.deleteWebhookFromGroups)(hostName, deleteRequest.privateToken, unInstallGroupReq, userName)
    ]);
    const uninstallGroup = [];
    const failedUninstallGroup = [];
    const webhookMap = new Map(deleteVeracodeWebhookStatus.map(item => [
        item.veracodeProjectId,
        item
    ]));
    for (const setupItem of deleteVeracodeSetupProjectStatus) {
        const webhookItem = webhookMap.get(setupItem.veracodeProjectId);
        // Only consider projects that exist in both arrays
        if (!webhookItem)
            continue;
        const setupStatus = setupItem.status;
        const webhookStatus = webhookItem.status;
        // Case 1: Both UnInstalled → success
        if (setupStatus === Veracode_1.Status.UnInstalled && webhookStatus === Veracode_1.Status.UnInstalled) {
            uninstallGroup.push({ ...webhookItem });
        }
        // Case 2: Status mismatch → failed (push BOTH entries)
        else if (setupStatus !== webhookStatus) {
            failedUninstallGroup.push({ ...setupItem }, { ...webhookItem });
        }
    }
    //  Persist group details in the database
    const groupsEntity = uninstallGroup?.map(group => (0, util_1.mapGroupToEntity)(group, userDataResponse.installationId, veracodeOrganizationId)) || [];
    await (0, databaseService_1.upsertGroups)(groupsEntity);
    logging_1.logger.info(`Veracode integration has been removed for the user: ${userName} for analytics_host: ${hostName}`);
    unInstallationResponse.data = [...uninstallGroup, ...failedUninstallGroup];
    return unInstallationResponse;
};
exports.executeUninstallation = executeUninstallation;
const deleteVeracodeProject = async (hostName, privateToken, groups, userName) => {
    logging_1.logger.info(`Starting Veracode project deletion for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const response = [];
    await Promise.allSettled(groups.map(async (group) => {
        const groupData = { ...group };
        try {
            if (!group.veracodeProjectId) {
                logging_1.logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing project ID`);
                return;
            }
            const response = await (0, apiServices_1.deleteProject)(hostName, privateToken, group.veracodeProjectId);
            const { status, data } = response;
            if (status === 202) {
                groupData.status = Veracode_1.Status.UnInstalled;
                groupData.statusMessage = `Project has been successfully marked for deletion from group ${group.path}.`;
                logging_1.logger.info(`Project successfully deleted from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else if (status === 400 && data?.message.includes("marked for deletion")) {
                groupData.status = Veracode_1.Status.UnInstalled;
                groupData.statusMessage = `Project has already been marked for deletion in ${group.path} group.`;
                logging_1.logger.info(`Project has already been marked for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else if (status === 404) {
                groupData.status = Veracode_1.Status.UnInstalled;
                groupData.statusMessage = `Project not found in ${group.path} group.`;
                logging_1.logger.info(`Project not found for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else {
                groupData.status = Veracode_1.Status.Failed;
                let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 401) {
                    errorMessage = 'Invalid Personal Access Token';
                }
                else if (status === 403) {
                    if (errorMessage.includes('Forbidden')) {
                        errorMessage = `Uninstallation is not done on ${group.name} group. User is not the owner`;
                    }
                    else if (errorMessage.includes('insufficient_scope')) {
                        errorMessage = `Uninstallation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                    }
                }
                groupData.statusMessage = errorMessage;
                logging_1.logger.error(`Project deletion failed for group ${group.path} for analytics_host: ${hostName} and user: ${userName}. Response: ${JSON.stringify(response)}`);
            }
        }
        catch (error) {
            groupData.status = Veracode_1.Status.Failed;
            groupData.statusMessage = `Uninstallation is not done on ${group.name} group.`;
            logging_1.logger.error(`Exception while deleting project for group ${group.path} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
        response.push(groupData);
    }));
    logging_1.logger.info(`Veracode project deletion process completed for the analytics_host: ${hostName} and user ${userName}.`);
    return response;
};
exports.deleteVeracodeProject = deleteVeracodeProject;
const deleteWebhookFromGroups = async (hostName, privateToken, groups, userName) => {
    logging_1.logger.info(`Starting webhook deletion for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const response = [];
    await Promise.allSettled(groups.map(async (group) => {
        const groupData = { ...group };
        try {
            if (!group.webhookId) {
                logging_1.logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing Webhook ID`);
                return;
            }
            const response = await (0, apiServices_1.deleteWebhook)(hostName, privateToken, group.groupId, group.webhookId);
            const { status, data } = response;
            if (status === 204) {
                groupData.status = Veracode_1.Status.UnInstalled;
                groupData.statusMessage = `Webhook has been successfully marked for deletion from group ${group.path} for user: ${userName}.`;
                logging_1.logger.info(`Webhook successfully deleted from the group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else if (status === 404) {
                groupData.status = Veracode_1.Status.UnInstalled;
                groupData.statusMessage = `Webhook not found in ${group.path} group.`;
                logging_1.logger.info(`Webhook not found for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else {
                groupData.status = Veracode_1.Status.Failed;
                let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                if (status === 401) {
                    errorMessage = 'Invalid Personal Access Token';
                }
                else if (status === 403) {
                    if (errorMessage.includes('Forbidden')) {
                        errorMessage = `Uninstallation is not done on ${group.name} group. User is not the owner`;
                    }
                    else if (errorMessage.includes('insufficient_scope')) {
                        errorMessage = `Uninstallation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                    }
                }
                groupData.statusMessage = errorMessage;
                logging_1.logger.error(`Webhook deletion failed for group ${group.path} for analytics_host: ${hostName} and user: ${userName}. Response: ${JSON.stringify(response)}`);
            }
        }
        catch (error) {
            groupData.status = Veracode_1.Status.Failed;
            groupData.statusMessage = `Uninstallation is not done on ${group.name} group.`;
            logging_1.logger.error(`Error deleting project for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
        response.push(groupData);
    }));
    logging_1.logger.info(`Webhook deletion process completed for analytics_host: ${hostName} and user ${userName}.`);
    return response;
};
exports.deleteWebhookFromGroups = deleteWebhookFromGroups;
const executeUpdateCredentials = async (hostName, updateRequest, userName, veracodeOrganizationId, veracodeUserId) => {
    const groupResponse = { data: [], status: 200 };
    const page = 1;
    const perPage = 20;
    const installedGroupsResponse = await (0, exports.getGroupsByFlag)(hostName, updateRequest.privateToken, userName, true, veracodeOrganizationId, page, perPage);
    const installedGroups = installedGroupsResponse.data || [];
    if (installedGroups.length == 0) {
        groupResponse.statusMessage = '';
        return groupResponse;
    }
    const pipelineVariables = (0, util_1.preparePipelineVarFromVeracodeSecrets)(updateRequest.veracodeSecrets, updateRequest.region);
    const groups = installedGroups?.map((groupEntity) => {
        let group = {
            groupId: groupEntity.groupId,
            name: groupEntity.name,
            path: groupEntity.path,
            veracodeProjectId: groupEntity.veracodeProjectId,
            webhookId: groupEntity.webhookId,
            pipelineVariables
        };
        return group;
    });
    const responseGroups = await (0, exports.updateVeracodeSetup)(hostName, updateRequest.privateToken, groups, userName);
    groupResponse.data = responseGroups?.map(({ groupId, name, path, status, statusMessage }) => ({ groupId, name, path, status, statusMessage }));
    return groupResponse;
};
exports.executeUpdateCredentials = executeUpdateCredentials;
const updateVeracodeSetup = async (hostName, privateToken, groups, userName) => {
    //ToDo: Should we only consider to update the setup for success installation groups ? .
    const groupMap = new Map();
    groups.forEach(group => groupMap.set(group.groupId, group));
    const groupsForPipelineVars = groups.map(g => ({ ...g }));
    const groupsForWebhook = groups.map(g => ({ ...g }));
    const [pipelineUpdatedGroups, webhookUpdatedGroups] = await Promise.all([
        (0, exports.updatePipelineVariableOnProject)(hostName, privateToken, groupsForPipelineVars, userName),
        (0, exports.updateWebhookHeaderOnGroups)(hostName, privateToken, groupsForWebhook, userName),
    ]);
    pipelineUpdatedGroups.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup)
            (0, util_1.mergeStatus)(originalGroup, updatedGroup);
    });
    // Merge updates from webhook result
    webhookUpdatedGroups.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup)
            (0, util_1.mergeStatus)(originalGroup, updatedGroup);
    });
    logging_1.logger.info(`Veracode update process completed for user: ${userName}`);
    // TODO: Convert successfullyGroups to database entity and store in DB
    return groups;
};
exports.updateVeracodeSetup = updateVeracodeSetup;
const updatePipelineVariableOnProject = async (hostName, privateToken, groups, userName) => {
    const { veracodeProjectName } = (0, config_1.appConfig)();
    logging_1.logger.info(`Starting pipeline variable update for ${veracodeProjectName} projects for analytics_host: ${hostName} and user: ${userName}`);
    const results = await Promise.allSettled(groups.map(async (group) => {
        try {
            if (!group.pipelineVariables || !group.veracodeProjectId) {
                logging_1.logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing pipeline variables or ${veracodeProjectName} project Id`);
                return;
            }
            group?.pipelineVariables?.map(async (pipelineVar) => {
                try {
                    const apiRes = await (0, apiServices_1.updatePipelineVarOnProject)(hostName, privateToken, group.veracodeProjectId, pipelineVar.key, pipelineVar.value);
                    const { status, data } = apiRes;
                    if (apiRes.status === 200) {
                        group.status = Veracode_1.Status.Success;
                        logging_1.logger.info(`Variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} updated for analytics_host: ${hostName} and user: ${userName}`);
                    }
                    else if (apiRes.status === 404) {
                        const setVarRes = await (0, apiServices_1.setPipelineVarOnProject)(hostName, privateToken, group.veracodeProjectId, veracodeProjectName, pipelineVar.key, pipelineVar.value);
                        let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                        if (setVarRes.status === 201) {
                            group.status = Veracode_1.Status.Success;
                            logging_1.logger.info(`Set variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} for analytics_host: ${hostName} and user: ${userName}`);
                        }
                        else {
                            group.status = Veracode_1.Status.Failed;
                            if (status === 401) {
                                errorMessage = 'Invalid Personal Access Token';
                            }
                            else if (status === 403) {
                                if (errorMessage?.includes("Forbidden")) {
                                    errorMessage = `Update credential is not done on ${group.name} group. User is not the owner.`;
                                }
                                else if (errorMessage?.includes("insufficient_scope")) {
                                    errorMessage = `Update credential is not done on ${group.name} group. Please provide a Personal Access Token with scope: api.`;
                                }
                            }
                            group.statusMessage = errorMessage;
                            logging_1.logger.error(`Unexpected error while creating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(setVarRes)}`);
                        }
                    }
                    else {
                        group.status = Veracode_1.Status.Failed;
                        let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                        if (status === 401) {
                            errorMessage = 'Invalid Personal Access Token';
                        }
                        else if (status === 403) {
                            if (errorMessage?.includes("Forbidden")) {
                                errorMessage = `Update credential is not done on ${group.name} group. User is not the owner.`;
                            }
                            else if (errorMessage?.includes("insufficient_scope")) {
                                errorMessage = `Update credential is not done on ${group.name} group. Please provide a Personal Access Token with scope: api.`;
                            }
                        }
                        group.statusMessage = errorMessage;
                        logging_1.logger.error(`Unexpected error while updating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(apiRes)}`);
                    }
                }
                catch (error) {
                    group.status = Veracode_1.Status.Failed;
                    group.statusMessage = `Update credential is not done on ${group.name} group.`;
                    logging_1.logger.error(`Failed to update pipeline variables for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
                }
                return group;
            });
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Update credential is not done on ${group.name} group.`;
            logging_1.logger.error(`Failed to update pipeline variables for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
        return group;
    }));
    const groupResponse = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logging_1.logger.info(`Updating pipeline variable process completed for analytics_host: ${hostName} and user ${userName}`);
    return groupResponse;
};
exports.updatePipelineVariableOnProject = updatePipelineVariableOnProject;
const updateWebhookHeaderOnGroups = async (hostName, privateToken, groups, userName) => {
    logging_1.logger.info(`Starting webhook updation for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const results = await Promise.allSettled(groups.map(async (group) => {
        try {
            const hookRequest = {
                custom_headers: [
                    {
                        key: (0, config_1.appConfig)().userPat,
                        value: privateToken
                    }
                ]
            };
            const response = await (0, apiServices_1.updateWebhookHeader)(hostName, privateToken, group.groupId, group.webhookId, hookRequest);
            const { data, status } = response;
            if (status === 200) {
                group.webhookId = response.data?.id;
                group.status = Veracode_1.Status.Success;
                logging_1.logger.info(`Webhook header successfully updated for group ${group.path} of webhookId ${group.webhookId} for analytics_host: ${hostName} and user: ${userName}.`);
            }
            else {
                group.status = Veracode_1.Status.Failed;
                if (status === 404) {
                    group.statusMessage = response?.data?.message?.includes('Group') ? `Group ${group.groupId} not found for group ${group.path}` : `WebhookId ${group.webhookId} not found for group ${group.path}`;
                    logging_1.logger.error(`WebhookId ${group.webhookId} not found for group ${group.path} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(response)}`);
                }
                else {
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    }
                    else if (status === 403) {
                        if (errorMessage?.includes("insufficient_scope")) {
                            errorMessage = `Update webhook is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                        else if (errorMessage?.includes("Forbidden")) {
                            errorMessage = `Update webhook is not done on ${group.name} group. User is not the owner.`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logging_1.logger.error(`Unexpected error while updating webhook header on ${group.path} group for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(response)}`);
                }
            }
        }
        catch (error) {
            group.status = Veracode_1.Status.Failed;
            group.statusMessage = `Update webhook is not done on ${group.name} group.`;
            logging_1.logger.error(`Exception while updating webhook header for group ${group.path} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
        }
        return group;
    }));
    const groupResponse = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logging_1.logger.info(`Webhook header update process completed for analytics_host: ${hostName} and user ${userName}.`);
    return groupResponse;
};
exports.updateWebhookHeaderOnGroups = updateWebhookHeaderOnGroups;
const onDemandveracodeScan = async (webhookPayload, eventName, accessToken, veracodeProjectId, installationToken) => {
    const eventResponse = { isExecuted: false, statusMessage: '' };
    const { project, repository, object_attributes } = webhookPayload;
    const groupId = project?.namespace;
    const projectId = project?.id;
    const projectPathWithNamespace = project?.path_with_namespace?.split('/').pop();
    (0, logging_1.default)('info', `Processing OnDemand scans for ${eventName} event`);
    try {
        const hostName = (0, util_1.getBaseUrl)(repository?.homepage);
        const action = object_attributes?.action;
        const targetBranch = project?.default_branch;
        const default_branch = project?.default_branch;
        const repoName = repository?.name;
        const cloneUrl = project?.git_http_url?.replace(hostName, `https://oauth2:${accessToken}@${(0, util_1.getHostName)(hostName)}`);
        const repoUrl = project?.web_url;
        const pathWithNamespace = project?.path_with_namespace;
        const profileName = (0, config_1.getProfileName)(pathWithNamespace);
        const veracodeGlobalConfig = await (0, util_1.readFile)(hostName, (0, config_1.appConfig)().veracodeConfigFile, accessToken, veracodeProjectId, (0, config_1.appConfig)().defaultBranch);
        const localveracodeConfig = await (0, util_1.readFile)(hostName, (0, config_1.appConfig)().veracodeConfigFile, accessToken, projectId, default_branch);
        (0, util_1.deleteKeyFromGlobalConfig)(veracodeGlobalConfig);
        const veracodeConfig = (0, lodash_1.merge)(veracodeGlobalConfig, localveracodeConfig);
        const defaultRunner = veracodeConfig?.default?.runs_on ?? (0, config_1.appConfig)().defaultRunner;
        const debug = veracodeConfig?.debug ?? (0, config_1.appConfig)().defaultDebugValue;
        let branchShaCache = {};
        const scanResults = [];
        try {
            for (const scanType of Object.keys(veracodeConfig)) {
                let veracodeCommandResult = (0, util_1.shouldRunScanTypeForUserCommand)(veracodeConfig[scanType], webhookPayload);
                const VeracodeScanComands = await (0, exports.getValidVeracodeScanComand)({ veracodeScans: veracodeCommandResult, scanType, hostName, accessToken, projectId, defaultBranch: default_branch, branchShaCache });
                for (let scan of VeracodeScanComands) {
                    scanResults.push(new Promise(async (resolve, reject) => {
                        const veracodeScans = (0, util_1.onDemandScanTrigger)({ veracodeConfig, scanType, defaultBranch: default_branch, targetBranch, action, defaultRunner, debug });
                        logging_1.logger.info(`OnDemand Scans are initiating on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) to execute on ${repoName} : ${JSON.stringify(veracodeScans)}`);
                        const pipelineResult = await (0, exports.triggerPipeline)(veracodeScans, { eventName, sourceBranch: scan.branch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha: scan.sha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId: '', installationToken, repoUrl, repoPath: projectPathWithNamespace });
                        resolve(pipelineResult);
                    }));
                }
            }
        }
        catch (error) {
            eventResponse.statusMessage = error instanceof Error ? error.message : String(error);
            logging_1.logger.error(`Error while executing OnDemand veracode scans on ${repository?.name} repository on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) : ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
            return eventResponse;
        }
        if (scanResults.length != 0) {
            const veracodeScanResult = await Promise.all(scanResults);
            eventResponse.statusMessage = veracodeScanResult.map((eventRes) => eventRes.statusMessage).join(' | ');
            return eventResponse;
        }
        eventResponse.statusMessage = `No scans configured to execute veracode scan.`;
    }
    catch (error) {
        eventResponse.statusMessage = `Error while executing OnDemand veracode scans on ${repository?.name} repository on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken})`;
        logging_1.logger.error(eventResponse.statusMessage, error);
    }
    return eventResponse;
};
exports.onDemandveracodeScan = onDemandveracodeScan;
const veracodeScan = async (webhookPayload, eventName, accessToken, veracodeProjectId, installationToken) => {
    const eventResponse = { isExecuted: false, statusMessage: '' };
    const { ref, project, repository, after, object_attributes, total_commits_count } = webhookPayload;
    const groupId = project?.namespace;
    const projectId = project?.id;
    const projectPathWithNamespace = project?.path_with_namespace;
    (0, logging_1.default)('info', `Processing scans for ${eventName} event`);
    try {
        const hostName = (0, util_1.getBaseUrl)(repository?.homepage);
        const sourceBranch = eventName == (0, config_1.appConfig)().pushEventName ? (0, util_1.extractBranchNamePrefix)(ref) : object_attributes?.source_branch;
        const targetBranch = object_attributes?.target_branch;
        const action = object_attributes?.action;
        const commitSha = eventName == (0, config_1.appConfig)().pushEventName ? after : object_attributes?.state == 'merged' ? object_attributes?.merge_commit_sha : object_attributes?.last_commit?.id;
        const mergeRequestId = eventName == (0, config_1.appConfig)().pullRequestEventName ? object_attributes?.iid : '';
        const default_branch = project?.default_branch;
        const repoName = repository?.name;
        const cloneUrl = project?.git_http_url?.replace(hostName, `https://oauth2:${accessToken}@${(0, util_1.getHostName)(hostName)}`);
        const repoUrl = project?.web_url;
        const pathWithNamespace = project?.path_with_namespace;
        const profileName = (0, config_1.getProfileName)(pathWithNamespace);
        const totalCommitsCount = total_commits_count;
        const projectPathWithNamespace = project?.path_with_namespace?.split('/').pop();
        const veracodeScanEnabled = await (0, util_1.shouldRunForRepository)(hostName, (0, config_1.appConfig)().veracodeRepoListConfigFile, accessToken, veracodeProjectId, (0, config_1.appConfig)().defaultBranch, pathWithNamespace);
        if (!veracodeScanEnabled) {
            eventResponse.statusMessage = `Processing skipped for event: ${eventName} - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) - namespace: ${pathWithNamespace} not in repository configuration list.`;
            logging_1.logger.warn(eventResponse.statusMessage);
            return eventResponse;
        }
        const veracodeScans = await (0, exports.verifyConfig)({ eventName, sourceBranch, targetBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, action, projectId, totalCommitsCount });
        if (veracodeScans.length === 0) {
            eventResponse.statusMessage = `Processing was skipped on ${eventName} event because no veracode scan is configured for ${repoName} repository.`;
            logging_1.logger.warn(eventResponse.statusMessage);
            return eventResponse;
        }
        logging_1.logger.info(`Scans initiated for event: ${eventName} - (projectId: ${projectId}, groupId: ${groupId}, installationId: ${installationToken}) on repository ${repoName}. Scan details: ${JSON.stringify(veracodeScans)}`);
        return await (0, exports.triggerPipeline)(veracodeScans, { eventName, sourceBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha: commitSha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId, installationToken, repoUrl, repoPath: projectPathWithNamespace });
    }
    catch (error) {
        eventResponse.statusMessage = `Error while executing veracode scans on ${repository?.name} during ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken})`;
        logging_1.logger.error(eventResponse.statusMessage, error);
    }
    return eventResponse;
};
exports.veracodeScan = veracodeScan;
const verifyConfig = async ({ eventName, sourceBranch, targetBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, action, projectId, totalCommitsCount }) => {
    const eventInfo = {
        eventName: eventName,
        sourceBranch: sourceBranch,
        defaultBranch: default_branch,
        targetBranch: targetBranch,
        action: action,
        totalCommitsCount: totalCommitsCount
    };
    (0, logging_1.default)('debug', `eventInfo for ${repoName} repo on ${eventName} event: ${JSON.stringify(eventInfo)}`);
    const veracodeConfig = await (0, util_1.readFile)(hostName, (0, config_1.appConfig)().veracodeConfigFile, accessToken, veracodeProjectId, (0, config_1.appConfig)().defaultBranch);
    const localveracodeConfig = await (0, util_1.readFile)(hostName, (0, config_1.appConfig)().veracodeConfigFile, accessToken, projectId, default_branch);
    (0, util_1.deleteKeyFromGlobalConfig)(veracodeConfig);
    const mergeConfig = (0, lodash_1.merge)(veracodeConfig, localveracodeConfig);
    const veracodeScans = await (0, util_1.scansToTrigger)(mergeConfig, eventInfo);
    if (veracodeScans.length === 0) {
        (0, logging_1.default)('warn', `Processing was skipped on ${eventName} event because no veracode scan is configured for ${repoName} repository.`);
        return [];
    }
    return veracodeScans;
};
exports.verifyConfig = verifyConfig;
const triggerPipeline = async (veracodeScans, { eventName, sourceBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId, installationToken, repoUrl, repoPath }) => {
    const eventResponse = { isExecuted: false, statusMessage: '' };
    try {
        const addBreakBuildOnError = (veracodeScan, variables) => {
            if (veracodeScan.breakBuildOnError) {
                variables.push({ "key": (0, config_1.appConfig)().breakBuildOnErr, "value": true });
                variables.push({ "key": (0, config_1.appConfig)().userErrMessage, "value": veracodeScan.errorMessage });
            }
        };
        const addBreakBuildOnPolicyFinding = (veracodeScan, variables) => {
            if (veracodeScan.breakBuildOnPolicyFinding) {
                variables.push({ "key": (0, config_1.appConfig)().breakBuildOnFinding, "value": true });
            }
        };
        const addBreakBuildOnInvalidPolicy = (veracodeScan, variables) => {
            if (veracodeScan.breakBuildOnInvalidPolicy) {
                variables.push({ "key": (0, config_1.appConfig)().breakBuildOnInvalidPolicy, "value": true });
            }
        };
        const addCreateIssue = (veracodeScan, variables) => {
            if (veracodeScan.createIssue) {
                variables.push({ "key": (0, config_1.appConfig)().createIssue, "value": true });
            }
        };
        const baseUrl = (0, config_1.appConfig)().webhookURL.replace('/event', '');
        for (const veracodeScan of veracodeScans) {
            let variables = [];
            const triggerReq = {
                "ref": (0, config_1.appConfig)().defaultBranch,
                "variables": variables
            };
            let executedScanName = '';
            if ((0, config_1.appConfig)().gitlabHost != hostName)
                variables.push({ "key": (0, config_1.appConfig)().defaultRunnerKey, "value": veracodeScan.defaultRunner });
            variables.push({ "key": (0, config_1.appConfig)().debug, "value": veracodeScan.debug });
            variables.push({ "key": (0, config_1.appConfig)().repoName, "value": repoName });
            variables.push({ "key": (0, config_1.appConfig)().commitSha, "value": sha });
            variables.push({ "key": (0, config_1.appConfig)().userProjectId, "value": projectId });
            variables.push({ "key": (0, config_1.appConfig)().sourceBranch, "value": sourceBranch });
            variables.push({ "key": (0, config_1.appConfig)().cloneUrl, "value": cloneUrl });
            variables.push({ "key": (0, config_1.appConfig)().profileName, "value": veracodeScan.profileName || profileName });
            variables.push({ "key": (0, config_1.appConfig)().privateToken, "value": accessToken });
            variables.push({ "key": (0, config_1.appConfig)().baseUrl, "value": baseUrl });
            variables.push({ "key": (0, config_1.appConfig)().eventName, "value": eventName });
            variables.push({ "key": (0, config_1.appConfig)().mergeRequestId, "value": mergeRequestId });
            variables.push({ "key": (0, config_1.appConfig)().userInstallationToken, "value": installationToken });
            variables.push({ "key": (0, config_1.appConfig)().repoUrl, "value": repoUrl });
            variables.push({ "key": (0, config_1.appConfig)().repoPath, "value": repoPath });
            if (veracodeScan.predependency_command) {
                variables.push({ "key": (0, config_1.appConfig)().predependencyCommand, "value": veracodeScan.predependency_command });
            }
            if (veracodeScan.executePipelineScan) {
                variables.push({ "key": (0, config_1.appConfig)().pipelineScanVar, "value": true });
                variables.push({ "key": (0, config_1.appConfig)().policyName, "value": veracodeScan.policy });
                variables.push({ "key": (0, config_1.appConfig)().filterMitigatedFlaws, "value": veracodeScan.filterMitigatedFlaws });
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Pipeline';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            else if (veracodeScan.executePolicyScan) {
                variables.push({ "key": (0, config_1.appConfig)().policyScanVar, "value": true });
                variables.push({ "key": (0, config_1.appConfig)().policyName, "value": veracodeScan.policy });
                if ((0, config_1.appConfig)().pullRequestEventName == eventName) {
                    variables.find((variable) => variable.key === (0, config_1.appConfig)().sourceBranch).value = targetBranch;
                }
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Policy';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            else if (veracodeScan.executeSandboxScan) {
                variables.push({ "key": (0, config_1.appConfig)().sandboxScanVar, "value": true });
                variables.push({ "key": (0, config_1.appConfig)().policyName, "value": veracodeScan.policy });
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                executedScanName = 'Sandbox';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            else if (veracodeScan.executeRemoveSandboxScan) {
                variables.push({ "key": (0, config_1.appConfig)().removeSandboxScanVar, "value": true });
                executedScanName = 'Remove Sandbox';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            else if (veracodeScan.executeScaScan) {
                variables.push({ "key": (0, config_1.appConfig)().scaScanVar, "value": true });
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Sca';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            else if (veracodeScan.executeIacScan) {
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                variables.push({ "key": (0, config_1.appConfig)().iacScanVar, "value": true });
                variables.push({ "key": (0, config_1.appConfig)().policyName, "value": veracodeScan.policy });
                executedScanName = 'Iac';
                (0, logging_1.default)('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            const pipelineResponse = await (0, restUtils_1.post)(`${hostName}/api/v4/projects/${veracodeProjectId}/pipeline`, triggerReq, { Authorization: `Bearer ${accessToken}` });
            const pipelineResponseInfo = pipelineResponse?.data;
            if (pipelineResponse?.status == 201) {
                delete pipelineResponseInfo?.user;
            }
            eventResponse.isExecuted = pipelineResponse?.status == 201;
            eventResponse.statusMessage = `${executedScanName} triggered ${pipelineResponse?.status == 201 ? 'successfully' : 'failed'} on ${eventName} event on ${repoName} repo.`;
            logging_1.logger.info(`${eventResponse.statusMessage} : ${JSON.stringify(pipelineResponseInfo)}`);
        }
    }
    catch (error) {
        eventResponse.statusMessage = `Error while triggering pipeline for ${repoName} : error : ${error}`;
        logging_1.logger.error(eventResponse.statusMessage);
        return eventResponse;
    }
    return eventResponse;
};
exports.triggerPipeline = triggerPipeline;
const getShaByBranch = async (hostName, privateToken, branch, projectId) => {
    try {
        const response = await (0, restUtils_1.get)(`${hostName}/api/v4/projects/${projectId}/repository/branches/${branch}`, { Authorization: `Bearer ${privateToken}` });
        return response.commit.id;
    }
    catch (error) {
        (0, logging_1.default)('warn', `Error in getting the branch commit id: ${branch}`);
        return false;
    }
};
exports.getShaByBranch = getShaByBranch;
const getValidVeracodeScanComand = async ({ veracodeScans, scanType, hostName, accessToken, projectId, defaultBranch, branchShaCache }) => {
    for await (const veracodeScan of veracodeScans) {
        veracodeScan.scanType = scanType;
        if (veracodeScan.branch == 'default_branch') {
            let sha = await (0, exports.getShaFromCacheOrApi)(hostName, accessToken, defaultBranch, projectId, branchShaCache);
            veracodeScan.branch = defaultBranch;
            veracodeScan.sha = sha;
        }
        else {
            let sha = await (0, exports.getShaFromCacheOrApi)(hostName, accessToken, veracodeScan.branch, projectId, branchShaCache);
            if (!sha) {
                sha = await (0, exports.getShaFromCacheOrApi)(hostName, accessToken, defaultBranch, projectId, branchShaCache);
                veracodeScan.branch = defaultBranch;
            }
            veracodeScan.sha = sha;
        }
    }
    return veracodeScans;
};
exports.getValidVeracodeScanComand = getValidVeracodeScanComand;
const getShaFromCacheOrApi = async (hostName, accessToken, branch, projectId, branchShaCache) => {
    const cacheKey = `${projectId}-${branch}`;
    if (branchShaCache[cacheKey]) {
        return branchShaCache[cacheKey]; // Return cached result
    }
    let sha = await (0, exports.getShaByBranch)(hostName, accessToken, branch, projectId);
    if (!sha) {
        return false;
    }
    branchShaCache[cacheKey] = sha;
    return sha;
};
exports.getShaFromCacheOrApi = getShaFromCacheOrApi;
const validateVeracodeCredential = async (userName, veracodeApiId, veracodeApiKey, region) => {
    logging_1.logger.info(`Starting validation of Veracode credentials for userName: ${userName}`);
    const groupResponse = { data: [], status: 200 };
    const { selfUserUri, veracodeEuBaseUri, veracodeUsBaseUri, veracodeComBaseUri } = (0, config_1.appConfig)();
    const scaAgentUrlMap = {
        [Veracode_1.Region.EU]: veracodeEuBaseUri,
        [Veracode_1.Region.US]: veracodeUsBaseUri,
        [Veracode_1.Region.COM]: veracodeComBaseUri
    };
    const response = await (0, veracodeService_1.validateVeracodeCreds)(veracodeApiId, veracodeApiKey, scaAgentUrlMap[region], selfUserUri, userName);
    logging_1.logger.debug(`Validation response for ${userName} user: ${JSON.stringify(response)}`);
    if (response?.status === axios_1.HttpStatusCode.Unauthorized) {
        groupResponse.status = response?.status || axios_1.HttpStatusCode.Unauthorized;
        groupResponse.statusMessage = `Veracode credentials are not valid`;
        logging_1.logger.error(`Veracode credentials are not valid for ${userName} user:: ${JSON.stringify(response?.error)}`);
    }
    else if (response.status === axios_1.HttpStatusCode.Ok) {
        const expirationDate = response?.data?.api_credentials?.expiration_ts ? new Date(response?.data?.api_credentials?.expiration_ts) : null;
        const currentDate = new Date();
        if (expirationDate && expirationDate < currentDate) {
            logging_1.logger.error(`Veracode credentials have expired on ${expirationDate} for ${userName} user`);
            groupResponse.status = axios_1.HttpStatusCode.Unauthorized;
            groupResponse.statusMessage = `Veracode credentials is expired`;
        }
        groupResponse.statusMessage = `Veracode credentials are valid`;
    }
    else {
        logging_1.logger.error(`Something went wrong while validating veracode credentials for ${userName} user: ${JSON.stringify(response?.error)}`);
        groupResponse.status = axios_1.HttpStatusCode.BadRequest;
        groupResponse.statusMessage = `Something went wrong while validating veracode credentials.`;
    }
    return groupResponse;
};
exports.validateVeracodeCredential = validateVeracodeCredential;
const getHostByVeracodeOrgId = async (veracodeOrganizationId) => {
    try {
        const hosts = await (0, databaseService_1.fetchHostByVeracodeOrgId)(veracodeOrganizationId);
        return {
            status: axios_1.HttpStatusCode.Ok,
            data: hosts
        };
    }
    catch (error) {
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            message: 'Failed to retrieve host details due to an unexpected error.',
            error: error instanceof Error ? error.message : String(error),
            data: []
        };
    }
};
exports.getHostByVeracodeOrgId = getHostByVeracodeOrgId;
async function checkHostExists(hostname) {
    const result = await (0, util_1.isHostExists)(hostname);
    if (result.isHostExists) {
        return {
            status: axios_1.HttpStatusCode.Ok,
            isHostExists: true,
            message: result.message ?? 'Host is reachable.',
        };
    }
    return {
        status: result.status ?? axios_1.HttpStatusCode.ServiceUnavailable,
        isHostExists: false,
        message: result.message ?? 'Host is not reachable.',
    };
}

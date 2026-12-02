import { HttpStatusCode } from 'axios';
import { every, merge } from 'lodash';
import { appConfig, getProfileName, webhookEvents } from '../config/config';
import { Group as GroupEntity } from '../entities/group.entity';
import { User } from '../entities/user.entity';
import { DeleteRequest, EventInfo, GitlabUser, Group, GroupResponse, InstallRequest, PipelineVariable, Status, UpdateRequest, VeracodeScans, Region, EventResponse, HostReachableResult } from '../model/Veracode';
import logMessage, { logger } from '../utils/logging';
import { get, post } from '../utils/restUtils';
import { deleteKeyFromGlobalConfig, extractBranchNamePrefix, getBaseUrl, getHostName, mapGroupToEntity, mergeGroups, mergeStatus, onDemandScanTrigger, preparePipelineVarFromVeracodeSecrets, readFile, scansToTrigger, shouldRunForRepository, shouldRunScanTypeForUserCommand, isHostExists, pushRepo } from '../utils/util';
import {
    fetchGroupsByVeracodeOrganizationId, fetchUserByVeracodeOrgIdAndUserId, upsertGroups,
    upsertHost, upsertUserData, fetchHostByVeracodeOrgId
} from './databaseService';
import { createAndImportVeracodeProject, createWebhook, deleteProject, deleteWebhook, fetchAllGroups, fetchGitlabUser, getProjectByPath, setPipelineVarOnProject, updatePipelineVarOnProject, updateVeracodeProject, updateWebhookHeader, createVeracodeProject } from './apiServices';
import { validateVeracodeCreds } from './veracodeService';
import { checkIfVeracodeUser, validateVeracodeUserEmail, checkRS1Group } from "./veracodeUsers";
import {Host} from "../entities/host.entity";

export const fetchGitlabUserByToken = async (hostName: string, privateToken: string): Promise<GitlabUser> => {
    const userResponse: GitlabUser = { username: null };

    try {
        const response = await fetchGitlabUser(hostName, privateToken);
        const { status, data } = response;
        userResponse.status = status;

        if (status === 200) {
            userResponse.username = data?.username;
            logger.info(`GitLab user fetched successfully: ${data?.username} for analytics_host: ${hostName}`);
        } else {
            userResponse.status = status;
            const responseStr = JSON.stringify(response);
            let message = data?.error_description ?? data?.message ?? 'Unknown error';

            if (status === 401) {
                message = 'Invalid Personal Access Token';
            } else if (status === 403) {
                message = 'Please provide a Personal Access Token with scope: api';
            } 

            userResponse.statusMessage = message;
            logger.error(`GitLab user fetch failed with status ${status} for analytics_host: ${hostName}. Message: ${message}. Response: ${responseStr}`);
        }
    } catch (error) {
        logger.error(`Exception occurred while fetching GitLab user for analytics_host: ${hostName}: ${error}`);
    }

    return userResponse;
};

export const executeInstallation = async (hostName: string, installRequest: InstallRequest, userName: string, veracodeOrganizationId: string, veracodeUserId: string): Promise<GroupResponse> => {
    const installationResponse: GroupResponse = { data: [], status: 200 };

    // Step 1: Store user details in the database
    const user: User = new User();
    user.userId = veracodeUserId;
    user.region = installRequest.region;
    user.scmUrl = hostName;
    user.veracodeOrganizationId = veracodeOrganizationId;
    user.installationStatus = Status.InProgress;

    //If host name is other than cloud then we are storing the host details in the database and mapped installationId to all other entities(User and Group).
    if (hostName !== appConfig().gitlabHost) {
        const host: Host = new Host();
        host.name = hostName;
        host.veracodeOrganizationId = veracodeOrganizationId;
        host.region = installRequest.region;
        host.apiUrl = `https://${hostName}/${appConfig().apiVersion}`;
        const hostDataResponse = await upsertHost(host);
        if (typeof hostDataResponse === "string") {
            installationResponse.status = 400;
            installationResponse.statusMessage = hostDataResponse;
            return installationResponse;
        }
        user.installationId = hostDataResponse.installationId;
        user.host = hostDataResponse;
    }

    const userDataResponse = await upsertUserData(user);
    if (typeof userDataResponse === "string") {
        installationResponse.status = 400;
        installationResponse.statusMessage = userDataResponse;
        return installationResponse;
    }

    const installationId = userDataResponse.installationId;

    const page = installRequest.page || 1;
    const perPage = installRequest.perPage || 100;
    // Step 2: Fetch all accessible GitLab groups and enrich installRequest groups with missing fields
    const allGroupResponse = await getGroups(hostName, installRequest.privateToken, userName, page, perPage);
    if (allGroupResponse.data?.length === 0) {
        return allGroupResponse;
    }

    installRequest.groups = mergeGroups(installRequest.groups, allGroupResponse.data!);

    // Step 3: Prepare pipeline variables from Veracode secrets
    const pipelineVariables: PipelineVariable[] = preparePipelineVarFromVeracodeSecrets(installRequest.veracodeSecrets, installRequest.region);

    installRequest.groups.forEach(group => {
        group.pipelineVariables = pipelineVariables;
    });

    // Step 4: Trigger Veracode setup (project creation, pipeline variables, and webhooks)
    const veracodeSetupGroupsStatus = await executeVeracodeSetup(hostName, installRequest.privateToken, installRequest.groups, userName, installationId);

    user.installationStatus =
        veracodeSetupGroupsStatus.status === HttpStatusCode.Ok
            ? Status.Success
            : Status.Failed

    // Step 5: Persist group details in the database
    const groupsEntity: GroupEntity[] = veracodeSetupGroupsStatus.data?.map(group => {
        let groupEntity = mapGroupToEntity(group, installationId, veracodeOrganizationId);
        groupEntity.user = userDataResponse;
        if (user.host) groupEntity.host = user.host;
        return groupEntity;
    }) || [];

    await upsertGroups(groupsEntity);
    await upsertUserData(user);

    // Step 6: Trim down the response to essential fields only
    veracodeSetupGroupsStatus.data = veracodeSetupGroupsStatus.data?.map(
        ({ groupId, name, path, status, statusMessage }) => ({
            groupId,
            name,
            path,
            status,
            statusMessage,
        })
    ) || [];

    return veracodeSetupGroupsStatus;
};

export const executeVeracodeSetup = async (hostName: string, privateToken: string, groups: Group[], userName: string, installationToken: string): Promise<GroupResponse> => {
    // Step 1: Create and Import Projects

    const {  gitlabHost } = appConfig();
    const createdImportResponse: GroupResponse = hostName != gitlabHost ? await createAndPushProjectForGE(hostName, privateToken, groups, userName) : await createAndImportProject(hostName, privateToken, groups, userName);
    const projectImportedGroups = createdImportResponse.data;

    if (!projectImportedGroups?.length) {
        return createdImportResponse;
    }

    const successfulGroups = projectImportedGroups.filter(group => group.status === Status.Success);
    if (!successfulGroups.length) {
        return createdImportResponse;
    }

    logger.info(`${projectImportedGroups?.length} project(s) created successfully for user: ${userName}. Proceeding with pipeline variables and webhooks.`);

    const groupMap = new Map<number, Group>();
    projectImportedGroups?.forEach(group => groupMap.set(group.groupId, group));

    const pipelineVarGroups = projectImportedGroups?.map(g => ({ ...g }));
    const webhookGroups = projectImportedGroups?.map(g => ({ ...g }));
    // Step 2 & 3: Set pipeline variables and create webhooks in parallel
    const [pipelineResults, webhookResults] = await Promise.all([
        setPipelineVariableOnProject(hostName, privateToken, pipelineVarGroups, userName),
        createWebhookOnGroups(hostName, privateToken, webhookGroups, userName, installationToken),
    ]);

    pipelineResults.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup) mergeStatus(originalGroup, updatedGroup);
    });

    // Merge updates from webhook result
    webhookResults.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup) mergeStatus(originalGroup, updatedGroup);
    });

    logger.info(`Veracode setup successfully completed for user: ${userName}`);
    return createdImportResponse;
};

export const createAndPushProjectForGE = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    const { veracodeProjectName } = appConfig();
    logger.info(`Starting ${veracodeProjectName} project creation and import for user: ${userName} for ${hostName}`);

    const groupResponse: GroupResponse = { data: [], status: 200 };
    const results = await Promise.allSettled(
        groups.map(async (group) => {
            group.status = Status.InProgress;

            try {
                const response = await createVeracodeProject(hostName, privateToken, group.groupId, group.path, veracodeProjectName, veracodeProjectName);
                const { status, data } = response;

                if (status === 201) {
                    group.veracodeProjectId = data?.id;
                    group.status = Status.Success;
                    logger.info(`Project created and imported for group ${group.name} (ID: ${group.veracodeProjectId}) for user: ${userName} for ${hostName}`);
                    const updateProjectRes = await updateVeracodeProject(hostName, privateToken, group.path, group.veracodeProjectId!, veracodeProjectName);
                    if (updateProjectRes.status != 200) {
                        group.status = Status.Failed;
                        group.statusMessage = `Please set the 'Developer' as minimum role to use pipeline variables.`;
                        const logMessage = updateProjectRes?.error_description ?? updateProjectRes?.message ?? 'Unknown error';
                        logger.error(`Project update failed for group ${group.name} with status ${status} for ${hostName}. Reason: ${logMessage}`);
                    }

                    const pushRepoResponse = await pushRepo(hostName, privateToken, group.path);
                    if(pushRepoResponse.status != 200) {
                        group.status = Status.Failed;
                        group.statusMessage = pushRepoResponse.statusMessage;
                    }

                } else if (status === 400) {
                    let errorMessage = data?.message?.path ?? data?.message?.base ?? data?.message?.user ?? 'Unknown error';
                    if (errorMessage?.includes("has already been taken")) {
                        /**
                         * This logic handles the scenario where a user with the Maintainer role attempts to perform the setup. In such cases,
                         * the project is created and the Veracode repository is imported, but pipeline creation and webhook setup fail.
                         * The user can then update their role to Owner and re-initiate the setup.
                         * During this retry, we retrieve the project ID of the already imported Veracode repository and complete the remaining steps.
                         */
                        const projectRes = await getProjectByPath(hostName, privateToken, group.path!, veracodeProjectName);
                        if (projectRes?.status == 200) {
                            group.veracodeProjectId = projectRes?.data?.id;
                            group.status = Status.Success;
                            errorMessage = undefined;
                        } else {
                            group.status = Status.Failed;
                            errorMessage = `Installation is not done on ${group.name} group.`;
                        }
                    } else {
                        group.status = Status.Failed;
                        if (errorMessage?.includes("undefined method")) {
                            errorMessage = `Installation is not done on ${group.name} group. The Group Id for ${group.name} is missing, invalid, or unrecognized`;
                        } else if (errorMessage?.includes("is not allowed to import projects")) {
                            errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                        } else {
                            errorMessage = `Installation is not done on ${group.name} group.`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logger.error(`${group.statusMessage}. Response for ${hostName}: ${JSON.stringify(response)}`);
                } else {
                    group.status = Status.Failed;
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 422) {
                        errorMessage = `Installation is not done on ${group.name} group. Unable to reach the Veracode import URL or it may be invalid`;
                    } else if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    } else if (status === 403) {
                        if (errorMessage.includes('Forbidden')) {
                            errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                        } else if (errorMessage.includes('insufficient_scope')) {
                            errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)} for ${hostName}`);
                }
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Exception creating project for group ${group.name} for ${hostName}: ${error instanceof Error ? error.message : String(error)}`;
                logger.error(group.statusMessage);
            }
            return group;
        })
    );

    // Flatten fulfilled values or capture reasons if needed for debugging
    groupResponse.data = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logger.info(`Completed ${veracodeProjectName} project creation process for user: ${userName}`);
    return groupResponse;
};

export const createAndImportProject = async (hostName: string, privateToken: string, groups: Group[], userName: string): Promise<GroupResponse> => {
    const { veracodeProjectName, importUrl, geImportUrl, gitlabHost } = appConfig();
    logger.info(`Starting ${veracodeProjectName} project creation and import for user: ${userName}`);

    const groupResponse: GroupResponse = { data: [], status: 200 };
    // const workflowImportUrl = hostName != gitlabHost ? geImportUrl : importUrl;
    const workflowImportUrl = importUrl;
    const results = await Promise.allSettled(
        groups.map(async (group) => {
            group.status = Status.InProgress;

            try {
                const response = await createAndImportVeracodeProject(hostName, privateToken, group.groupId, group.path, veracodeProjectName, veracodeProjectName, workflowImportUrl);
                const { status, data } = response;

                if (status === 201) {
                    group.veracodeProjectId = data?.id;
                    group.status = Status.Success;
                    logger.info(`Project created and imported for group ${group.name} (ID: ${group.veracodeProjectId}) for user: ${userName}`);
                    const updateProjectRes = await updateVeracodeProject(hostName, privateToken, group.path, group.veracodeProjectId!, veracodeProjectName);
                    if (updateProjectRes.status != 200) {
                        group.status = Status.Failed;
                        group.statusMessage = `Please set the 'Developer' as minimum role to use pipeline variables.`;
                        const logMessage = updateProjectRes?.error_description ?? updateProjectRes?.message ?? 'Unknown error';
                        logger.error(`Project updation failed for group ${group.name} with status ${status}. Reason: ${logMessage}`);
                    }
                } else if (status === 400) {
                    let errorMessage = data?.message?.path ?? data?.message?.base ?? data?.message?.user ?? 'Unknown error';
                    if (errorMessage?.includes("has already been taken")) {
                        /**
                         * This logic handles the scenario where a user with the Maintainer role attempts to perform the setup. In such cases,
                         * the project is created and the Veracode repository is imported, but pipeline creation and webhook setup fail.
                         * The user can then update their role to Owner and re-initiate the setup.
                         * During this retry, we retrieve the project ID of the already imported Veracode repository and complete the remaining steps.
                         */
                        const projectRes = await getProjectByPath(hostName, privateToken, group.path!, veracodeProjectName);
                        if (projectRes?.status == 200) {
                            group.veracodeProjectId = projectRes?.data?.id;
                            group.status = Status.Success;
                            errorMessage = undefined;
                        } else {
                            group.status = Status.Failed;
                            errorMessage = `Installation is not done on ${group.name} group.`;
                        }
                    } else {
                        group.status = Status.Failed;
                        if (errorMessage?.includes("undefined method")) {
                            errorMessage = `Installation is not done on ${group.name} group. The Group Id for ${group.name} is missing, invalid, or unrecognized`;
                        } else if (errorMessage?.includes("is not allowed to import projects")) {
                            errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                        } else {
                            errorMessage = `Installation is not done on ${group.name} group.`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)}`);
                } else {
                    group.status = Status.Failed;
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 422) {
                        errorMessage = `Installation is not done on ${group.name} group. Unable to reach the Veracode import URL or it may be invalid`;
                    } else if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    } else if (status === 403) {
                        if (errorMessage.includes('Forbidden')) {
                            errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                        } else if (errorMessage.includes('insufficient_scope')) {
                            errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logger.error(`${group.statusMessage}. Response: ${JSON.stringify(response)}`);
                }
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Exception creating project for group ${group.name}: ${error instanceof Error ? error.message : String(error)}`;
                logger.error(group.statusMessage);
            }
            return group;
        })
    );

    // Flatten fulfilled values or capture reasons if needed for debugging
    groupResponse.data = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logger.info(`Completed ${veracodeProjectName} project creation process for user: ${userName}`);
    return groupResponse;
};

export const setPipelineVariableOnProject = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    const { veracodeProjectName } = appConfig();
    logger.info(`Starting pipeline variable setup for ${veracodeProjectName} projects for user: ${userName}`);

    await Promise.allSettled(
        groups.map(async group => {
            try {
                if (!group.pipelineVariables || !group.veracodeProjectId) {
                    logger.warn(`Skipping group ${group.name} for user: ${userName} - Missing pipeline variables or ${veracodeProjectName} project Id`);
                    return;
                }
                group?.pipelineVariables?.map(async pipelineVar => {
                    try {
                        const apiRes = await setPipelineVarOnProject(hostName, privateToken, group.veracodeProjectId!, veracodeProjectName, pipelineVar.key, pipelineVar.value);
                        const { status, data } = apiRes;
                        if (status === 201) {
                            group.status = Status.Success;
                            logger.info(`Set variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} for user: ${userName}`);
                        } else if (status === 400) {
                            group.status = Status.Failed;
                            let errorMessage = data?.message?.value ?? data?.message?.key ?? 'Unknown error';
                            if (errorMessage?.includes("is invalid")) {
                                errorMessage = `Installation is not done on ${group.name} group. ${pipelineVar.key} has invalid value.`
                            } else if (errorMessage?.includes("has already been taken")) {
                                group.status = Status.Success;
                                logger.warn(`Installation is not done on ${group.name} group. Variable ${pipelineVar.key} already exists.`)
                                return;
                            } else {
                                errorMessage = `Installation is not done on ${group.name} group. Error while creating ${pipelineVar.key} variable`;
                            }
                            group.statusMessage = errorMessage;
                            logger.error(`Variable ${pipelineVar.key} already exists in group ${group.name} for user: ${userName}. Response: ${JSON.stringify(apiRes)}`);
                        } else {
                            group.status = Status.Failed;
                            let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                            if (status === 401) {
                                errorMessage = 'Invalid Personal Access Token';
                            } else if (status === 403) {
                                if (data?.error?.includes("insufficient_scope")) {
                                    errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                                } else if(errorMessage.includes('Forbidden')) {
                                    errorMessage = `Installation is not done on ${group.name} group. User is not the owner.`;
                                }
                            }
                            group.statusMessage = errorMessage;
                            logger.error(`Unexpected error while creating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for user: ${userName} : ${JSON.stringify(apiRes)}`);
                        }
                    } catch (error) {
                        group.status = Status.Failed;
                        logger.error(`Failed to process pipeline variables for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
                    }
                })
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Installation is not done on ${group.name} group.`;
                logger.error(`Failed to process pipeline variables for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
        })
    );

    logger.info(`Pipeline variable setup process completed for user ${userName}`);
    return groups;
}

export const createWebhookOnGroups = async (hostName: string, privateToken: string, groups: Group[], userName: string, installationToken: string) => {
    logger.info(`Starting webhook creation for ${groups.length} group(s) for user ${userName}.`);
    await Promise.allSettled(
        groups.map(async (group) => {
            try {
                if (!group.veracodeProjectId) {
                    logger.warn(`Skipping group ${group.name} for user: ${userName} - Missing project ID`);
                    return;
                }
                const hookRequest = webhookEvents(privateToken, group.veracodeProjectId, installationToken);
                const response = await createWebhook(hostName, privateToken, group.groupId, group.path!, hookRequest);
                const { status, data } = response;
                if (response.status === 201) {
                    group.webhookId = response.data?.id;
                    group.status = Status.Success;
                    logger.info(`Webhook successfully created for group ${group.name} for user: ${userName}.`);
                } else {
                    group.status = Status.Failed;
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    } else if (status === 403) {
                        if (errorMessage.includes('Forbidden')) {
                            errorMessage = `Installation is not done on ${group.name} group. User is not the owner`;
                        } else if (errorMessage.includes('insufficient_scope')) {
                            errorMessage = `Installation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                    }
                    group.statusMessage = errorMessage;
                    logger.error(`Unexpected error while creating webhook on ${group.name} for user: ${userName} : ${JSON.stringify(response)}`);
                }
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Installation is not done on ${group.name} group.`;
                logger.error(`Exception while creating webhook for group ${group.name} for user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
        })
    );

    logger.info(`Webhook setup process completed for user ${userName}.`);
    return groups;
};

export const getGroupsByFlag = async (hostName: string, privateToken: string, userName: string, isInstalled: boolean | undefined, veracodeOrganizationId: string, page: number, perPage: number, searchQuery?: string, sort?: string, orderBy?: string): Promise<GroupResponse> => {
    const response: GroupResponse = { data: [], status: 200 };

    // Fetch all GitLab groups for the user
    const allGroupsResponse = await getGroups(hostName, privateToken, userName, page, perPage, searchQuery, sort, orderBy);
    const allGroups = allGroupsResponse.data || [];

    // Early return if no GitLab groups found
    if (!allGroups.length) return allGroupsResponse;

    // Fetch already installed groups for the given Veracode organization
    const installedGroups = await fetchGroupsByVeracodeOrganizationId(veracodeOrganizationId, Status.Success);
    const installedGroupIds = new Set(installedGroups.map(g => g.groupId));

    // If nothing is installed and we're filtering installed groups, return empty
    if (!installedGroupIds.size && isInstalled) return response;

    // Filter groups based on the `isInstalled` flag
    response.data = allGroups
        .filter(group => isInstalled ? installedGroupIds.has(group.groupId) : !installedGroupIds.has(group.groupId))
        .map(({ groupId, name, path }) => {
            const group: any = { groupId, name, path };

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

export const getGroups = async (hostName: string, privateToken: string, userName: string, page: number, perPage: number, searchQuery?: string, sort?: string, orderBy?: string): Promise<GroupResponse> => {
    let result: GroupResponse = {};
    let nextPage = 1;
    perPage = 20;
    const allGroups = [];

    try {
        while (nextPage) {
            logger.info(`Fetching groups for ${nextPage} page of ${userName} user for analytics_host: ${hostName}`);
            // Check if user is a Veracode user (listed in veracode-users.json)
            // Check if veracode-rs-sa1 top-level group exists
            const { isVeracodeUser, veracodeUsers } = checkIfVeracodeUser(userName);
            let isValidVeracodeUser = false;
            let hasRS1Group = false;
            if (isVeracodeUser) {
                const expectedEmail = veracodeUsers[userName];
                const emailValidation = await validateVeracodeUserEmail(hostName, privateToken, userName, expectedEmail);
                hasRS1Group = await checkRS1Group(hostName, privateToken);
                isValidVeracodeUser = emailValidation.isValid && hasRS1Group;
            }
            // If isVeracodeUser is false, isValidVeracodeUser remains false (default value)
            // Veracode User check done

            const response = await fetchAllGroups(hostName, privateToken, userName, nextPage, perPage, isValidVeracodeUser, searchQuery, sort, orderBy);
            const {status, data, total, nextPageNumber} = response;
            result.status = status;

            if (status !== 200) {
                const responseStr = JSON.stringify(response);
                let message = data?.error_description ?? data?.message ?? 'Unknown error';

                if (status === 401)
                    message = 'Invalid Personal Access Token';
                else if (status === 403)
                    message = 'Please provide a Personal Access Token with scope: api';

                result.statusMessage = message;
                logger.error(`Group fetch failed for ${userName} user for analytics_host: ${hostName} with status ${status}: ${message}. Response: ${responseStr}`);
                break;
            }

            let groups;
            
            if (isVeracodeUser && hasRS1Group) {
                groups = data?.map((parentGroup: { id: number; name: string; full_path: string; web_url: string, visibility: string, organization_id: number, wiki_access_level: string, project_creation_level: string }) => ({
                    groupId: parentGroup.id,
                    name: parentGroup.name,
                    path: parentGroup.full_path,
                    webUrl: parentGroup.web_url,
                    visibility: parentGroup.visibility,
                    organizationId: parentGroup.organization_id,
                    wikiAccessLevel: parentGroup.wiki_access_level,
                    projectCreationLevel: parentGroup.project_creation_level
                }));

            } else {
                groups = data?.map((parentGroup: { id: number; name: string; path: string; web_url: string, visibility: string, organization_id: number, wiki_access_level: string, project_creation_level: string }) => ({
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
    } catch (error) {
        logger.error(`Error while fetching groups user : ${userName} for analytics_host: ${hostName}`, error);
    }
    return result;
}

export const executeUninstallation = async (hostName: string, deleteRequest: DeleteRequest, userName: string, veracodeOrganizationId: string, veracodeUserId: string): Promise<GroupResponse> => {
    const unInstallationResponse: GroupResponse = { data: [], status: 200 };

    const userDataResponse = await fetchUserByVeracodeOrgIdAndUserId(veracodeUserId, veracodeOrganizationId, deleteRequest.region);
    if (typeof userDataResponse === "string") {
        unInstallationResponse.status = 400;
        unInstallationResponse.statusMessage = userDataResponse;
        return unInstallationResponse;
    }

    const installedGroups = await fetchGroupsByVeracodeOrganizationId(veracodeOrganizationId, Status.Success);
    const response: GroupResponse = { data: [], status: 200 };

    // If 'isInstalled' flag is true, return only the installed groups
    if (installedGroups.length == 0) {
        response.statusMessage = "No installed groups found";
        response.status = HttpStatusCode.BadRequest;
        return response;
    }

    //Updating groups details with necessary data which required to delete veracode project and webhook
    const unInstallGroupReq: Group[] = deleteRequest.groups.map((apiGroup: Group) => {
        const matchedDbGroup = installedGroups.find(dbGroup => dbGroup.groupId === apiGroup.groupId);
        return {
            ...apiGroup,
            webhookId: matchedDbGroup?.webhookId,
            veracodeProjectId: matchedDbGroup?.veracodeProjectId
        };
    });


    const deletedGroupsMap = new Map<number, Group>();
    unInstallGroupReq?.forEach(group => deletedGroupsMap.set(group.groupId, group));

    const [deleteVeracodeSetupProjectStatus, deleteVeracodeWebhookStatus] = await Promise.all([
        deleteVeracodeProject(hostName, deleteRequest.privateToken, unInstallGroupReq, userName),
        deleteWebhookFromGroups(hostName, deleteRequest.privateToken, unInstallGroupReq, userName)
    ]);

    const uninstallGroup = [];
    const failedUninstallGroup = [];

    const webhookMap = new Map(
        deleteVeracodeWebhookStatus.map(item => [
            item.veracodeProjectId,
            item
        ])
    );

    for (const setupItem of deleteVeracodeSetupProjectStatus) {
        const webhookItem = webhookMap.get(setupItem.veracodeProjectId);

        // Only consider projects that exist in both arrays
        if (!webhookItem) continue;

        const setupStatus = setupItem.status;
        const webhookStatus = webhookItem.status;

        // Case 1: Both UnInstalled → success
        if (setupStatus === Status.UnInstalled && webhookStatus === Status.UnInstalled) {
            uninstallGroup.push({ ...webhookItem });
        }

        // Case 2: Status mismatch → failed (push BOTH entries)
        else if (setupStatus !== webhookStatus) {
            failedUninstallGroup.push({ ...setupItem },{ ...webhookItem });
        }
    }  

    //  Persist group details in the database
    const groupsEntity: GroupEntity[] = uninstallGroup?.map(group =>
        mapGroupToEntity(group, userDataResponse.installationId, veracodeOrganizationId)
    ) || [];

    await upsertGroups(groupsEntity);

    logger.info(`Veracode integration has been removed for the user: ${userName} for analytics_host: ${hostName}`);

    unInstallationResponse.data = [...uninstallGroup, ...failedUninstallGroup];
    return unInstallationResponse;
}

export const deleteVeracodeProject = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    logger.info(`Starting Veracode project deletion for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const response: Group[] = []; 
    await Promise.allSettled(
        groups.map(async (group) => {
            const groupData ={ ...group };
            try {
                if (!group.veracodeProjectId) {
                    logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing project ID`);
                    return;
                }
                const response = await deleteProject(hostName, privateToken, group.veracodeProjectId);
                const {status, data} = response;
                if (status === 202) {
                    groupData.status = Status.UnInstalled;
                    groupData.statusMessage = `Project has been successfully marked for deletion from group ${group.path}.`
                    logger.info(`Project successfully deleted from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
                } else if (status === 400 && data?.message.includes("marked for deletion")) {
                    groupData.status = Status.UnInstalled;
                    groupData.statusMessage = `Project has already been marked for deletion in ${group.path} group.`
                    logger.info(`Project has already been marked for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
                } else if (status === 404) {
                    groupData.status = Status.UnInstalled;
                    groupData.statusMessage = `Project not found in ${group.path} group.`
                    logger.info(`Project not found for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
                } else {
                    groupData.status = Status.Failed;
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    } else if (status === 403) {
                        if (errorMessage.includes('Forbidden')) {
                            errorMessage = `Uninstallation is not done on ${group.name} group. User is not the owner`;
                        } else if (errorMessage.includes('insufficient_scope')) {
                            errorMessage = `Uninstallation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                    }
                    groupData.statusMessage = errorMessage;
                    logger.error(`Project deletion failed for group ${group.path} for analytics_host: ${hostName} and user: ${userName}. Response: ${JSON.stringify(response)}`);
                }
            } catch (error) {
                groupData.status = Status.Failed;
                groupData.statusMessage = `Uninstallation is not done on ${group.name} group.`
                logger.error(`Exception while deleting project for group ${group.path} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
            response.push(groupData);
        })
    );

    logger.info(`Veracode project deletion process completed for the analytics_host: ${hostName} and user ${userName}.`);
    return response;
};

export const deleteWebhookFromGroups = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    logger.info(`Starting webhook deletion for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const response: Group[] = []; 
    await Promise.allSettled(
        groups.map(async (group) => {
            const groupData = { ...group };
            try {
                if (!group.webhookId) {
                    logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing Webhook ID`);
                    return;
                }

                const response = await deleteWebhook(hostName, privateToken, group.groupId, group.webhookId!);
                const {status, data} = response;
                if (status === 204) {
                    groupData.status = Status.UnInstalled;
                    groupData.statusMessage = `Webhook has been successfully marked for deletion from group ${group.path} for user: ${userName}.`
                    logger.info(`Webhook successfully deleted from the group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
                } else if (status === 404) {
                    groupData.status = Status.UnInstalled;
                    groupData.statusMessage = `Webhook not found in ${group.path} group.`
                    logger.info(`Webhook not found for deletion from group ${group.path} for analytics_host: ${hostName} and user: ${userName}.`);
                } else {
                    groupData.status = Status.Failed;
                    let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                    if (status === 401) {
                        errorMessage = 'Invalid Personal Access Token';
                    } else if (status === 403) {
                        if (errorMessage.includes('Forbidden')) {
                            errorMessage = `Uninstallation is not done on ${group.name} group. User is not the owner`;
                        } else if (errorMessage.includes('insufficient_scope')) {
                            errorMessage = `Uninstallation is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                        }
                    }
                    groupData.statusMessage = errorMessage;
                    logger.error(`Webhook deletion failed for group ${group.path} for analytics_host: ${hostName} and user: ${userName}. Response: ${JSON.stringify(response)}`);
                } 
            } catch (error) {
                groupData.status = Status.Failed;
                groupData.statusMessage = `Uninstallation is not done on ${group.name} group.`
                logger.error(`Error deleting project for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
            response.push(groupData);
        })
    );

    logger.info(`Webhook deletion process completed for analytics_host: ${hostName} and user ${userName}.`);
    return response;
};

export const executeUpdateCredentials = async (hostName: string, updateRequest: UpdateRequest, userName: string, veracodeOrganizationId: string, veracodeUserId: string): Promise<GroupResponse> => {
    const groupResponse: GroupResponse = {data: [], status: 200};
    const page = 1;
    const perPage = 20;

    const installedGroupsResponse = await getGroupsByFlag(hostName, updateRequest.privateToken, userName, true, veracodeOrganizationId, page, perPage);

    const installedGroups = installedGroupsResponse.data || [];
    if (installedGroups.length == 0) {
        groupResponse.statusMessage = '';
        return groupResponse;
    }
    const pipelineVariables: PipelineVariable[] = preparePipelineVarFromVeracodeSecrets(updateRequest.veracodeSecrets, updateRequest.region);
    const groups: Group[] = installedGroups?.map((groupEntity) => {
        let group: Group = {
            groupId: groupEntity.groupId,
            name: groupEntity.name,
            path: groupEntity.path,
            veracodeProjectId: groupEntity.veracodeProjectId,
            webhookId: groupEntity.webhookId,
            pipelineVariables
        };

        return group;
    });

    const responseGroups = await updateVeracodeSetup(hostName, updateRequest.privateToken, groups, userName);

    groupResponse.data = responseGroups?.map(({ groupId, name, path, status, statusMessage }) => ({ groupId, name, path, status, statusMessage }));
    return groupResponse;
}


export const updateVeracodeSetup = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {

    //ToDo: Should we only consider to update the setup for success installation groups ? .
    const groupMap = new Map<number, Group>();
    groups.forEach(group => groupMap.set(group.groupId, group));

    const groupsForPipelineVars = groups.map(g => ({ ...g }));
    const groupsForWebhook = groups.map(g => ({ ...g }));

    const [pipelineUpdatedGroups, webhookUpdatedGroups] = await Promise.all([
        updatePipelineVariableOnProject(hostName, privateToken, groupsForPipelineVars, userName),
        updateWebhookHeaderOnGroups(hostName, privateToken, groupsForWebhook, userName),
    ]);

    pipelineUpdatedGroups.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup) mergeStatus(originalGroup, updatedGroup);
    });

    // Merge updates from webhook result
    webhookUpdatedGroups.forEach(updatedGroup => {
        const originalGroup = groupMap.get(updatedGroup.groupId);
        if (originalGroup) mergeStatus(originalGroup, updatedGroup);
    });

    logger.info(`Veracode update process completed for user: ${userName}`);

    // TODO: Convert successfullyGroups to database entity and store in DB
    return groups;
};

export const updatePipelineVariableOnProject = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    const { veracodeProjectName } = appConfig();
    logger.info(`Starting pipeline variable update for ${veracodeProjectName} projects for analytics_host: ${hostName} and user: ${userName}`);

    const results = await Promise.allSettled(
        groups.map(async group => {
            try {
                if (!group.pipelineVariables || !group.veracodeProjectId) {
                    logger.warn(`Skipping group ${group.name} for analytics_host: ${hostName} and user: ${userName} - Missing pipeline variables or ${veracodeProjectName} project Id`);
                    return;
                }
                group?.pipelineVariables?.map(async pipelineVar => {
                    try {
                        const apiRes = await updatePipelineVarOnProject(hostName, privateToken, group.veracodeProjectId!, pipelineVar.key, pipelineVar.value)
                        const { status, data } = apiRes;
                        if (apiRes.status === 200) {
                            group.status = Status.Success;
                            logger.info(`Variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} updated for analytics_host: ${hostName} and user: ${userName}`);
                        } else if (apiRes.status === 404) {
                            const setVarRes = await setPipelineVarOnProject(hostName, privateToken, group.veracodeProjectId!, veracodeProjectName, pipelineVar.key, pipelineVar.value)
                            let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                            if (setVarRes.status === 201) {
                                group.status = Status.Success;
                                logger.info(`Set variable ${pipelineVar.key} for ${veracodeProjectName} in group ${group.name} for analytics_host: ${hostName} and user: ${userName}`);
                            } else {
                                group.status = Status.Failed;
                                if (status === 401) {
                                    errorMessage = 'Invalid Personal Access Token';
                                } else if (status === 403) {
                                    if(errorMessage?.includes("Forbidden")) {
                                        errorMessage = `Update credential is not done on ${group.name} group. User is not the owner.`;
                                    } else if(errorMessage?.includes("insufficient_scope")) {
                                        errorMessage = `Update credential is not done on ${group.name} group. Please provide a Personal Access Token with scope: api.`;    
                                    }
                                }
                                group.statusMessage = errorMessage;
                                logger.error(`Unexpected error while creating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(setVarRes)}`);
                            } 
                        } else {
                            group.status = Status.Failed;
                            let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                            if (status === 401) {
                                errorMessage = 'Invalid Personal Access Token';
                            } else if (status === 403) {
                                if(errorMessage?.includes("Forbidden")) {
                                    errorMessage = `Update credential is not done on ${group.name} group. User is not the owner.`;
                                } else if(errorMessage?.includes("insufficient_scope")) {
                                    errorMessage = `Update credential is not done on ${group.name} group. Please provide a Personal Access Token with scope: api.`;    
                                }
                            }
                            group.statusMessage = errorMessage;
                            logger.error(`Unexpected error while updating ${pipelineVar.key} variable on the ${veracodeProjectName} project for group ${group.name} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(apiRes)}`);
                        } 
                    } catch (error) {
                        group.status = Status.Failed;
                        group.statusMessage = `Update credential is not done on ${group.name} group.`;
                        logger.error(`Failed to update pipeline variables for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
                    }
                    return group;
                })
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Update credential is not done on ${group.name} group.`;
                logger.error(`Failed to update pipeline variables for group ${group.name} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
            return group;
        })
    );
    const groupResponse = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logger.info(`Updating pipeline variable process completed for analytics_host: ${hostName} and user ${userName}`);
    return groupResponse;
}

export const updateWebhookHeaderOnGroups = async (hostName: string, privateToken: string, groups: Group[], userName: string) => {
    logger.info(`Starting webhook updation for ${groups.length} group(s) for analytics_host: ${hostName} and user ${userName}.`);
    const results = await Promise.allSettled(
        groups.map(async (group) => {
            try {
                const hookRequest = {
                    custom_headers: [
                        {
                            key: appConfig().userPat,
                            value: privateToken
                        }
                    ]
                }
                const response = await updateWebhookHeader(hostName, privateToken, group.groupId, group.webhookId!, hookRequest);
                const { data, status } = response;
                if (status === 200) {
                    group.webhookId = response.data?.id;
                    group.status = Status.Success;
                    logger.info(`Webhook header successfully updated for group ${group.path} of webhookId ${group.webhookId!} for analytics_host: ${hostName} and user: ${userName}.`);
                } else {
                    group.status = Status.Failed;
                    if (status === 404) {
                        group.statusMessage = response?.data?.message?.includes('Group') ? `Group ${group.groupId} not found for group ${group.path}` : `WebhookId ${group.webhookId!} not found for group ${group.path}`;
                        logger.error(`WebhookId ${group.webhookId!} not found for group ${group.path} for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(response)}`);
                    } else {
                        let errorMessage = data?.error ?? data?.error_description ?? data?.message ?? 'Unknown error';
                        if (status === 401) {
                            errorMessage = 'Invalid Personal Access Token';
                        } else if (status === 403) {
                            if(errorMessage?.includes("insufficient_scope")) {
                                errorMessage = `Update webhook is not done on ${group.name} group. Please provide a Personal Access Token with scope: api`;
                            } else if (errorMessage?.includes("Forbidden")) {
                                errorMessage = `Update webhook is not done on ${group.name} group. User is not the owner.`;
                            }
                        }
                        group.statusMessage = errorMessage;
                        logger.error(`Unexpected error while updating webhook header on ${group.path} group for analytics_host: ${hostName} and user: ${userName} : ${JSON.stringify(response)}`);
                    }
                }
            } catch (error) {
                group.status = Status.Failed;
                group.statusMessage = `Update webhook is not done on ${group.name} group.`;
                logger.error(`Exception while updating webhook header for group ${group.path} for analytics_host: ${hostName} and user: ${userName}: ${error instanceof Error ? error.message : String(error)}`);
            }
            return group;
        })
    );
    const groupResponse = results.map((res) => (res.status === 'fulfilled' ? res.value : res.reason));
    logger.info(`Webhook header update process completed for analytics_host: ${hostName} and user ${userName}.`);
    return groupResponse;
};

export const onDemandveracodeScan = async (webhookPayload: any, eventName: any, accessToken: any, veracodeProjectId: any, installationToken: any): Promise<EventResponse> => {
    const eventResponse: EventResponse = { isExecuted: false, statusMessage: '' };
    const { project, repository, object_attributes } = webhookPayload;
    const groupId = project?.namespace;
    const projectId = project?.id;
    const projectPathWithNamespace = project?.path_with_namespace?.split('/').pop();

    logMessage('info', `Processing OnDemand scans for ${eventName} event`);
    try {
        const hostName = getBaseUrl(repository?.homepage);
        const action = object_attributes?.action;
        const targetBranch = project?.default_branch;
        const default_branch = project?.default_branch;
        const repoName = repository?.name;
        const cloneUrl = project?.git_http_url?.replace(hostName, `https://oauth2:${accessToken}@${getHostName(hostName)}`);
        const repoUrl = project?.web_url;
        const pathWithNamespace = project?.path_with_namespace;
        const profileName = getProfileName(pathWithNamespace);
        const veracodeGlobalConfig = await readFile(hostName, appConfig().veracodeConfigFile, accessToken, veracodeProjectId, appConfig().defaultBranch);
        const localveracodeConfig = await readFile(hostName, appConfig().veracodeConfigFile, accessToken, projectId, default_branch);
        deleteKeyFromGlobalConfig(veracodeGlobalConfig);
        const veracodeConfig = merge(veracodeGlobalConfig, localveracodeConfig);
        const defaultRunner = veracodeConfig?.default?.runs_on ?? appConfig().defaultRunner;
        const debug = veracodeConfig?.debug ?? appConfig().defaultDebugValue;
        let branchShaCache = {};
        const scanResults: Promise<EventResponse>[] = [];
        try {
            for (const scanType of Object.keys(veracodeConfig)) {
                let veracodeCommandResult = shouldRunScanTypeForUserCommand(veracodeConfig[scanType], webhookPayload);
                const VeracodeScanComands = await getValidVeracodeScanComand({ veracodeScans: veracodeCommandResult, scanType, hostName, accessToken, projectId, defaultBranch: default_branch, branchShaCache });
                for (let scan of VeracodeScanComands) {
                    scanResults.push(new Promise(async (resolve, reject) => {
                        const veracodeScans = onDemandScanTrigger({ veracodeConfig, scanType, defaultBranch: default_branch, targetBranch, action, defaultRunner, debug });
                        logger.info(`OnDemand Scans are initiating on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) to execute on ${repoName} : ${JSON.stringify(veracodeScans)}`);
                        const pipelineResult = await triggerPipeline(veracodeScans, { eventName, sourceBranch: scan.branch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha: scan.sha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId: '', installationToken, repoUrl, repoPath: projectPathWithNamespace });
                        resolve(pipelineResult);
                    }));
                }
            }
        } catch (error) {
            eventResponse.statusMessage = error instanceof Error ? error.message : String(error);
            logger.error(`Error while executing OnDemand veracode scans on ${repository?.name} repository on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) : ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
            return eventResponse;
        }
        if (scanResults.length != 0) {
            const veracodeScanResult: EventResponse[] = await Promise.all(scanResults)
            eventResponse.statusMessage = veracodeScanResult.map((eventRes: EventResponse) => eventRes.statusMessage).join(' | ');
            return eventResponse;
        }
        eventResponse.statusMessage = `No scans configured to execute veracode scan.`
    } catch (error) {
        eventResponse.statusMessage = `Error while executing OnDemand veracode scans on ${repository?.name} repository on ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken})`;
        logger.error(eventResponse.statusMessage, error);
    }
    return eventResponse;
}

export const veracodeScan = async (webhookPayload: any, eventName: any, accessToken: any, veracodeProjectId: any, installationToken: any): Promise<EventResponse> => {
    const eventResponse: EventResponse = { isExecuted:false, statusMessage:'' };
    const { ref, project, repository, after, object_attributes, total_commits_count } = webhookPayload;
    const groupId = project?.namespace;
    const projectId = project?.id;
    const projectPathWithNamespace = project?.path_with_namespace;
    logMessage('info', `Processing scans for ${eventName} event`);
    try {
        const hostName = getBaseUrl(repository?.homepage);
        const sourceBranch = eventName == appConfig().pushEventName ? extractBranchNamePrefix(ref) : object_attributes?.source_branch;
        const targetBranch = object_attributes?.target_branch;
        const action = object_attributes?.action;
        const commitSha = eventName == appConfig().pushEventName ? after : object_attributes?.state == 'merged' ? object_attributes?.merge_commit_sha : object_attributes?.last_commit?.id;
        const mergeRequestId = eventName == appConfig().pullRequestEventName ? object_attributes?.iid : '';
        const default_branch = project?.default_branch;
        const repoName = repository?.name;
        const cloneUrl = project?.git_http_url?.replace(hostName, `https://oauth2:${accessToken}@${getHostName(hostName)}`);
        const repoUrl = project?.web_url;
        const pathWithNamespace = project?.path_with_namespace;
        const profileName = getProfileName(pathWithNamespace);
        const totalCommitsCount = total_commits_count;
        const projectPathWithNamespace = project?.path_with_namespace?.split('/').pop();

        const veracodeScanEnabled = await shouldRunForRepository(hostName, appConfig().veracodeRepoListConfigFile, accessToken!, veracodeProjectId!, appConfig().defaultBranch, pathWithNamespace);
        if (!veracodeScanEnabled) {
            eventResponse.statusMessage = `Processing skipped for event: ${eventName} - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken}) - namespace: ${pathWithNamespace} not in repository configuration list.`;
            logger.warn(eventResponse.statusMessage);
            return eventResponse;
        }

        const veracodeScans = await verifyConfig({ eventName, sourceBranch, targetBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, action, projectId, totalCommitsCount });
        if (veracodeScans.length === 0) {
            eventResponse.statusMessage = `Processing was skipped on ${eventName} event because no veracode scan is configured for ${repoName} repository.`;
            logger.warn(eventResponse.statusMessage);
            return eventResponse;
        }
        logger.info(`Scans initiated for event: ${eventName} - (projectId: ${projectId}, groupId: ${groupId}, installationId: ${installationToken}) on repository ${repoName}. Scan details: ${JSON.stringify(veracodeScans)}`);
        return await triggerPipeline(veracodeScans, { eventName, sourceBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha: commitSha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId, installationToken, repoUrl, repoPath: projectPathWithNamespace });
       
    } catch (error) {
        eventResponse.statusMessage = `Error while executing veracode scans on ${repository?.name} during ${eventName} event - (projectId: ${projectId}, groupId: ${groupId}, installationToken: ${installationToken})`;
        logger.error(eventResponse.statusMessage, error);
    }
    return eventResponse;
}

export const verifyConfig = async ({ eventName, sourceBranch, targetBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, action, projectId, totalCommitsCount }: any): Promise<VeracodeScans[]> => {
    const eventInfo: EventInfo = {
        eventName: eventName,
        sourceBranch: sourceBranch,
        defaultBranch: default_branch,
        targetBranch: targetBranch,
        action: action,
        totalCommitsCount: totalCommitsCount
    };
    logMessage('debug', `eventInfo for ${repoName} repo on ${eventName} event: ${JSON.stringify(eventInfo)}`);
    const veracodeConfig = await readFile(hostName, appConfig().veracodeConfigFile, accessToken, veracodeProjectId, appConfig().defaultBranch);
    const localveracodeConfig = await readFile(hostName, appConfig().veracodeConfigFile, accessToken, projectId, default_branch);
    deleteKeyFromGlobalConfig(veracodeConfig);
    const mergeConfig = merge(veracodeConfig, localveracodeConfig);
    const veracodeScans = await scansToTrigger(mergeConfig, eventInfo);
    if (veracodeScans.length === 0) {
        logMessage('warn', `Processing was skipped on ${eventName} event because no veracode scan is configured for ${repoName} repository.`);
        return [];
    }
    return veracodeScans;
}

export const triggerPipeline = async (veracodeScans: VeracodeScans[], { eventName, sourceBranch, default_branch, accessToken, veracodeProjectId, hostName, repoName, sha, projectId, cloneUrl, profileName, targetBranch, mergeRequestId, installationToken, repoUrl, repoPath }: any): Promise<EventResponse> => {
    const eventResponse: EventResponse = { isExecuted:false, statusMessage:'' };
    try {
        const addBreakBuildOnError = (veracodeScan: VeracodeScans, variables: any[]) => {
            if (veracodeScan.breakBuildOnError) {
                variables.push({ "key": appConfig().breakBuildOnErr, "value": true });
                variables.push({ "key": appConfig().userErrMessage, "value": veracodeScan.errorMessage });
            }
        };

        const addBreakBuildOnPolicyFinding = (veracodeScan: VeracodeScans, variables: any[]) => {
            if (veracodeScan.breakBuildOnPolicyFinding) {
                variables.push({ "key": appConfig().breakBuildOnFinding, "value": true });
            }
        };
        const addBreakBuildOnInvalidPolicy = (veracodeScan: VeracodeScans, variables: any[]) => {
            if (veracodeScan.breakBuildOnInvalidPolicy) {
                variables.push({ "key": appConfig().breakBuildOnInvalidPolicy, "value": true });
            }
        };
        const addCreateIssue = (veracodeScan: VeracodeScans, variables: any[]) => {
            if (veracodeScan.createIssue) {
                variables.push({ "key": appConfig().createIssue, "value": true });
            }
        };
        const baseUrl = appConfig().webhookURL.replace('/event', '')
        for (const veracodeScan of veracodeScans) {
            let variables: any = [];
            const triggerReq = {
                "ref": appConfig().defaultBranch,
                "variables": variables
            };
            let executedScanName = '';
            if(appConfig().gitlabHost != hostName)
            variables.push({ "key": appConfig().defaultRunnerKey, "value": veracodeScan.defaultRunner });
            variables.push({ "key": appConfig().debug, "value": veracodeScan.debug });
            variables.push({ "key": appConfig().repoName, "value": repoName });
            variables.push({ "key": appConfig().commitSha, "value": sha });
            variables.push({ "key": appConfig().userProjectId, "value": projectId });
            variables.push({ "key": appConfig().sourceBranch, "value": sourceBranch });
            variables.push({ "key": appConfig().cloneUrl, "value": cloneUrl });
            variables.push({ "key": appConfig().profileName, "value": veracodeScan.profileName || profileName });
            variables.push({ "key": appConfig().privateToken, "value": accessToken });
            variables.push({ "key": appConfig().baseUrl, "value": baseUrl });
            variables.push({ "key": appConfig().eventName, "value": eventName });
            variables.push({ "key": appConfig().mergeRequestId, "value": mergeRequestId });
            variables.push({ "key": appConfig().userInstallationToken, "value": installationToken });
            variables.push({ "key": appConfig().repoUrl, "value": repoUrl });
            variables.push({ "key": appConfig().repoPath, "value": repoPath });
            if(veracodeScan.predependency_command){
                variables.push({ "key": appConfig().predependencyCommand, "value": veracodeScan.predependency_command });
            }
            if (veracodeScan.executePipelineScan) {
                variables.push({ "key": appConfig().pipelineScanVar, "value": true });
                variables.push({ "key": appConfig().policyName, "value": veracodeScan.policy });
                variables.push({ "key": appConfig().filterMitigatedFlaws, "value": veracodeScan.filterMitigatedFlaws });
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Pipeline';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            } else if (veracodeScan.executePolicyScan) {
                variables.push({ "key": appConfig().policyScanVar, "value": true });
                variables.push({ "key": appConfig().policyName, "value": veracodeScan.policy });
                if (appConfig().pullRequestEventName == eventName) {
                    variables.find((variable: any) => variable.key === appConfig().sourceBranch).value = targetBranch;
                }
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Policy';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            } else if (veracodeScan.executeSandboxScan) {
                variables.push({ "key": appConfig().sandboxScanVar, "value": true });
                variables.push({ "key": appConfig().policyName, "value": veracodeScan.policy });
                addBreakBuildOnInvalidPolicy(veracodeScan, variables);
                executedScanName = 'Sandbox';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            } else if (veracodeScan.executeRemoveSandboxScan) {
                variables.push({ "key": appConfig().removeSandboxScanVar, "value": true });
                executedScanName = 'Remove Sandbox';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            } else if (veracodeScan.executeScaScan) {
                variables.push({ "key": appConfig().scaScanVar, "value": true });
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                addCreateIssue(veracodeScan, variables);
                executedScanName = 'Sca';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            } else if (veracodeScan.executeIacScan) {
                addBreakBuildOnPolicyFinding(veracodeScan, variables);
                addBreakBuildOnError(veracodeScan, variables);
                variables.push({ "key": appConfig().iacScanVar, "value": true });
                variables.push({"key": appConfig().policyName,"value":veracodeScan.policy})
                executedScanName = 'Iac';
                logMessage('info', `Trigger ${executedScanName} scan repo ${repoName} : ${JSON.stringify(triggerReq)}`);
            }
            const pipelineResponse = await post(`${hostName}/api/v4/projects/${veracodeProjectId}/pipeline`, triggerReq, { Authorization: `Bearer ${accessToken}` });
            const pipelineResponseInfo = pipelineResponse?.data;
            if (pipelineResponse?.status == 201) {
                delete pipelineResponseInfo?.user;
            }
            eventResponse.isExecuted = pipelineResponse?.status == 201;
            eventResponse.statusMessage = `${executedScanName} triggered ${pipelineResponse?.status == 201 ? 'successfully' : 'failed'} on ${eventName} event on ${repoName} repo.`;
            logger.info(`${eventResponse.statusMessage} : ${JSON.stringify(pipelineResponseInfo)}`);
        }
    } catch (error) {
        eventResponse.statusMessage = `Error while triggering pipeline for ${repoName} : error : ${error}`;
        logger.error(eventResponse.statusMessage)
        return eventResponse;
    }
    return eventResponse;
}

export const getShaByBranch = async (hostName: string, privateToken: any, branch: string, projectId: number) => {
    try {
        const response: any = await get(`${hostName}/api/v4/projects/${projectId}/repository/branches/${branch}`, { Authorization: `Bearer ${privateToken}` });
        return response.commit.id;
    }
    catch (error) {
        logMessage('warn', `Error in getting the branch commit id: ${branch}`);
        return false;
    }
}

export const getValidVeracodeScanComand = async ({ veracodeScans, scanType, hostName, accessToken, projectId, defaultBranch, branchShaCache }: any) => {
    for await (const veracodeScan of veracodeScans) {
        veracodeScan.scanType = scanType;
        if (veracodeScan.branch == 'default_branch') {
            let sha = await getShaFromCacheOrApi(hostName, accessToken, defaultBranch, projectId, branchShaCache);
            veracodeScan.branch = defaultBranch
            veracodeScan.sha = sha;
        } else {
            let sha = await getShaFromCacheOrApi(hostName, accessToken, veracodeScan.branch, projectId, branchShaCache);
            if (!sha) {
                sha = await getShaFromCacheOrApi(hostName, accessToken, defaultBranch, projectId, branchShaCache);
                veracodeScan.branch = defaultBranch
            }
            veracodeScan.sha = sha;
        }
    }
    return veracodeScans;
}

export const getShaFromCacheOrApi = async (hostName: string, accessToken: any, branch: string, projectId: number, branchShaCache: any) => {
    const cacheKey = `${projectId}-${branch}`;
    if (branchShaCache[cacheKey]) {
        return branchShaCache[cacheKey]; // Return cached result
    }
    let sha = await getShaByBranch(hostName, accessToken, branch, projectId);
    if (!sha) {
        return false;
    }
    branchShaCache[cacheKey] = sha;
    return sha;
};

export const validateVeracodeCredential = async (userName: string, veracodeApiId: string, veracodeApiKey: string, region: Region): Promise<GroupResponse> => {
        logger.info(`Starting validation of Veracode credentials for userName: ${userName}`);
    const groupResponse: GroupResponse = { data: [], status: 200 };
    const { selfUserUri, veracodeEuBaseUri, veracodeUsBaseUri, veracodeComBaseUri } = appConfig();
    const scaAgentUrlMap: Record<Region, string> = {
            [Region.EU]: veracodeEuBaseUri,
            [Region.US]: veracodeUsBaseUri,
            [Region.COM]: veracodeComBaseUri
    };
    const response = await validateVeracodeCreds(veracodeApiId, veracodeApiKey, scaAgentUrlMap[region], selfUserUri, userName);
    logger.debug(`Validation response for ${userName} user: ${JSON.stringify(response)}`);
    if (response?.status === HttpStatusCode.Unauthorized) {
            groupResponse.status = response?.status || HttpStatusCode.Unauthorized;
            groupResponse.statusMessage = `Veracode credentials are not valid`;
        logger.error(`Veracode credentials are not valid for ${userName} user:: ${JSON.stringify(response?.error)}`);
    } else if (response.status === HttpStatusCode.Ok) {
            const expirationDate = response?.data?.api_credentials?.expiration_ts ? new Date(response?.data?.api_credentials?.expiration_ts) : null;
            const currentDate = new Date();
            if (expirationDate && expirationDate < currentDate) {
                logger.error(`Veracode credentials have expired on ${expirationDate} for ${userName} user`);
                groupResponse.status = HttpStatusCode.Unauthorized;
                groupResponse.statusMessage = `Veracode credentials is expired`;
            }
            groupResponse.statusMessage = `Veracode credentials are valid`;
    } else {
            logger.error(`Something went wrong while validating veracode credentials for ${userName} user: ${JSON.stringify(response?.error)}`);
        groupResponse.status = HttpStatusCode.BadRequest;
        groupResponse.statusMessage = `Something went wrong while validating veracode credentials.`;
    }
    return groupResponse;
}

export const getHostByVeracodeOrgId = async (veracodeOrganizationId: string) => {
    try {
        const hosts = await fetchHostByVeracodeOrgId(veracodeOrganizationId);
        return {
            status: HttpStatusCode.Ok,
            data: hosts
        };
    } catch (error) {
        return {
            status: HttpStatusCode.InternalServerError,
            message: 'Failed to retrieve host details due to an unexpected error.',
            error: error instanceof Error ? error.message : String(error),
            data: []
        };
    }
}

export async function checkHostExists(hostname: string): Promise<HostReachableResult> {
        const result = await isHostExists(hostname);
        if (result.isHostExists) {
            return {
                status: HttpStatusCode.Ok,
                isHostExists: true,
                message: result.message ?? 'Host is reachable.',
            };
        }
        return {
            status: result.status ?? HttpStatusCode.ServiceUnavailable,
            isHostExists: false,
            message: result.message ?? 'Host is not reachable.',
        };
    }
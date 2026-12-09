import { HttpStatusCode } from "axios";
import { logger } from "../utils/logging";
import { RestUtil } from "../utils/RestUtil";
import {appConfig} from "../config/config";
import { checkIfVeracodeUser, validateVeracodeUserEmail, checkRS1Group } from "./veracodeUsers";

export const createAndImportVeracodeProject = async (hostName: string, accessToken: string, groupId: number, groupPath: string | undefined, veracodeRepoName: string, veracodeRepoPath: string, importUrl: string) => {
    const url = `https://${hostName}/api/v4/projects`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    const payload = {
        description: "Repository which includes the required configuration files for the Veracode Gitlab App",
        name: veracodeRepoName,
        path: veracodeRepoPath,
        namespace_id: groupId,
        import_url: importUrl
    }

    try {
        const response = await RestUtil.post(url, payload, headers);
        return response;
    } catch (error) {
        logger.error(`Error while calling the create project api for ${JSON.stringify(groupPath)} group to create ${JSON.stringify(veracodeRepoName)} project`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project`,
        }
    }
}

export const createVeracodeProject = async (hostName: string, accessToken: string, groupId: number, groupPath: string | undefined, veracodeRepoName: string, veracodeRepoPath: string) => {
    const url = `https://${hostName}/api/v4/projects`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    const payload = {
        description: "Repository which includes the required configuration files for the Veracode Gitlab App",
        name: veracodeRepoName,
        path: veracodeRepoPath,
        namespace_id: groupId
    }

    try {
        const response = await RestUtil.post(url, payload, headers);
        return response;
    } catch (error) {
        logger.error(`Error while calling the create project api for ${JSON.stringify(groupPath)} group to create ${JSON.stringify(veracodeRepoName)} project for ${JSON.stringify(hostName)}`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project`,
        }
    }
}

export const updateVeracodeProject = async (hostName: string, accessToken: string, groupPath: string | undefined, projectId: number, veracodeRepoName: string) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    const payload = {
        restrict_user_defined_variables: true,
        ci_pipeline_variables_minimum_override_role: "developer"
    }

    try {
        const response = await RestUtil.put(url, payload, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the update project api for ${JSON.stringify(groupPath)} group to update ${JSON.stringify(veracodeRepoName)} project`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the update project api for ${groupPath} group to update ${veracodeRepoName} project`,
        }
    }
}

export const setPipelineVarOnProject = async (hostName: string, accessToken: string, projectId: number, projectPath: string, varKey: string, varValue: string) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}/variables`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    const payload = {
        key: varKey,
        value: varValue,
        masked: true
    }

    try {
        const response = await RestUtil.post(url, payload, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the set project pipeline variable for ${JSON.stringify(projectPath)} project to create ${JSON.stringify(varKey)} variable`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the set project pipeline variable for ${projectPath} project to create ${varKey} variable`,
        }
    }
}

export const createWebhook = async (hostName: string, accessToken: string, groupId: number, groupPath: string, hookRequest: any) => {
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.post(url, hookRequest, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the hook api for ${JSON.stringify(groupPath)} group`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the hook api for ${groupPath} group`,
        }
    }
}

export const fetchGitlabUser = async (hostName: string, accessToken: string) => {
    const url = `https://${hostName}/api/v4/user`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.get(url, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the user api for analytics_host: ${JSON.stringify(hostName)}`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the user api`,
        }
    }
}

export const fetchAllGroups = async (hostName: string, accessToken: string, userName: string, page: number, perPage: number, isValidVeracodeUser: boolean, searchQuery?: string, sort?: string, orderBy?: string) => {
    let url = '';

    // If user is in the veracode-users.json file AND veracode-rs-sa1 group exists, validate email and use different API call
    if (isValidVeracodeUser) {
        url = `https://${hostName}/api/v4/groups/${appConfig().veracodeRS1GroupId}/subgroups?min_access_level=${appConfig().veracodeMaintainerAccessLevel}&owned=true&page=${page}&per_page=${perPage}`;
    }
    else {
        // Original behavior for users not in veracode-users.json or if RS1 group doesn't exist
        // Fetch only top-level groups for external users
        url = `https://${hostName}/api/v4/groups?top_level_only=true&min_access_level=${appConfig().ownerAccessLevel}&owned=true&page=${page}&per_page=${perPage}`;
    }

    if (searchQuery) {
        url += `&search=${searchQuery}`;
    }
    
    if (sort) {
        url += `&sort=${sort}`;
    }
    
    if (orderBy) {
        url += `&order_by=${orderBy}`;
    }
    
    logger.info(`fetchAllGroups url : ${JSON.stringify(url)} for analytics_host: ${JSON.stringify(hostName)}`);

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        let response = await RestUtil.get(url, headers);
        response.total = Number(response?.headers['x-total']);
        response.nextPageNumber = Number(response?.headers['x-next-page'])
        return response;
    }
    catch (error) {
        console.log(JSON.stringify(error))
        logger.error(`Error while calling the groups api for the ${JSON.stringify(userName)} user for analytics_host: ${JSON.stringify(hostName)}`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the groups api for the ${userName} user`,
        }
    }
}


export const updateWebhookHeader = async (hostName: string, privateToken: string, groupId: number, hookId: number, hookRequest: any) => {
    logger.info(`Started PAT Update on ${JSON.stringify(groupId)} for Webhook ${JSON.stringify(hookId)}.`);
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks/${hookId}`;
    const headers = {
        Authorization: `Bearer ${privateToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const result = await RestUtil.put(url, hookRequest, headers);
        return result;
    } catch (error) {
        logger.error(`Error while calling the group api for group Id ${JSON.stringify(groupId)} & hook ID ${JSON.stringify(hookId)}.`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the group api for group ${groupId} & hook ID ${hookId}.`,
        }
    }
}

export const updatePipelineVarOnProject = async (hostName: string, privateToken: string, projectId: any, pipelineVariableKey: string, pipelineVariableValue: any) => {
    logger.info(`Started Veracode Credential Update for ${JSON.stringify(projectId)} for ${JSON.stringify(pipelineVariableKey)} for ${JSON.stringify(hostName)} host.`);
    const url = `https://${hostName}/api/v4/projects/${projectId}/variables/${pipelineVariableKey}`;
    const headers = {
        Authorization: `Bearer ${privateToken}`,
        'Content-Type': 'application/json',
    }
    const payload = {
        value: pipelineVariableValue,
    }
    try {
        const result = await RestUtil.put(url, payload, headers);
        return result;
    } catch (error) {
        logger.error(`Error while calling the project api for ${JSON.stringify(projectId)}.`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the hook api for project ${projectId}. `,
        }
    }
}

export const deleteProject = async (hostName: string, accessToken: string, projectId: number) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.delete(url, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the delete project api to delete ${JSON.stringify(projectId)} project for analytics_host: ${JSON.stringify(hostName)}`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: "Error while calling the delete project api to delete ${veracodeRepoName} project",
        }
    }
}

export const deleteWebhook = async (hostName: string, accessToken: string, groupId: number, webhookId: number) => {
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks/${webhookId}`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.delete(url, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the delete webhook api to delete ${JSON.stringify(webhookId)} webhook for analytics_host: ${JSON.stringify(hostName)}`, JSON.stringify(error));
        return {
            status: HttpStatusCode.InternalServerError,
            data: null,
            error: "Error while calling the delete webhook api to delete ${veracodeRepoName} webhook",
        }
    }
}

export const getProjectByPath = async (hostName: string, accessToken: string, groupPath:string, projectPath:string) => {
    const url = `https://${hostName}/api/v4/projects/${groupPath}%2F${projectPath}`;

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.get(url, headers);
        return response;
    }
    catch (error) {
        logger.error(`Error while calling the get project api by path ${JSON.stringify(groupPath)}/${JSON.stringify(projectPath)}`, JSON.stringify(error));
        return {
            status: '500',
            data: null,
            error: `Error while calling the get project api by path ${groupPath}/${projectPath}`,
        }
    }
}
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProjectByPath = exports.deleteWebhook = exports.deleteProject = exports.updatePipelineVarOnProject = exports.updateWebhookHeader = exports.fetchAllGroups = exports.fetchGitlabUser = exports.createWebhook = exports.setPipelineVarOnProject = exports.updateVeracodeProject = exports.createVeracodeProject = exports.createAndImportVeracodeProject = void 0;
const axios_1 = require("axios");
const logging_1 = require("../utils/logging");
const RestUtil_1 = require("../utils/RestUtil");
const config_1 = require("../config/config");
const createAndImportVeracodeProject = async (hostName, accessToken, groupId, groupPath, veracodeRepoName, veracodeRepoPath, importUrl) => {
    const url = `https://${hostName}/api/v4/projects`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const payload = {
        description: "Repository which includes the required configuration files for the Veracode Gitlab App",
        name: veracodeRepoName,
        path: veracodeRepoPath,
        namespace_id: groupId,
        import_url: importUrl
    };
    try {
        const response = await RestUtil_1.RestUtil.post(url, payload, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project`,
        };
    }
};
exports.createAndImportVeracodeProject = createAndImportVeracodeProject;
const createVeracodeProject = async (hostName, accessToken, groupId, groupPath, veracodeRepoName, veracodeRepoPath) => {
    const url = `https://${hostName}/api/v4/projects`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const payload = {
        description: "Repository which includes the required configuration files for the Veracode Gitlab App",
        name: veracodeRepoName,
        path: veracodeRepoPath,
        namespace_id: groupId
    };
    try {
        const response = await RestUtil_1.RestUtil.post(url, payload, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project for ${hostName}`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the create project api for ${groupPath} group to create ${veracodeRepoName} project`,
        };
    }
};
exports.createVeracodeProject = createVeracodeProject;
const updateVeracodeProject = async (hostName, accessToken, groupPath, projectId, veracodeRepoName) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const payload = {
        restrict_user_defined_variables: true,
        ci_pipeline_variables_minimum_override_role: "developer"
    };
    try {
        const response = await RestUtil_1.RestUtil.put(url, payload, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the update project api for ${groupPath} group to update ${veracodeRepoName} project`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the update project api for ${groupPath} group to update ${veracodeRepoName} project`,
        };
    }
};
exports.updateVeracodeProject = updateVeracodeProject;
const setPipelineVarOnProject = async (hostName, accessToken, projectId, projectPath, varKey, varValue) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}/variables`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const payload = {
        key: varKey,
        value: varValue,
        masked: true
    };
    try {
        const response = await RestUtil_1.RestUtil.post(url, payload, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the set project pipeline variable for ${projectPath} project to create ${varKey} variable`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the set project pipeline variable for ${projectPath} project to create ${varKey} variable`,
        };
    }
};
exports.setPipelineVarOnProject = setPipelineVarOnProject;
const createWebhook = async (hostName, accessToken, groupId, groupPath, hookRequest) => {
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.post(url, hookRequest, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the hook api for ${groupPath} group`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the hook api for ${groupPath} group`,
        };
    }
};
exports.createWebhook = createWebhook;
const fetchGitlabUser = async (hostName, accessToken) => {
    const url = `https://${hostName}/api/v4/user`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.get(url, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the user api for analytics_host: ${hostName}`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the user api`,
        };
    }
};
exports.fetchGitlabUser = fetchGitlabUser;
const fetchAllGroups = async (hostName, accessToken, userName, page, perPage, isValidVeracodeUser, searchQuery, sort, orderBy) => {
    let url = '';
    // If user is in the veracode-users.json file AND veracode-rs-sa1 group exists, validate email and use different API call
    if (isValidVeracodeUser) {
        url = `https://${hostName}/api/v4/groups/${(0, config_1.appConfig)().veracodeRS1GroupId}/subgroups?min_access_level=${(0, config_1.appConfig)().veracodeMaintainerAccessLevel}&owned=true&page=${page}&per_page=${perPage}`;
    }
    else {
        // Original behavior for users not in veracode-users.json or if RS1 group doesn't exist
        // Fetch only top-level groups for external users
        url = `https://${hostName}/api/v4/groups?top_level_only=true&min_access_level=${(0, config_1.appConfig)().ownerAccessLevel}&owned=true&page=${page}&per_page=${perPage}`;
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
    logging_1.logger.info(`fetchAllGroups url : ${url} for analytics_host: ${hostName}`);
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        let response = await RestUtil_1.RestUtil.get(url, headers);
        response.total = Number(response?.headers['x-total']);
        response.nextPageNumber = Number(response?.headers['x-next-page']);
        return response;
    }
    catch (error) {
        console.log(error);
        logging_1.logger.error(`Error while calling the groups api for the ${userName} user for analytics_host: ${hostName}`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the groups api for the ${userName} user`,
        };
    }
};
exports.fetchAllGroups = fetchAllGroups;
const updateWebhookHeader = async (hostName, privateToken, groupId, hookId, hookRequest) => {
    logging_1.logger.info(`Started PAT Update on ${groupId} for Webhook ${hookId}.`);
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks/${hookId}`;
    const headers = {
        Authorization: `Bearer ${privateToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const result = await RestUtil_1.RestUtil.put(url, hookRequest, headers);
        return result;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the group api for group Id ${groupId} & hook ID ${hookId}.`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the group api for group ${groupId} & hook ID ${hookId}.`,
        };
    }
};
exports.updateWebhookHeader = updateWebhookHeader;
const updatePipelineVarOnProject = async (hostName, privateToken, projectId, pipelineVariableKey, pipelineVariableValue) => {
    logging_1.logger.info(`Started Veracode Credential Update for ${projectId} for ${pipelineVariableKey} for ${hostName} host.`);
    const url = `https://${hostName}/api/v4/projects/${projectId}/variables/${pipelineVariableKey}`;
    const headers = {
        Authorization: `Bearer ${privateToken}`,
        'Content-Type': 'application/json',
    };
    const payload = {
        value: pipelineVariableValue,
    };
    try {
        const result = await RestUtil_1.RestUtil.put(url, payload, headers);
        return result;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the project api for ${projectId}.`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: `Error while calling the hook api for project ${projectId}. `,
        };
    }
};
exports.updatePipelineVarOnProject = updatePipelineVarOnProject;
const deleteProject = async (hostName, accessToken, projectId) => {
    const url = `https://${hostName}/api/v4/projects/${projectId}`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.delete(url, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the delete project api to delete ${projectId} project for analytics_host: ${hostName}`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: "Error while calling the delete project api to delete ${veracodeRepoName} project",
        };
    }
};
exports.deleteProject = deleteProject;
const deleteWebhook = async (hostName, accessToken, groupId, webhookId) => {
    const url = `https://${hostName}/api/v4/groups/${groupId}/hooks/${webhookId}`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.delete(url, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the delete webhook api to delete ${webhookId} webhook for analytics_host: ${hostName}`, error);
        return {
            status: axios_1.HttpStatusCode.InternalServerError,
            data: null,
            error: "Error while calling the delete webhook api to delete ${veracodeRepoName} webhook",
        };
    }
};
exports.deleteWebhook = deleteWebhook;
const getProjectByPath = async (hostName, accessToken, groupPath, projectPath) => {
    const url = `https://${hostName}/api/v4/projects/${groupPath}%2F${projectPath}`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.get(url, headers);
        return response;
    }
    catch (error) {
        logging_1.logger.error(`Error while calling the get project api by path ${groupPath}/${projectPath}`, error);
        return {
            status: '500',
            data: null,
            error: `Error while calling the get project api by path ${groupPath}/${projectPath}`,
        };
    }
};
exports.getProjectByPath = getProjectByPath;

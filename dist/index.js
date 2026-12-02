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
exports.app = exports.setIsReady = exports.getIsReady = void 0;
const dd_trace_1 = __importDefault(require("dd-trace"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_1 = __importDefault(require("express"));
const config_1 = require("./config/config");
const db_1 = require("./db");
const authenticationService_1 = require("./middlewares/authenticationService");
const service_1 = require("./service/service");
const logging_1 = __importStar(require("./utils/logging"));
const axios_1 = require("axios");
dotenv_1.default.config({ path: ".env.local" });
// This tracer must be kept at the top for Datadog APM to work.
dd_trace_1.default.init();
const app = (0, express_1.default)();
exports.app = app;
const port = (0, config_1.appConfig)().port;
app.use(express_1.default.json({ limit: '50mb' }));
app.use(authenticationService_1.sanitizeRequest);
let isReady = false;
(async () => {
    await (0, db_1.connectDatabase)();
    isReady = true;
    (0, logging_1.default)('info', `${(0, config_1.appConfig)().appName} is ready to run`);
})();
/**
 * This route should ALWAYS go above principal validation in the code. Kubernetes will perform a health check with this
 * route and does not need access to the principal for this.
 */
app.get("/health", (_req, res) => {
    if (isReady) {
        res.status(200).send("Health check ok");
    }
    else {
        res.status(503).send("Health check - not ready");
    }
});
app.post('/groups', authenticationService_1.validatePrincipal, async (req, res) => {
    const principal = (0, authenticationService_1.getPrincipalFromHeaders)(req.headers);
    const claims = await (0, authenticationService_1.getClaimsFromPrincipal)(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const installRequest = req.body;
    const hostname = installRequest?.hostName ? installRequest.hostName : (0, config_1.appConfig)().gitlabHost;
    const userRes = await (0, service_1.fetchGitlabUserByToken)(hostname, installRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logging_1.logger.info(`Fetching GitLab groups from account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    const page = installRequest.page || 1; //ToDo: We need to handle pagination from the UI
    const perPage = installRequest.perPage || 100;
    const response = await (0, service_1.getGroupsByFlag)(hostname, installRequest.privateToken, userRes.username, installRequest.isInstalled, veracodeOrganizationId, page, perPage, installRequest.searchQuery, installRequest.sort, installRequest.orderBy);
    return res.status(200).send({ status: response.status, message: response.statusMessage, data: response.data });
});
app.post('/install', authenticationService_1.validatePrincipal, async (req, res) => {
    const principal = (0, authenticationService_1.getPrincipalFromHeaders)(req.headers);
    const claims = await (0, authenticationService_1.getClaimsFromPrincipal)(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;
    const installRequest = req.body;
    const hostname = installRequest?.hostName ? installRequest.hostName : (0, config_1.appConfig)().gitlabHost;
    const userRes = await (0, service_1.fetchGitlabUserByToken)(hostname, installRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logging_1.logger.info(`Initiating GitLab app configuration on account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    if (installRequest.veracodeSecrets?.VERACODE_API_ID && installRequest.veracodeSecrets?.VERACODE_API_KEY) {
        const validationRes = await (0, service_1.validateVeracodeCredential)(userRes.username, installRequest.veracodeSecrets?.VERACODE_API_ID, installRequest.veracodeSecrets?.VERACODE_API_KEY, installRequest.region);
        if (validationRes.status != axios_1.HttpStatusCode.Ok)
            return res.status(200).send({ status: validationRes.status, message: validationRes.statusMessage, data: [] });
    }
    const groupResponse = await (0, service_1.executeInstallation)(hostname, installRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
    return res.status(200).send(groupResponse);
});
app.put('/updateCredential', authenticationService_1.validatePrincipal, async (req, res) => {
    const principal = (0, authenticationService_1.getPrincipalFromHeaders)(req.headers);
    const claims = await (0, authenticationService_1.getClaimsFromPrincipal)(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;
    const updateRequest = req.body;
    const hostname = updateRequest?.hostName ? updateRequest.hostName : (0, config_1.appConfig)().gitlabHost;
    const userRes = await (0, service_1.fetchGitlabUserByToken)(hostname, updateRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logging_1.logger.info(`Initiating Process to update the credentails for account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    if (updateRequest.veracodeSecrets?.VERACODE_API_ID && updateRequest.veracodeSecrets?.VERACODE_API_KEY) {
        const validationRes = await (0, service_1.validateVeracodeCredential)(userRes.username, updateRequest.veracodeSecrets?.VERACODE_API_ID, updateRequest.veracodeSecrets?.VERACODE_API_KEY, updateRequest.region);
        if (validationRes.status != axios_1.HttpStatusCode.Ok)
            return res.status(200).send({ status: validationRes.status, message: validationRes.statusMessage, data: [] });
    }
    try {
        const response = await (0, service_1.executeUpdateCredentials)(hostname, updateRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
        return res.status(200).send(response);
    }
    catch (error) {
        logging_1.logger.error(`Error while processing update credential flow for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}: `, error);
        res.status(200).send({ data: { message: 'Something went wrong while updating the user credentials' } });
    }
});
app.post('/uninstall', authenticationService_1.validatePrincipal, async (req, res) => {
    const principal = (0, authenticationService_1.getPrincipalFromHeaders)(req.headers);
    const claims = await (0, authenticationService_1.getClaimsFromPrincipal)(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;
    const deleteRequest = req.body;
    const hostname = deleteRequest?.hostName ? deleteRequest.hostName : (0, config_1.appConfig)().gitlabHost;
    const userRes = await (0, service_1.fetchGitlabUserByToken)(hostname, deleteRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logging_1.logger.info(`Initiating GitLab Integration deletion on account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    const response = await (0, service_1.executeUninstallation)(hostname, deleteRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
    return res.status(200).send(response);
});
app.post('/event', async (req, res) => {
    const { headers } = req;
    const eventName = headers['x-gitlab-event'];
    const hostName = headers['x-gitlab-instance'];
    const userPat = headers[(0, config_1.appConfig)().userPat];
    const installationToken = headers[(0, config_1.appConfig)().installationToken];
    const veracodeProjectId = headers[(0, config_1.appConfig)().veracodeProjectId];
    const missingHeaders = [];
    if (!userPat)
        missingHeaders.push((0, config_1.appConfig)().userPat);
    if (!veracodeProjectId) {
        missingHeaders.push((0, config_1.appConfig)().veracodeProjectId);
        (0, logging_1.default)('warn', `Missing header:  ${(0, config_1.appConfig)().veracodeProjectId} for analytics_host: ${hostName}`);
    }
    if (!installationToken) {
        missingHeaders.push((0, config_1.appConfig)().installationToken);
        (0, logging_1.default)('warn', `Missing header: ${(0, config_1.appConfig)().installationToken} for analytics_host: ${hostName}`);
    }
    if (missingHeaders.length > 0) {
        const missingHeader = missingHeaders.join(', ');
        (0, logging_1.default)('error', `Please include the following headers: ${missingHeader} for analytics_host: ${hostName}`);
        return res.status(400).send(`Please include the following headers: ${missingHeader}`);
    }
    try {
        if (eventName === undefined || !(0, config_1.appConfig)().supportedEvents.includes(eventName) || eventName === (0, config_1.appConfig)().commentEventName && !(req.body.object_attributes?.noteable_type === (0, config_1.appConfig)().noteAbleType)) {
            (0, logging_1.default)('warn', `Unsupported ${eventName} event - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}) for analytics_host: ${hostName}`);
            return res.status(200).send(`Unsupported ${eventName} event`);
        }
        if (eventName === (0, config_1.appConfig)().pushEventName && req.body.after === (0, config_1.appConfig)().zeroHash) {
            const branch = req.body.ref.replace('refs/heads/', '');
            (0, logging_1.default)('warn', `Unsupported ${eventName} event for the deleted branch ${branch} - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}) for analytics_host: ${hostName}`);
            return res.status(200).send(`Unsupported ${eventName} event for the deleted branch ${branch}`);
        }
        let eventResponse = {};
        if (eventName == (0, config_1.appConfig)().pushEventName || eventName == (0, config_1.appConfig)().pullRequestEventName) {
            eventResponse = await (0, service_1.veracodeScan)(req.body, eventName, userPat, veracodeProjectId, installationToken);
        }
        else if (eventName == (0, config_1.appConfig)().issueEventName || eventName == (0, config_1.appConfig)().commentEventName) {
            eventResponse = await (0, service_1.onDemandveracodeScan)(req.body, eventName, userPat, veracodeProjectId, installationToken);
        }
        res.status(200).send(eventResponse.statusMessage);
    }
    catch (error) {
        (0, logging_1.default)('error', `Error executing Veracode scans for analytics_host: ${hostName} for ${eventName} event - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}): ${error}`);
        res.status(200).send('Error : Something went wrong while executing Veracode scans');
    }
});
app.get('/api/v1/validate/:hostName', authenticationService_1.validatePrincipal, async (req, res) => {
    const { hostName } = req.params;
    logging_1.logger.info(`Initiating process to verify app exist or not for analytics_host: ${hostName}.`);
    try {
        let response = {};
        if (!hostName) {
            response = {
                status: axios_1.HttpStatusCode.BadRequest,
                message: 'Bad Request: hostName parameter is missing'
            };
            return res.status(axios_1.HttpStatusCode.NotFound).send(response);
        }
        response = await (0, service_1.checkHostExists)(hostName);
        return res.status(axios_1.HttpStatusCode.Ok).send(response);
    }
    catch (error) {
        logging_1.logger.error(`Error occurred while verifying app exist or not for analytics_host: ${hostName}: ${error}`);
        return res.status(axios_1.HttpStatusCode.Ok).send({
            status: axios_1.HttpStatusCode.InternalServerError,
            message: `Internal server error while checking app existence for ${hostName} host`,
            error: error instanceof Error ? error.message : String(error),
        });
    }
});
app.get('/hosts', authenticationService_1.validatePrincipal, async (req, res) => {
    const principal = (0, authenticationService_1.getPrincipalFromHeaders)(req.headers);
    const claims = await (0, authenticationService_1.getClaimsFromPrincipal)(principal);
    let veracodeOrganizationId = claims?.sub?.organizationId;
    logging_1.logger.info(`Processing request to retrieve hostnames for analytics_organization_id: ${veracodeOrganizationId}`);
    try {
        const response = await (0, service_1.getHostByVeracodeOrgId)(veracodeOrganizationId);
        return res.status(axios_1.HttpStatusCode.Ok).send(response);
    }
    catch (error) {
        logging_1.logger.error('error', `Error finding Veracode scans on - (analytics_organization_id: ${veracodeOrganizationId}): ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
        res.status(200).send({ data: { message: 'Something went wrong while retrieving hostnames' } });
    }
});
app.use(function (err, _req, res, _next) {
    console.log("Hit error handler with ", err);
    let status = 500;
    if (err.message == authenticationService_1.PRINCIPAL_UNAUTHORIZED) {
        status = 403;
    }
    res.status(status).json({ errorMessage: err.message });
});
app.listen(port, () => {
    (0, logging_1.default)('info', `Server is running at http://localhost:${port}`);
});
// Getter and setter to manipulate _isReady for testing purposes
const getIsReady = () => isReady;
exports.getIsReady = getIsReady;
const setIsReady = (ready) => {
    isReady = ready;
};
exports.setIsReady = setIsReady;

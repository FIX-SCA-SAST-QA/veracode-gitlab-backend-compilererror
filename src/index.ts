import tracer from "dd-trace";
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { appConfig } from './config/config';
import { connectDatabase } from './db';
import { getClaimsFromPrincipal, getPrincipalFromHeaders, PRINCIPAL_UNAUTHORIZED, sanitizeRequest, validatePrincipal } from './middlewares/authenticationService';
import { DeleteRequest, EventResponse, GroupResponse, HostReachableResult, InstallRequest, UpdateRequest } from "./model/Veracode";
import { executeInstallation, executeUninstallation, executeUpdateCredentials, fetchGitlabUserByToken, getGroupsByFlag, onDemandveracodeScan, validateVeracodeCredential, veracodeScan, getHostByVeracodeOrgId, checkHostExists } from './service/service';
import logMessage, { logger } from './utils/logging';
import { HttpStatusCode } from "axios";

dotenv.config({ path: ".env.local" });

// This tracer must be kept at the top for Datadog APM to work.
tracer.init();
const app = express();
const port = appConfig().port;

app.use(express.json({ limit: '50mb' }));
app.use(sanitizeRequest);

let isReady = false;
(async () => {
    await connectDatabase();
    isReady = true;
    logMessage('info', `${appConfig().appName} is ready to run`);
})();

/**
 * This route should ALWAYS go above principal validation in the code. Kubernetes will perform a health check with this
 * route and does not need access to the principal for this.
 */
app.get("/health", (_req, res) => {
    if (isReady) {
        res.status(200).send("Health check ok");
    } else {
        res.status(503).send("Health check - not ready");
    }
});

app.post('/groups', validatePrincipal, async (req: Request, res: Response) => {
    const principal = getPrincipalFromHeaders(req.headers);
    const claims = await getClaimsFromPrincipal(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;

    const installRequest: InstallRequest = req.body;
    const hostname = installRequest?.hostName ? installRequest.hostName: appConfig().gitlabHost;

    const userRes = await fetchGitlabUserByToken(hostname, installRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logger.info(`Fetching GitLab groups from account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);

    const page = installRequest.page || 1;//ToDo: We need to handle pagination from the UI
    const perPage = installRequest.perPage || 100;
    const response = await getGroupsByFlag(hostname, installRequest.privateToken, userRes.username, installRequest.isInstalled, veracodeOrganizationId, page, perPage, installRequest.searchQuery, installRequest.sort, installRequest.orderBy );

    return res.status(200).send({ status: response.status, message: response.statusMessage, data: response.data });
});

app.post('/install', validatePrincipal, async (req: Request, res: Response) => {
    const principal = getPrincipalFromHeaders(req.headers);
    const claims = await getClaimsFromPrincipal(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;

    const installRequest: InstallRequest = req.body;
    const hostname = installRequest?.hostName ? installRequest.hostName: appConfig().gitlabHost;

    const userRes = await fetchGitlabUserByToken(hostname, installRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logger.info(`Initiating GitLab app configuration on account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    if(installRequest.veracodeSecrets?.VERACODE_API_ID && installRequest.veracodeSecrets?.VERACODE_API_KEY){
        const validationRes: GroupResponse  = await validateVeracodeCredential(userRes.username, installRequest.veracodeSecrets?.VERACODE_API_ID, installRequest.veracodeSecrets?.VERACODE_API_KEY, installRequest.region);
        if(validationRes.status != HttpStatusCode.Ok) 
            return res.status(200).send({ status: validationRes.status, message: validationRes.statusMessage, data: [] });
    }
    const groupResponse: GroupResponse = await executeInstallation(hostname, installRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
    return res.status(200).send(groupResponse);
});

app.put('/updateCredential', validatePrincipal, async (req: Request, res: Response) => {
    const principal = getPrincipalFromHeaders(req.headers);
    const claims = await getClaimsFromPrincipal(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;

    const updateRequest: UpdateRequest = req.body;
    const hostname = updateRequest?.hostName ? updateRequest.hostName: appConfig().gitlabHost;

    const userRes = await fetchGitlabUserByToken(hostname, updateRequest.privateToken);

    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }

    logger.info(`Initiating Process to update the credentails for account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    if(updateRequest.veracodeSecrets?.VERACODE_API_ID && updateRequest.veracodeSecrets?.VERACODE_API_KEY){
        const validationRes: GroupResponse  = await validateVeracodeCredential(userRes.username, updateRequest.veracodeSecrets?.VERACODE_API_ID, updateRequest.veracodeSecrets?.VERACODE_API_KEY, updateRequest.region);
        if(validationRes.status != HttpStatusCode.Ok) 
            return res.status(200).send({ status: validationRes.status, message: validationRes.statusMessage, data: [] });
    }

    try {
        const response = await executeUpdateCredentials(hostname, updateRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
        return res.status(200).send(response);
    } catch (error) {
        logger.error(`Error while processing update credential flow for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}: `, error);
        res.status(200).send({ data: { message: 'Something went wrong while updating the user credentials' } });
    }
})

app.post('/uninstall', validatePrincipal, async (req: Request, res: Response) => {
    const principal = getPrincipalFromHeaders(req.headers);
    const claims = await getClaimsFromPrincipal(principal);
    const veracodeOrganizationId = claims?.sub?.organizationId;
    const veracodeUserId = claims?.sub?.userId;

    const deleteRequest: DeleteRequest = req.body;
    const hostname = deleteRequest?.hostName ? deleteRequest.hostName: appConfig().gitlabHost;

    const userRes = await fetchGitlabUserByToken(hostname, deleteRequest.privateToken);
    if (userRes?.username == null) {
        return res.status(200).send({ status: userRes.status, message: userRes.statusMessage, data: [] });
    }
    logger.info(`Initiating GitLab Integration deletion on account: ${userRes?.username} for analytics_host: ${hostname} and analytics_organization_id: ${veracodeOrganizationId}.`);
    const response: GroupResponse = await executeUninstallation(hostname, deleteRequest, userRes.username, veracodeOrganizationId, veracodeUserId);
    return res.status(200).send(response);
});

app.post('/event', async (req: Request, res: Response) => {
    const { headers } = req;
    const eventName = headers['x-gitlab-event'];
    const hostName = headers['x-gitlab-instance'];
    const userPat = headers[appConfig().userPat];
    const installationToken = headers[appConfig().installationToken];
    const veracodeProjectId = headers[appConfig().veracodeProjectId];
    const missingHeaders = [];
    if (!userPat) missingHeaders.push(appConfig().userPat);
    if (!veracodeProjectId) {
        missingHeaders.push(appConfig().veracodeProjectId);
        logMessage('warn', `Missing header:  ${appConfig().veracodeProjectId} for analytics_host: ${hostName}`);
    }
    if (!installationToken) {
        missingHeaders.push(appConfig().installationToken);
        logMessage('warn', `Missing header: ${appConfig().installationToken} for analytics_host: ${hostName}`);
    }

    if (missingHeaders.length > 0) {
        const missingHeader = missingHeaders.join(', ');
        logMessage('error', `Please include the following headers: ${missingHeader} for analytics_host: ${hostName}`);
        return res.status(400).send(`Please include the following headers: ${missingHeader}`);
    }

    try {
        if (eventName === undefined || !appConfig().supportedEvents.includes(eventName as string) || eventName === appConfig().commentEventName && !(req.body.object_attributes?.noteable_type === appConfig().noteAbleType)) {
            logMessage('warn', `Unsupported ${eventName} event - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}) for analytics_host: ${hostName}`);
            return res.status(200).send(`Unsupported ${eventName} event`);
        }
        if (eventName === appConfig().pushEventName && req.body.after === appConfig().zeroHash) {
            const branch = req.body.ref.replace('refs/heads/', '');
            logMessage('warn', `Unsupported ${eventName} event for the deleted branch ${branch} - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}) for analytics_host: ${hostName}`);
            return res.status(200).send(`Unsupported ${eventName} event for the deleted branch ${branch}`);
        }
        let eventResponse: EventResponse = {};
        if (eventName == appConfig().pushEventName || eventName == appConfig().pullRequestEventName) {
            eventResponse = await veracodeScan(req.body, eventName, userPat, veracodeProjectId, installationToken);
        } else if (eventName == appConfig().issueEventName || eventName == appConfig().commentEventName) {
            eventResponse = await onDemandveracodeScan(req.body, eventName, userPat, veracodeProjectId, installationToken);
        }
        res.status(200).send(eventResponse.statusMessage);
    } catch (error) {
        logMessage('error', `Error executing Veracode scans for analytics_host: ${hostName} for ${eventName} event - (veracodeProjectId: ${veracodeProjectId}, installationToken:${installationToken}): ${error}`);
        res.status(200).send('Error : Something went wrong while executing Veracode scans');
    }
});

app.get('/api/v1/validate/:hostName', validatePrincipal, async (req: Request, res: Response) => {
    const { hostName } = req.params;
    logger.info(`Initiating process to verify app exist or not for analytics_host: ${hostName}.`);

    try {
        let response : HostReachableResult = {}
        if (!hostName) {
            response = {
                status: HttpStatusCode.BadRequest,
                message: 'Bad Request: hostName parameter is missing'
            }
            return res.status(HttpStatusCode.NotFound).send(response);
        }
        response  =  await checkHostExists(hostName)
        return res.status(HttpStatusCode.Ok).send(response);
    } catch (error) {
        logger.error(`Error occurred while verifying app exist or not for analytics_host: ${hostName}: ${error}`);
        return res.status(HttpStatusCode.Ok).send({
            status: HttpStatusCode.InternalServerError,
            message: `Internal server error while checking app existence for ${hostName} host`,
            error: error instanceof Error ? error.message : String(error),
        });
    }
});

app.get('/hosts', validatePrincipal ,async (req, res) => {
    const principal = getPrincipalFromHeaders(req.headers);
    const claims = await getClaimsFromPrincipal(principal);
    let veracodeOrganizationId = claims?.sub?.organizationId;

    logger.info(`Processing request to retrieve hostnames for analytics_organization_id: ${veracodeOrganizationId}`);
    try {
        const response = await getHostByVeracodeOrgId(veracodeOrganizationId);
        return res.status(HttpStatusCode.Ok).send(response);
    } catch (error) {
        logger.error('error', `Error finding Veracode scans on - (analytics_organization_id: ${veracodeOrganizationId}): ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
        res.status(200).send({ data: { message: 'Something went wrong while retrieving hostnames' } });
    }
});

app.use(function (
    err: Error,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void {
    console.log("Hit error handler with ", err);
    let status = 500;
    if (err.message == PRINCIPAL_UNAUTHORIZED) {
        status = 403;
    }
    res.status(status).json({ errorMessage: err.message });
});


app.listen(port, () => {
    logMessage('info', `Server is running at http://localhost:${port}`);
});

// Getter and setter to manipulate _isReady for testing purposes
export const getIsReady = () => isReady;
export const setIsReady = (ready: boolean) => {
    isReady = ready;
};

export { app };

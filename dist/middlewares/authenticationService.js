"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeRequest = exports.PRINCIPAL_VERSIONS = exports.PRINCIPAL_UNAUTHORIZED = exports.PRINCIPAL_HEADER_MISSING_ERR = exports.PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR = exports.PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR = void 0;
exports.getClaimsFromPrincipal = getClaimsFromPrincipal;
exports.getPrincipalFromHeaders = getPrincipalFromHeaders;
exports.isAuthorized = isAuthorized;
exports.validatePrincipal = validatePrincipal;
const node_principal_1 = require("@repo-tools/node-principal");
const dotenv_1 = require("dotenv");
const logging_1 = __importDefault(require("../utils/logging"));
const he_1 = require("he");
(0, dotenv_1.config)({ path: ".env.local" });
const config_1 = require("../config/config");
const PRINCIPAL_HEADER_MISSING_ERR = "Principal missing";
exports.PRINCIPAL_HEADER_MISSING_ERR = PRINCIPAL_HEADER_MISSING_ERR;
const PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR = "Principal claims is missing a userId";
exports.PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR = PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR;
const PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR = "Principal claims is missing an organizationId";
exports.PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR = PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR;
const PRINCIPAL_UNAUTHORIZED = "Principal is not authorized to access this";
exports.PRINCIPAL_UNAUTHORIZED = PRINCIPAL_UNAUTHORIZED;
// Currently only one version and implementation
const PRINCIPAL_VERSIONS = ["1"];
exports.PRINCIPAL_VERSIONS = PRINCIPAL_VERSIONS;
const PRINCIPAL_HEADER_KEY = "X-AUTH-TOKEN";
if (!process.env.PRINCIPAL_SECRET_OR_PUBLIC_KEY)
    throw new Error("Missing environment variable PRINCIPAL_SECRET_OR_PUBLIC_KEY");
const PRINCIPAL_SECRET_OR_PUBLIC_KEY = process.env.PRINCIPAL_SECRET_OR_PUBLIC_KEY;
/**
 * Get Claims from Principal. If userId or organizationId are missing from the principal,
 * then throw error.
 */
async function getClaimsFromPrincipal(principal) {
    const claims = await (0, node_principal_1.getClaims)(principal, PRINCIPAL_SECRET_OR_PUBLIC_KEY, PRINCIPAL_VERSIONS);
    if (!claims.sub.userId)
        throw new Error(PRINCIPAL_CLAIMS_MISSING_USER_ID_ERR);
    if (!claims.sub.organizationId)
        throw new Error(PRINCIPAL_CLAIMS_MISSING_ORGANIZATION_ID_ERR);
    return claims;
}
/**
 * Returns if the user is authorized based on their claims.
 * @param claims the user's claims (from their principal)
 * @returns true if authorized, otherwise false
 */
function isAuthorized(claims) {
    return !!(claims?.sub?.permissions?.includes("repoScanDiscovery") &&
        claims?.sub?.features?.includes("ENABLE_REPO_SCANNING"));
}
/**
 * Get Principal from IncomingHttpHeaders.
 */
function getPrincipalFromHeaders(headers) {
    const { principalValue } = (0, config_1.appConfig)();
    if (principalValue)
        return principalValue;
    let principal = headers[PRINCIPAL_HEADER_KEY.toUpperCase()] ||
        headers[PRINCIPAL_HEADER_KEY.toLowerCase()];
    if (!principal)
        throw new Error(PRINCIPAL_HEADER_MISSING_ERR);
    if (Array.isArray(principal))
        principal = principal[0];
    return principal;
}
/**
 * Express middleware to ensure that the principal is valid and has permission
 * to access the app. If it isn't, it throws a 403 error. If PRINCIPAL_OVERRIDE
 * is set as an env variable it will override what's passed in headers. See README
 * for more information about using PRINCIPAL_OVERRIDE.
 */
async function validatePrincipal(req, _res, next) {
    try {
        const principal = getPrincipalFromHeaders(req.headers);
        const claims = await getClaimsFromPrincipal(principal);
        const authorized = isAuthorized(claims);
        if (authorized) {
            (0, logging_1.default)('info', `Authenticated username: ${claims.sub.username} userId: ${claims.sub.userUuid}|${claims.sub.userId} orgId: ${claims.sub.organizationUuid}|${claims.sub.organizationId} orgName: ${claims.sub.organizationName}`);
            next();
        }
        else {
            next(new Error(PRINCIPAL_UNAUTHORIZED));
        }
    }
    catch (error) {
        (0, logging_1.default)('warn', error);
        next(new Error(PRINCIPAL_UNAUTHORIZED));
    }
}
const sanitizeRequest = (req, res, next) => {
    const sanitizeObject = (obj) => {
        for (let key in obj) {
            if (obj.hasOwnProperty(key) && typeof obj[key] === 'string') {
                obj[key] = (0, he_1.encode)(obj[key]);
            }
        }
    };
    sanitizeObject(req.body);
    sanitizeObject(req.query);
    sanitizeObject(req.params);
    next();
};
exports.sanitizeRequest = sanitizeRequest;

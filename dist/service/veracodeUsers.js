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
exports.checkRS1Group = exports.validateVeracodeUserEmail = exports.checkIfVeracodeUser = void 0;
const axios_1 = require("axios");
const logging_1 = require("../utils/logging");
const RestUtil_1 = require("../utils/RestUtil");
const fs = __importStar(require("fs-extra"));
const apiServices_1 = require("./apiServices");
/**
 * Veracode Users Service
 *
 * This service handles functionality specific to internal Veracode users.
 * It provides methods to:
 * - Check if a user is a Veracode user (listed in veracode-users.json)
 * - Validate user email addresses
 * - Fetch subgroups for internal groups (e.g., veracode-rs-sa1)
 * - Handle special group processing for internal users
 */
/**
 * Checks if a user is listed in the veracode-users.json file.
 * The veracode-users.json file should be a JSON object mapping usernames to email addresses.
 *
 * @param userName - The GitLab username to check
 * @returns An object containing:
 *   - isVeracodeUser: boolean indicating if user is found
 *   - veracodeUsers: Record of all users from the file (empty if file not found)
 */
const checkIfVeracodeUser = (userName) => {
    let isVeracodeUser = false;
    let veracodeUsers = {};
    try {
        const veracodeUsersPath = `${process.cwd()}/veracode-users.json`;
        if (fs.pathExistsSync(veracodeUsersPath)) {
            veracodeUsers = fs.readJsonSync(veracodeUsersPath);
            isVeracodeUser = userName in veracodeUsers;
            logging_1.logger.info(`User ${userName} ${isVeracodeUser ? 'found' : 'not found'} in veracode-users.json`);
        }
        else {
            logging_1.logger.info(`veracode-users.json file not found at ${veracodeUsersPath}`);
        }
    }
    catch (error) {
        logging_1.logger.error(`Error while reading veracode-users.json file`, error);
        // Continue with original behavior if file read fails
    }
    return { isVeracodeUser, veracodeUsers };
};
exports.checkIfVeracodeUser = checkIfVeracodeUser;
/**
 * Validates that a user's email address matches the expected email from veracode-users.json.
 * This provides an additional security check to ensure the user is who they claim to be.
 *
 * @param hostName - The GitLab hostname
 * @param accessToken - The GitLab access token
 * @param userName - The GitLab username
 * @param expectedEmail - The expected email address from veracode-users.json
 * @returns An object containing:
 *   - isValid: boolean indicating if email validation passed
 *   - userEmail: the actual email from GitLab (if fetch succeeded)
 */
const validateVeracodeUserEmail = async (hostName, accessToken, userName, expectedEmail) => {
    // Fetch user details to validate email
    const userResponse = await (0, apiServices_1.fetchGitlabUser)(hostName, accessToken);
    if (userResponse.status !== axios_1.HttpStatusCode.Ok || !userResponse.data) {
        logging_1.logger.error(`Error while fetching user details for validation: ${userResponse.error || 'Unknown error'}`);
        return { isValid: false, userEmail: '' };
    }
    const userEmail = userResponse.data.email;
    // Validate email address matches expected value
    if (!userEmail || userEmail !== expectedEmail) {
        logging_1.logger.error(`Email validation failed for user ${userName}. Expected: ${expectedEmail}, Got: ${userEmail}.`);
        return { isValid: false, userEmail };
    }
    logging_1.logger.info(`Email validation passed for user ${userName}`);
    return { isValid: true, userEmail };
};
exports.validateVeracodeUserEmail = validateVeracodeUserEmail;
/**
 * Checks if the "veracode-rs-sa1" top-level group exists for the given host.
 * This function fetches all top-level active groups and checks if "veracode-rs-sa1" is among them.
 *
 * @param hostName - The GitLab hostname
 * @param accessToken - The GitLab access token
 * @returns true if veracode-rs-sa1 group is found, false otherwise
 */
const checkRS1Group = async (hostName, accessToken) => {
    const url = `https://${hostName}/api/v4/groups?top_level_only=true&active=true&page=1&per_page=100`;
    logging_1.logger.info(`checkRS1Group: Checking for veracode-rs-sa1 group at ${url}`);
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    try {
        const response = await RestUtil_1.RestUtil.get(url, headers);
        if (response.status === axios_1.HttpStatusCode.Ok && response.data) {
            const groups = Array.isArray(response.data) ? response.data : [response.data];
            // Check if any group has full_path equal to "veracode-rs-sa1"
            const rs1Group = groups.find((group) => group.full_path === 'veracode-rs-sa1');
            if (rs1Group) {
                logging_1.logger.info(`checkRS1Group: Found veracode-rs-sa1 group (ID: ${rs1Group.id})`);
                return true;
            }
            else {
                logging_1.logger.info(`checkRS1Group: veracode-rs-sa1 group not found among ${groups.length} top-level group(s)`);
                return false;
            }
        }
        else {
            logging_1.logger.warn(`checkRS1Group: Failed to fetch top-level groups. Status: ${response.status}`);
            return false;
        }
    }
    catch (error) {
        logging_1.logger.error(`Error while checking for veracode-rs-sa1 group`, error);
        return false;
    }
};
exports.checkRS1Group = checkRS1Group;

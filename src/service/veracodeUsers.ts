import { HttpStatusCode } from "axios";
import { logger } from "../utils/logging";
import { RestUtil } from "../utils/RestUtil";
import { appConfig } from "../config/config";
import * as fs from "fs-extra";
import { fetchGitlabUser } from "./apiServices";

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
export const checkIfVeracodeUser = (userName: string): { isVeracodeUser: boolean; veracodeUsers: Record<string, string> } => {
    let isVeracodeUser = false;
    let veracodeUsers: Record<string, string> = {};
    
    try {
        const veracodeUsersPath = `${process.cwd()}/veracode-users.json`;
        if (fs.pathExistsSync(veracodeUsersPath)) {
            veracodeUsers = fs.readJsonSync(veracodeUsersPath);
            isVeracodeUser = userName in veracodeUsers;
            logger.info(`User ${JSON.stringify(userName)} ${isVeracodeUser ? 'found' : 'not found'} in veracode-users.json`);
        } else {
            logger.info(`veracode-users.json file not found at ${JSON.stringify(veracodeUsersPath)}`);
        }
    } catch (error) {
        logger.error(`Error while reading veracode-users.json file`, error);
        // Continue with original behavior if file read fails
    }

    return { isVeracodeUser, veracodeUsers };
};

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
export const validateVeracodeUserEmail = async (
    hostName: string,
    accessToken: string,
    userName: string,
    expectedEmail: string
): Promise<{ isValid: boolean; userEmail?: string }> => {
    // Fetch user details to validate email
    const userResponse = await fetchGitlabUser(hostName, accessToken);
    
    if (userResponse.status !== HttpStatusCode.Ok || !userResponse.data) {
        logger.error(`Error while fetching user details for validation: ${userResponse.error || 'Unknown error'}`);
        return { isValid: false, userEmail: '' };
    }

    const userEmail = userResponse.data.email;

    // Validate email address matches expected value
    if (!userEmail || userEmail !== expectedEmail) {
        logger.error(`Email validation failed for user ${JSON.stringify(userName)}. Expected: ${JSON.stringify(expectedEmail)}, Got: ${JSON.stringify(userEmail)}.`);
        return { isValid: false, userEmail };
    }

    logger.info(`Email validation passed for user ${JSON.stringify(userName)}`);
    return { isValid: true, userEmail };
};

/**
 * Checks if the "veracode-rs-sa1" top-level group exists for the given host.
 * This function fetches all top-level active groups and checks if "veracode-rs-sa1" is among them.
 * 
 * @param hostName - The GitLab hostname
 * @param accessToken - The GitLab access token
 * @returns true if veracode-rs-sa1 group is found, false otherwise
 */
export const checkRS1Group = async (
    hostName: string,
    accessToken: string
): Promise<boolean> => {
    const url = `https://${hostName}/api/v4/groups?top_level_only=true&active=true&page=1&per_page=100`;
    logger.info(`checkRS1Group: Checking for veracode-rs-sa1 group at ${JSON.stringify(url)}`);

    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    }

    try {
        const response = await RestUtil.get(url, headers);
        
        if (response.status === HttpStatusCode.Ok && response.data) {
            const groups = Array.isArray(response.data) ? response.data : [response.data];
            
            // Check if any group has full_path equal to "veracode-rs-sa1"
            const rs1Group = groups.find((group: { full_path?: string }) => group.full_path === 'veracode-rs-sa1');
            
            if (rs1Group) {
                logger.info(`checkRS1Group: Found veracode-rs-sa1 group (ID: ${JSON.stringify(rs1Group.id)})`);
                return true;
            } else {
                logger.info(`checkRS1Group: veracode-rs-sa1 group not found among ${JSON.stringify(groups.length)} top-level group(s)`);
                return false;
            }
        } else {
            logger.warn(`checkRS1Group: Failed to fetch top-level groups. Status: ${JSON.stringify(response.status)}`);
            return false;
        }
    }
    catch (error) {
        logger.error(`Error while checking for veracode-rs-sa1 group`, error);
        return false;
    }
};
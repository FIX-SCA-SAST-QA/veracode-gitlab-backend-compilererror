"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchHostByVeracodeOrgId = exports.fetchUserByVeracodeOrgIdAndUserId = exports.fetchGroupsByVeracodeOrganizationId = exports.upsertGroups = exports.upsertUserData = exports.upsertHost = void 0;
const uuid_1 = require("uuid");
const db_1 = require("../db");
const group_entity_1 = require("../entities/group.entity");
const metadata_entity_1 = require("../entities/metadata.entity");
const user_entity_1 = require("../entities/user.entity");
const logging_1 = require("../utils/logging");
const host_entity_1 = require("../entities/host.entity");
const upsertHost = async (host) => {
    try {
        if (!host.name) {
            logging_1.logger.error(`host name is required to upsert host.`);
            return "host name is required to upsert a host.";
        }
        return await db_1.AppDataSource.transaction(async (manager) => {
            const hostRepository = manager.getRepository(host_entity_1.Host);
            const existingHost = await hostRepository.findOne({
                where: { name: host.name }
            });
            let hostData;
            if (existingHost) {
                const updatedHost = hostRepository.merge(existingHost, host);
                hostData = await hostRepository.save(updatedHost);
                logging_1.logger.info(`Host updated: ${host.name}`);
            }
            else {
                host.installationId = (0, uuid_1.v4)();
                hostData = await hostRepository.save(host);
                logging_1.logger.info(`Host inserted: ${host.name}`);
            }
            return hostData;
        });
    }
    catch (error) {
        logging_1.logger.error(`Failed to insert/update ${host.name} host. Error: ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
        return `Failed to insert/update ${host.name} host details.`;
    }
};
exports.upsertHost = upsertHost;
const upsertUserData = async (userData) => {
    let updatedUser;
    try {
        return await db_1.AppDataSource.transaction(async (transactionManager) => {
            const userRepository = transactionManager.getRepository(user_entity_1.User);
            // Check if user exists
            let user = await userRepository.findOne({ where: { veracodeOrganizationId: userData.veracodeOrganizationId, userId: userData.userId } });
            if (user) {
                user = userRepository.merge(user, userData);
            }
            else {
                userData.installationId = userData.installationId ?? (0, uuid_1.v4)();
                user = userRepository.create(userData);
            }
            updatedUser = await userRepository.save(user);
            logging_1.logger.info(`User with veracode user id ${userData.userId} of ${userData.veracodeOrganizationId} veracodeOrganizationId upserted.`);
            return updatedUser;
        });
    }
    catch (error) {
        logging_1.logger.error(`Failed to update user ${userData.userId} of ${userData.veracodeOrganizationId} veracodeOrganizationId. Error: ${error instanceof Error ? error.message : String(error)}`, error);
        return `Failed to update user ${userData.id}. Error: ${error instanceof Error ? error.message : String(error)}`;
    }
};
exports.upsertUserData = upsertUserData;
const upsertGroups = async (groups) => {
    try {
        if (groups.length === 0) {
            logging_1.logger.warn("No groups provided for insert/update.");
            return [];
        }
        return await db_1.AppDataSource.transaction(async (transactionManager) => {
            const groupRepository = transactionManager.getRepository(group_entity_1.Group);
            const upsertedGroups = [];
            for (const group of groups) {
                if (!group.groupId) {
                    logging_1.logger.warn(`Skipping group with missing groupId: ${JSON.stringify(group)}`);
                    continue;
                }
                const existing = await groupRepository.findOne({ where: { groupId: group.groupId } });
                if (existing) {
                    const updated = groupRepository.merge(existing, group);
                    const saved = await groupRepository.save(updated);
                    upsertedGroups.push(saved);
                    logging_1.logger.info(`Updated group with groupId ${group.groupId}`);
                }
                else {
                    const saved = await groupRepository.save(group);
                    upsertedGroups.push(saved);
                    logging_1.logger.info(`Inserted new group with groupId ${group.groupId}`);
                }
            }
            logging_1.logger.info(`Successfully upserted ${upsertedGroups.length} group(s).`);
            return upsertedGroups;
        });
    }
    catch (error) {
        logging_1.logger.error(`Failed to insert/update groups. Error: ${error instanceof Error ? error.message : String(error)}`, error);
        return [];
    }
};
exports.upsertGroups = upsertGroups;
const fetchGroupsByVeracodeOrganizationId = async (veracodeOrganizationId, processStatus) => {
    logging_1.logger.info(`Fetching user and associated groups for analytics_organization_id: ${veracodeOrganizationId}`);
    try {
        const groupRepository = db_1.AppDataSource.getRepository(group_entity_1.Group);
        const groups = await groupRepository.find({
            where: {
                veracodeOrganizationId,
                installationStatus: processStatus
            },
            select: {
                groupId: true,
                name: true,
                path: true,
                webUrl: true,
                visibility: true,
                veracodeProjectId: true,
                webhookId: true
            },
        });
        return groups;
    }
    catch (error) {
        logging_1.logger.error(`Error fetching user and groups for analytics_organization_id: ${veracodeOrganizationId} - ${error instanceof Error ? error.message : String(error)}`, error);
        return [];
    }
};
exports.fetchGroupsByVeracodeOrganizationId = fetchGroupsByVeracodeOrganizationId;
const fetchUserByVeracodeOrgIdAndUserId = async (veracodeUserId, veracodeOrganizationId, region) => {
    try {
        const userRepository = db_1.AppDataSource.getRepository(user_entity_1.User);
        const activeUser = await userRepository.findOne({
            where: {
                status: metadata_entity_1.Status.ACTIVE,
                veracodeOrganizationId,
                userId: veracodeUserId,
                region: region
            },
            select: {
                installationStatus: true,
                installationId: true,
            }
        });
        if (!activeUser) {
            logging_1.logger.error(`User not found with analytics_organization_id: ${veracodeOrganizationId} of region ${region}`);
            return `User not found with analytics_organization_id: ${veracodeOrganizationId} of region ${region}`;
        }
        return activeUser;
    }
    catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        const message = `Failed to retrieve user detail for analytics_organization_id: ${veracodeOrganizationId} & ${veracodeUserId} veracodeUserId`;
        logging_1.logger.error(`${message}. Error: ${errorMessage}`);
        throw error;
    }
};
exports.fetchUserByVeracodeOrgIdAndUserId = fetchUserByVeracodeOrgIdAndUserId;
// export const insertGroupData = async (groupInput: Partial<Group>): Promise<Group | null> => {
//     try {
//         return await AppDataSource.transaction(async (transactionManager) => {
//             const groupRepo = transactionManager.getRepository(Group);
//             const userRepo = transactionManager.getRepository(User);
//
//             if (!groupInput?.user?.userId) {
//                 logMessage('error', "Group must be associated with a valid User having userId.");
//                 return null;
//             }
//
//             const user = await userRepo.findOneBy({ userId: groupInput.user.userId });
//
//             if (!user) {
//                 logMessage('error', `User not found with userId: ${groupInput.user.userId}`);
//                 return null;
//             }
//
//             const existingGroup = await groupRepo.findOne({
//                 where: {
//                     groupId: groupInput.groupId,
//                     user: { userId: groupInput.user.userId }
//                 },
//                 relations: ['user']
//             });
//
//             const groupToSave = groupRepo.create({
//                 ...existingGroup,
//                 ...groupInput,
//                 user
//             });
//
//             const savedGroup = await groupRepo.save(groupToSave);
//             return savedGroup;
//         });
//     } catch (error) {
//         logMessage(
//             'error',
//             `Error inserting/updating group with groupId: ${groupInput?.groupId}`,
//             error
//         );
//         return null;
//     }
// };
const fetchHostByVeracodeOrgId = async (veracodeOrganizationId) => {
    logging_1.logger.info(`Retrieving host/s based on the ${veracodeOrganizationId} veracodeOrganizationId from database.`);
    const hostRepository = db_1.AppDataSource.getRepository(host_entity_1.Host);
    const hosts = await hostRepository.find({
        where: {
            veracodeOrganizationId,
            status: metadata_entity_1.Status.ACTIVE
        },
        select: {
            id: true,
            name: true
        },
    });
    logging_1.logger.info(`Fetched ${hosts?.length} host(s) for veracodeOrganizationId: ${veracodeOrganizationId}`);
    return hosts;
};
exports.fetchHostByVeracodeOrgId = fetchHostByVeracodeOrgId;

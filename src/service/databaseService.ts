
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '../db';
import { Group } from '../entities/group.entity';
import { Status } from '../entities/metadata.entity';
import { User } from '../entities/user.entity';
import { Status as ProcessStatus, Region } from '../model/Veracode';
import logMessage, { logger } from '../utils/logging';
import {Host} from "../entities/host.entity";

export const upsertHost = async (host: Partial<Host>): Promise<Host | string> => {
    try {
        if (!host.name) {
            logger.error(`host name is required to upsert host.`);
            return "host name is required to upsert a host.";
        }

        return await AppDataSource.transaction(async (manager) => {
            const hostRepository = manager.getRepository(Host);

            const existingHost = await hostRepository.findOne({
                where: { name: host.name }
            });

            let hostData: Host;
            if (existingHost) {
                const updatedHost = hostRepository.merge(existingHost, host);
                hostData = await hostRepository.save(updatedHost);
                logger.info(`Host updated: ${JSON.stringify(host.name)}`);
            } else {
                host.installationId = uuidv4();
                hostData = await hostRepository.save(host);
                logger.info(`Host inserted: ${JSON.stringify(host.name)}`);
            }

            return hostData;
        });
    } catch (error) {
        logger.error(`Failed to insert/update ${host.name} host. Error: ${error instanceof Error ? error.stack || error.message || error : String(error)}`);
        return `Failed to insert/update ${host.name} host details.`;
    }
};

export const upsertUserData = async (userData: Partial<User>): Promise<User | string> => {
    let updatedUser: User;
    try {
        return await AppDataSource.transaction(async (transactionManager) => {
            const userRepository = transactionManager.getRepository(User);

            // Check if user exists
            let user = await userRepository.findOne({ where: { veracodeOrganizationId: userData.veracodeOrganizationId, userId: userData.userId } });

            if (user) {
                user = userRepository.merge(user, userData);
            } else {
                userData.installationId = userData.installationId ?? uuidv4();
                user = userRepository.create(userData);
            }
            updatedUser = await userRepository.save(user);
            logger.info(`User with veracode user id ${userData.userId} of ${userData.veracodeOrganizationId} veracodeOrganizationId upserted.`);
            return updatedUser;
        });
    } catch (error) {
        logger.error(`Failed to update user ${userData.userId} of ${userData.veracodeOrganizationId} veracodeOrganizationId. Error: ${error instanceof Error ? error.message : String(error)}`, error);
        return `Failed to update user ${userData.id}. Error: ${error instanceof Error ? error.message : String(error)}`;
    }
};

export const upsertGroups = async (groups: Partial<Group>[]): Promise<Group[]> => {
    try {
        if (groups.length === 0) {
            logger.warn("No groups provided for insert/update.");
            return [];
        }

        return await AppDataSource.transaction(async (transactionManager) => {
            const groupRepository = transactionManager.getRepository(Group);

            const upsertedGroups: Group[] = [];

            for (const group of groups) {
                if (!group.groupId) {
                    logger.warn(`Skipping group with missing groupId: ${JSON.stringify(group)}`);
                    continue;
                }

                const existing = await groupRepository.findOne({ where: { groupId: group.groupId } });

                if (existing) {
                    const updated = groupRepository.merge(existing, group);
                    const saved = await groupRepository.save(updated);
                    upsertedGroups.push(saved);
                    logger.info(`Updated group with groupId ${JSON.stringify(group.groupId)}`);
                } else {
                    const saved = await groupRepository.save(group);
                    upsertedGroups.push(saved);
                    logger.info(`Inserted new group with groupId ${JSON.stringify(group.groupId)}`);
                }
            }

            logger.info(`Successfully upserted ${upsertedGroups.length} group(s).`);
            return upsertedGroups;
        });
    } catch (error) {
        logger.error(`Failed to insert/update groups. Error: ${error instanceof Error ? error.message : String(error)}`, error);
        return [];
    }
};

export const fetchGroupsByVeracodeOrganizationId = async (veracodeOrganizationId: string, processStatus: ProcessStatus): Promise<Group[]> => {
    logger.info(`Fetching user and associated groups for analytics_organization_id: ${veracodeOrganizationId}`);

    try {
        const groupRepository = AppDataSource.getRepository(Group);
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
    } catch (error) {
        logger.error(
            `Error fetching user and groups for analytics_organization_id: ${veracodeOrganizationId} - ${error instanceof Error ? error.message : String(error)}`,
            error
        );
        return [];
    }
};

export const fetchUserByVeracodeOrgIdAndUserId = async (veracodeUserId: string, veracodeOrganizationId: string, region: Region): Promise<User | string> => {
    try {
        const userRepository = AppDataSource.getRepository(User);
        const activeUser = await userRepository.findOne({
            where: {
                status: Status.ACTIVE,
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
            logger.error(`User not found with analytics_organization_id: ${JSON.stringify(veracodeOrganizationId)} of region ${JSON.stringify(region)}`);
            return `User not found with analytics_organization_id: ${veracodeOrganizationId} of region ${region}`;
        }
        return activeUser;
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        const message = `Failed to retrieve user detail for analytics_organization_id: ${veracodeOrganizationId} & ${veracodeUserId} veracodeUserId`;
        logger.error(`${message}. Error: ${errorMessage}`);
        throw error;
    }
};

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

export const fetchHostByVeracodeOrgId = async (veracodeOrganizationId: string) => {
    logger.info(`Retrieving host/s based on the ${veracodeOrganizationId} veracodeOrganizationId from database.`);
    const hostRepository = AppDataSource.getRepository(Host);

    const hosts = await hostRepository.find({
        where: {
            veracodeOrganizationId,
            status: Status.ACTIVE
        },
        select: {
            id: true,
            name: true
        },
    });

    logger.info(`Fetched ${hosts?.length} host(s) for veracodeOrganizationId: ${veracodeOrganizationId}`);
    return hosts;
};

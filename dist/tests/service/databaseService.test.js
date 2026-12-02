"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = require("../../db");
const metadata_entity_1 = require("../../entities/metadata.entity");
const Veracode_1 = require("../../model/Veracode");
const databaseService_1 = require("../../service/databaseService");
const logging_1 = require("../../utils/logging");
// Mock Data for testing
const groupInput = {
    groupId: 123,
    name: 'Group 1',
    webUrl: 'http://example.com',
    visibility: 'public',
    wikiAccessLevel: 'developer',
    projectCreationLevel: 'maintainer',
    organizationId: 456,
    statusMessage: 'Active',
    installationStatus: metadata_entity_1.Status.ACTIVE,
    installationId: 'inst-001',
    veracodeOrganizationId: 'org123',
    user: {
        userId: "1",
        installationToken: 'token123',
        veracodeProjectId: 'project1',
        veracodeOrganizationId: 'org123',
        status: metadata_entity_1.Status.ACTIVE,
        installationId: 'inst-001',
        region: Veracode_1.Region.US,
        installationStatus: 'active'
    }
};
// Mocking dependencies
jest.mock('../../db', () => ({
    AppDataSource: {
        transaction: jest.fn(),
        getRepository: jest.fn(),
    },
}));
jest.mock('../../utils/logging', () => ({
    __esModule: true, // This ensures ES module imports are handled correctly
    default: jest.fn(), // Mock the default export
    logger: {
        error: jest.fn(), // Mock the error method of logger
        info: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
    },
}));
describe('User and Group Data Insertion Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });
    describe('upsertUserData', () => {
        let transactionMock;
        beforeEach(() => {
            jest.clearAllMocks();
            transactionMock = jest.fn();
            db_1.AppDataSource.transaction = transactionMock;
        });
        it('should insert a new user when no existing user is found', async () => {
            const userData = {
                userId: '2',
                veracodeOrganizationId: 'org456',
                installationId: 'existing-id',
                additionalInfo: 'new data'
            };
            const createdUser = { ...userData, installationId: 'mock-uuid' };
            const mockRepo = {
                findOne: jest.fn().mockResolvedValue(null),
                create: jest.fn().mockReturnValue(createdUser),
                save: jest.fn().mockResolvedValue(createdUser)
            };
            transactionMock.mockImplementation(async (cb) => cb({ getRepository: () => mockRepo }));
            const result = await (0, databaseService_1.upsertUserData)(userData);
            expect(result).toEqual(createdUser);
            expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ userId: '2' }));
            // expect(logger.info).toHaveBeenCalledWith(`User with id ${userData.userId} updated.`);
            expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining(`User with veracode user id ${userData.userId} of ${userData.veracodeOrganizationId}`));
        });
        it('should update an existing user', async () => {
            const existingUser = {
                userId: "2",
                veracodeOrganizationId: 'org456',
                installationId: 'existing-id'
            };
            const userData = {
                userId: '2',
                veracodeOrganizationId: 'org456',
                installationId: 'existing-id',
                additionalInfo: 'new data'
            };
            const updatedUser = { ...existingUser, ...userData };
            const mockRepo = {
                findOne: jest.fn().mockResolvedValue(existingUser),
                merge: jest.fn().mockReturnValue(updatedUser),
                save: jest.fn().mockResolvedValue(updatedUser)
            };
            transactionMock.mockImplementation(async (cb) => cb({ getRepository: () => mockRepo }));
            const result = await (0, databaseService_1.upsertUserData)(userData);
            expect(result).toEqual(updatedUser);
            expect(mockRepo.findOne).toHaveBeenCalled();
            expect(mockRepo.merge).toHaveBeenCalledWith(existingUser, userData);
            // expect(logger.info).toHaveBeenCalledWith(`User with id ${userData.userId} updated.`);
            expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining(`User with veracode user id ${userData.userId} of ${userData.veracodeOrganizationId}`));
        });
        it('should handle errors and return error string', async () => {
            const userData = {
                id: 9,
                userId: '9',
                veracodeOrganizationId: 'org456',
                installationId: 'existing-id',
                additionalInfo: 'new data'
            };
            const error = new Error('DB crash');
            transactionMock.mockRejectedValue(error);
            const result = await (0, databaseService_1.upsertUserData)(userData);
            expect(result).toContain('Failed to update user 9. Error: DB crash');
            expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Failed to update user ${userData.id} of ${userData.veracodeOrganizationId} veracodeOrganizationId`), expect.any(Error));
        });
    });
    describe('upsertGroups', () => {
        let transactionMock;
        beforeEach(() => {
            jest.clearAllMocks();
            transactionMock = jest.fn();
            db_1.AppDataSource.transaction = transactionMock;
        });
        it('should return empty array and log warning when input is empty', async () => {
            const result = await (0, databaseService_1.upsertGroups)([]);
            expect(result).toEqual([]);
            expect(logging_1.logger.warn).toHaveBeenCalledWith("No groups provided for insert/update.");
        });
        it('should skip group without groupId and log warning', async () => {
            transactionMock.mockImplementation(async (cb) => {
                return cb({ getRepository: () => ({}) });
            });
            await (0, databaseService_1.upsertGroups)([{ name: 'Test Group' }]);
            expect(logging_1.logger.warn).toHaveBeenCalledWith(expect.stringContaining('Skipping group with missing groupId'));
        });
        it('should insert new group if it does not exist', async () => {
            const mockSave = jest.fn().mockResolvedValue({ groupId: 1 });
            const mockRepo = {
                findOne: jest.fn().mockResolvedValue(null),
                save: mockSave,
            };
            transactionMock.mockImplementation(async (cb) => cb({ getRepository: () => mockRepo }));
            const groups = [{ groupId: 1, name: 'New Group' }];
            const result = await (0, databaseService_1.upsertGroups)(groups);
            expect(result).toEqual([{ groupId: 1 }]);
            expect(mockRepo.findOne).toHaveBeenCalledWith({ where: { groupId: 1 } });
            expect(mockSave).toHaveBeenCalled();
            expect(logging_1.logger.info).toHaveBeenCalledWith('Inserted new group with groupId 1');
        });
        it('should update existing group', async () => {
            const existingGroup = { groupId: 2, name: 'Old Group' };
            const updatedGroup = { groupId: 2, name: 'Updated Group' };
            const mockMerge = jest.fn().mockReturnValue(updatedGroup);
            const mockSave = jest.fn().mockResolvedValue(updatedGroup);
            const mockRepo = {
                findOne: jest.fn().mockResolvedValue(existingGroup),
                merge: mockMerge,
                save: mockSave,
            };
            transactionMock.mockImplementation(async (cb) => cb({ getRepository: () => mockRepo }));
            const result = await (0, databaseService_1.upsertGroups)([updatedGroup]);
            expect(result).toEqual([updatedGroup]);
            expect(mockMerge).toHaveBeenCalledWith(existingGroup, updatedGroup);
            expect(logging_1.logger.info).toHaveBeenCalledWith('Updated group with groupId 2');
        });
        it('should return empty array and log error on transaction failure', async () => {
            const error = new Error('Transaction failed');
            transactionMock.mockRejectedValue(error);
            const result = await (0, databaseService_1.upsertGroups)([{ groupId: 3, name: 'Group 3' }]);
            expect(result).toEqual([]);
            expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to insert/update groups. Error: Transaction failed'), error);
        });
    });
    describe('fetchGroupsByVeracodeOrganizationId', () => {
        const veracodeOrganizationId = 'org123';
        const processStatus = Veracode_1.Status.Success;
        it('should fetch groups successfully', async () => {
            const mockGroups = [
                {
                    groupId: 1,
                    name: 'Group 1',
                    path: '/group1',
                    webUrl: 'http://group1.com',
                    visibility: 'private',
                    veracodeProjectId: 'project123',
                    webhookId: 'webhook1',
                },
                {
                    groupId: 2,
                    name: 'Group 2',
                    path: '/group2',
                    webUrl: 'http://group2.com',
                    visibility: 'public',
                    veracodeProjectId: 'project124',
                    webhookId: 'webhook2',
                },
            ];
            const mockFind = jest.fn().mockResolvedValue(mockGroups);
            const mockGroupRepository = {
                find: mockFind
            };
            jest.spyOn(db_1.AppDataSource, 'getRepository').mockReturnValue(mockGroupRepository);
            const result = await (0, databaseService_1.fetchGroupsByVeracodeOrganizationId)(veracodeOrganizationId, processStatus);
            expect(result).toEqual(mockGroups);
            expect(mockFind).toHaveBeenCalledWith({
                where: {
                    veracodeOrganizationId: 'org123',
                    installationStatus: 'Success',
                },
                select: {
                    groupId: true,
                    name: true,
                    path: true,
                    webUrl: true,
                    visibility: true,
                    veracodeProjectId: true,
                    webhookId: true,
                },
            });
        });
        it('should handle errors and return an empty array', async () => {
            const mockError = new Error('Database failure');
            const mockGroupRepository = {
                find: jest.fn().mockRejectedValue(mockError),
            };
            jest.spyOn(db_1.AppDataSource, 'getRepository').mockReturnValue(mockGroupRepository);
            const result = await (0, databaseService_1.fetchGroupsByVeracodeOrganizationId)('org-123', Veracode_1.Status.InProgress);
            expect(result).toEqual([]); // Should return empty array on error
            expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error fetching user and groups for analytics_organization_id: org-123'), mockError);
        });
    });
    describe('fetchUserByVeracodeOrgIdAndUserId Tests', () => {
        const mockVeracodeOrganizationId = 'org123';
        const mockVeracodeUserId = 'user123';
        const mockRegion = Veracode_1.Region.US;
        beforeEach(() => {
            jest.clearAllMocks(); // Reset the mocks before each test
        });
        it('should successfully fetch an active user', async () => {
            const mockUser = {
                installationStatus: 'active',
                installationId: 'inst-001',
            };
            // Mocking the repository to return a user
            db_1.AppDataSource.getRepository = jest.fn().mockReturnValue({
                findOne: jest.fn().mockResolvedValue(mockUser),
            });
            const result = await (0, databaseService_1.fetchUserByVeracodeOrgIdAndUserId)(mockVeracodeUserId, mockVeracodeOrganizationId, mockRegion);
            expect(result).toEqual(mockUser);
            expect(db_1.AppDataSource.getRepository).toHaveBeenCalled();
            expect(logging_1.logger.error).not.toHaveBeenCalled(); // Ensure error was not logged
        });
        it('should return an error message if no user is found', async () => {
            // Mocking the repository to return null (no user found)
            db_1.AppDataSource.getRepository = jest.fn().mockReturnValue({
                findOne: jest.fn().mockResolvedValue(null),
            });
            const result = await (0, databaseService_1.fetchUserByVeracodeOrgIdAndUserId)(mockVeracodeUserId, mockVeracodeOrganizationId, mockRegion);
            expect(result).toBe(`User not found with analytics_organization_id: ${mockVeracodeOrganizationId} of region ${mockRegion}`);
            expect(logging_1.logger.error).toHaveBeenCalledWith(`User not found with analytics_organization_id: ${mockVeracodeOrganizationId} of region ${mockRegion}`);
        });
        it('should log an error and rethrow if an exception occurs', async () => {
            const error = new Error('Database connection error');
            // Mocking the repository to throw an error
            db_1.AppDataSource.getRepository = jest.fn().mockReturnValue({
                findOne: jest.fn().mockRejectedValue(error),
            });
            await expect((0, databaseService_1.fetchUserByVeracodeOrgIdAndUserId)(mockVeracodeUserId, mockVeracodeOrganizationId, mockRegion))
                .rejects
                .toThrowError(error);
            expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining(`Failed to retrieve user detail for analytics_organization_id: ${mockVeracodeOrganizationId} & ${mockVeracodeUserId} veracodeUserId`));
        });
    });
    // describe('insertGroupData', () => {
    //
    //     it('should insert group data successfully', async () => {
    //         const mockGroupRepo = {
    //             findOne: jest.fn().mockResolvedValue(null), // Mock no existing group
    //             create: jest.fn().mockReturnValue(groupInput), // Mock created group
    //             save: jest.fn().mockResolvedValue(groupInput) // Mock saved group with user details
    //         };
    //         const mockUserRepo = {
    //             findOneBy: jest.fn().mockResolvedValue({
    //                 userId: "1",
    //                 installationToken: 'token123',
    //                 veracodeProjectId: 'project1',
    //                 veracodeOrganizationId: 'org123',
    //                 status: 'ACTIVE',
    //                 installationId: 'inst-001',
    //                 region: 'US',
    //                 installationStatus: 'active',
    //             }) // Mock existing user
    //         };
    //
    //         AppDataSource.transaction = jest.fn().mockImplementationOnce(async (cb) => {
    //             return await cb({
    //                 getRepository: jest.fn()
    //                     .mockImplementationOnce(() => mockGroupRepo)
    //                     .mockImplementationOnce(() => mockUserRepo)
    //             });
    //         });
    //
    //         const result = await insertGroupData(groupInput);
    //
    //         expect(result).toEqual({
    //             groupId: 123,
    //             name: 'Group 1',
    //             webUrl: 'http://example.com',
    //             visibility: 'public',
    //             wikiAccessLevel: 'developer',
    //             projectCreationLevel: 'maintainer',
    //             organizationId: 456,
    //             statusMessage: 'Active',
    //             installationStatus: st.ACTIVE,
    //             installationId: 'inst-001',
    //             veracodeOrganizationId: 'org123',
    //             user: {
    //                 userId: "1",
    //                 installationToken: 'token123',
    //                 veracodeProjectId: 'project1',
    //                 veracodeOrganizationId: 'org123',
    //                 status: st.ACTIVE,
    //                 installationId: 'inst-001',
    //                 region: 'US',
    //                 installationStatus: 'active',
    //             }
    //         });
    //
    //         expect(mockGroupRepo.save).toHaveBeenCalledWith(expect.objectContaining(groupInput));
    //     });
    //
    //     it('should return null if the user is not found', async () => {
    //         const mockGroupRepo = {
    //             findOne: jest.fn().mockResolvedValue(null), // Mock no existing group
    //             create: jest.fn().mockReturnValue({ groupId: 123 }), // Mock created group
    //             save: jest.fn().mockResolvedValue({ groupId: 123 }) // Mock saved group
    //         };
    //
    //         const mockUserRepo = {
    //             findOneBy: jest.fn().mockResolvedValue(null) // Mock no user found
    //         };
    //
    //         // Mocking AppDataSource.transaction
    //         AppDataSource.transaction = jest.fn().mockImplementationOnce(async (cb) => {
    //             return await cb({
    //                 getRepository: jest.fn()
    //                     .mockImplementationOnce(() => mockGroupRepo)
    //                     .mockImplementationOnce(() => mockUserRepo)
    //             });
    //         });
    //
    //         // Test data for insertGroupData
    //         const result = await insertGroupData({
    //             groupId: 123,
    //             name: 'Group 1',
    //             user: {
    //                 userId: '1',
    //                 installationToken: 'token123', // Provide all required fields for the User type
    //                 veracodeProjectId: 'project1',
    //                 veracodeOrganizationId: 'org123',
    //                 status: st.ACTIVE,
    //                 installationId: 'inst-001',
    //                 region: Region.US,
    //                 installationStatus: 'active',
    //             },
    //         });
    //
    //         expect(result).toBeNull();  // Expect the result to be null since no user is found
    //         expect(logMessage).toHaveBeenCalledWith('error', 'User not found with userId: 1');
    //     });
    //
    //     it('should return null when there is an error', async () => {
    //         const error = new Error('Some error');
    //         AppDataSource.transaction = jest.fn().mockImplementationOnce(async () => { throw error });
    //
    //         const result = await insertGroupData(groupInput);
    //
    //         expect(result).toBeNull();
    //         expect(logMessage).toHaveBeenCalledWith(
    //             'error',
    //             'Error inserting/updating group with groupId: 123',
    //             error
    //         );
    //     });
    //
    //     it('should handle case where group already exists and update it', async () => {
    //         const existingGroup = {
    //             groupId: 123,
    //             name: 'Existing Group',
    //             webUrl: 'http://existing.com',
    //             visibility: 'private',
    //             wikiAccessLevel: 'admin',
    //             projectCreationLevel: 'maintainer',
    //             organizationId: 456,
    //             statusMessage: 'Active',
    //             installationStatus: st.ACTIVE,
    //             installationId: 'inst-001',
    //             veracodeOrganizationId: 'org123',
    //         };
    //
    //         const mockGroupRepo = {
    //             findOne: jest.fn().mockResolvedValue(existingGroup), // Mock existing group
    //             create: jest.fn().mockReturnValue(groupInput), // Mock created group
    //             save: jest.fn().mockResolvedValue(groupInput) // Mock updated group
    //         };
    //         const mockUserRepo = {
    //             findOneBy: jest.fn().mockResolvedValue({
    //                 userId: "1",
    //                 installationToken: 'token123',
    //                 veracodeProjectId: 'project1',
    //                 veracodeOrganizationId: 'org123',
    //                 status: 'ACTIVE',
    //                 installationId: 'inst-001',
    //                 region: 'US',
    //                 installationStatus: 'active',
    //             }) // Mock existing user
    //         };
    //
    //         AppDataSource.transaction = jest.fn().mockImplementationOnce(async (cb) => {
    //             return await cb({
    //                 getRepository: jest.fn()
    //                     .mockImplementationOnce(() => mockGroupRepo)
    //                     .mockImplementationOnce(() => mockUserRepo)
    //             });
    //         });
    //
    //         const result = await insertGroupData(groupInput);
    //
    //         expect(result).toEqual({
    //             groupId: 123,
    //             name: 'Group 1',
    //             webUrl: 'http://example.com',
    //             visibility: 'public',
    //             wikiAccessLevel: 'developer',
    //             projectCreationLevel: 'maintainer',
    //             organizationId: 456,
    //             statusMessage: 'Active',
    //             installationStatus: st.ACTIVE,
    //             installationId: 'inst-001',
    //             veracodeOrganizationId: 'org123',
    //             user: {
    //                 userId: "1",
    //                 installationToken: 'token123',
    //                 veracodeProjectId: 'project1',
    //                 veracodeOrganizationId: 'org123',
    //                 status: st.ACTIVE,
    //                 installationId: 'inst-001',
    //                 region: 'US',
    //                 installationStatus: 'active',
    //             }
    //         });
    //
    //         expect(mockGroupRepo.save).toHaveBeenCalledWith(expect.objectContaining(groupInput));
    //     });
    //
    //     it('should handle invalid group data gracefully', async () => {
    //         const invalidGroupInput = {
    //             ...groupInput,
    //             user: {
    //                 ...groupInput.user,
    //                 userId: '' // Use an empty string or any invalid value
    //             }
    //         };
    //
    //         const mockGroupRepo = {
    //             findOne: jest.fn().mockResolvedValue(null),
    //             create: jest.fn().mockReturnValue(invalidGroupInput),
    //             save: jest.fn().mockResolvedValue(null),
    //         };
    //
    //         const mockUserRepo = {
    //             findOneBy: jest.fn().mockResolvedValue(null), // Mock user not found
    //         };
    //
    //         AppDataSource.transaction = jest.fn().mockImplementationOnce(async (cb) => {
    //             return await cb({
    //                 getRepository: jest.fn()
    //                     .mockImplementationOnce(() => mockGroupRepo)
    //                     .mockImplementationOnce(() => mockUserRepo)
    //             });
    //         });
    //
    //         const result = await insertGroupData(invalidGroupInput);
    //
    //         expect(result).toBeNull();
    //         expect(logMessage).toHaveBeenCalledWith('error', 'Group must be associated with a valid User having userId.');
    //     });
    //
    // });
});

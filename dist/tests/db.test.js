"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const dotenv_1 = __importDefault(require("dotenv"));
const db_1 = require("../db");
const logging_1 = require("../utils/logging");
dotenv_1.default.config();
jest.mock('../utils/logging', () => ({
    logger: {
        info: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
    },
}));
// Mock TypeORM DataSource initialize
jest.spyOn(db_1.AppDataSource, 'initialize');
describe('Database Connection', () => {
    afterEach(() => {
        jest.clearAllMocks();
    });
    test('should initialize the database connection successfully', async () => {
        db_1.AppDataSource.initialize.mockResolvedValueOnce(db_1.AppDataSource);
        await expect((0, db_1.connectDatabase)()).resolves.not.toThrow();
        expect(db_1.AppDataSource.initialize).toHaveBeenCalled();
        expect(logging_1.logger.info).toHaveBeenCalledWith(expect.stringContaining('connection with'));
    });
    test('should log an error if database connection fails', async () => {
        const error = new Error('Connection failed');
        db_1.AppDataSource.initialize.mockRejectedValueOnce(error);
        await (0, db_1.connectDatabase)();
        expect(db_1.AppDataSource.initialize).toHaveBeenCalled();
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error while connecting to'), error);
    });
    // test('should create a valid DataSource instance', () => {
    //   expect(AppDataSource).toBeDefined();
    //   expect(AppDataSource.options).toMatchObject({
    //     type: 'postgres',
    //     host: expect.any(String),
    //     port: expect.any(Number),
    //     username: expect.any(String),
    //     password: expect.any(String),
    //     database: expect.any(String),
    //     entities: expect.any(Array),
    //   });
    // });
});

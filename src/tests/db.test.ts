import 'reflect-metadata';
import dotenv from 'dotenv';
import { AppDataSource, connectDatabase } from '../db';
import { logger } from '../utils/logging';
dotenv.config();  

jest.mock('../utils/logging', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock TypeORM DataSource initialize
jest.spyOn(AppDataSource, 'initialize');

describe('Database Connection', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('should initialize the database connection successfully', async () => {
    (AppDataSource.initialize as jest.Mock).mockResolvedValueOnce(AppDataSource);

    await expect(connectDatabase()).resolves.not.toThrow();

    expect(AppDataSource.initialize).toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('connection with')
    );
  });

  test('should log an error if database connection fails', async () => {
    const error = new Error('Connection failed');
    (AppDataSource.initialize as jest.Mock).mockRejectedValueOnce(error);

    await connectDatabase();

    expect(AppDataSource.initialize).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Error while connecting to'),
      error
    );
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

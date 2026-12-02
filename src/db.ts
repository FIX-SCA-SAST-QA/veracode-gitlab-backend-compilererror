import dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { appConfig } from './config/config';
import { logger } from './utils/logging';
import { Group } from './entities/group.entity';
import { User } from './entities/user.entity';
import {Host} from "./entities/host.entity";

// Load environment variables if not in production
if (process.env.NODE_ENV !== 'production') {
    dotenv.config({ path: '.env' });
}

// Extracting DB configuration using destructuring
const { host, port, user, password, database } = appConfig().dbConfig;

export const AppDataSource = new DataSource({
    type: 'postgres',
    host,
    port,
    username: user,
    password,
    database,
    synchronize: false,  // DO NOT ENABLE THIS FLAG
    logging: false,
    entities: [User, Group, Host],  // List all entities here
    migrations: [],
    // migrations: process.env.NODE_ENV === 'production'
    //     ? ['dist/migrations/*.js']
    //     : ['src/migrations/*.ts'],
    subscribers: [],
    ssl: process.env.POSTGRES_SSL && process.env.POSTGRES_SSL === 'false' ? false : { rejectUnauthorized: false },
});

// Database connection initialization function
export const connectDatabase = async (): Promise<void> => {
    try {
        await AppDataSource.initialize();
        logger.info(`connection with ${database} database established successfully.`);
    } catch (error) {
        logger.error(`Error while connecting to the ${database} database:`, error);
    }
};


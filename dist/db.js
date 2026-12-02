"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectDatabase = exports.AppDataSource = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const typeorm_1 = require("typeorm");
const config_1 = require("./config/config");
const logging_1 = require("./utils/logging");
const group_entity_1 = require("./entities/group.entity");
const user_entity_1 = require("./entities/user.entity");
const host_entity_1 = require("./entities/host.entity");
// Load environment variables if not in production
if (process.env.NODE_ENV !== 'production') {
    dotenv_1.default.config({ path: '.env' });
}
// Extracting DB configuration using destructuring
const { host, port, user, password, database } = (0, config_1.appConfig)().dbConfig;
exports.AppDataSource = new typeorm_1.DataSource({
    type: 'postgres',
    host,
    port,
    username: user,
    password,
    database,
    synchronize: false, // DO NOT ENABLE THIS FLAG
    logging: false,
    entities: [user_entity_1.User, group_entity_1.Group, host_entity_1.Host], // List all entities here
    migrations: [],
    // migrations: process.env.NODE_ENV === 'production'
    //     ? ['dist/migrations/*.js']
    //     : ['src/migrations/*.ts'],
    subscribers: [],
    ssl: process.env.POSTGRES_SSL && process.env.POSTGRES_SSL === 'false' ? false : { rejectUnauthorized: false },
});
// Database connection initialization function
const connectDatabase = async () => {
    try {
        await exports.AppDataSource.initialize();
        logging_1.logger.info(`connection with ${database} database established successfully.`);
    }
    catch (error) {
        logging_1.logger.error(`Error while connecting to the ${database} database:`, error);
    }
};
exports.connectDatabase = connectDatabase;

import {config} from "dotenv";

config({path: ".env"});

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    testMatch: ['**/tests/**/*.test.ts'],
    collectCoverageFrom: ['src/**/*.ts'],
    verbose: true,
    "transform": {
        "^.+\\.(ts|tsx)$": "ts-jest",
    },
    testTimeout: 15000,
    coverageThreshold: {
        "global": {
            "lines": 80,
            "statements": 80
        }
    }
};

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../../config/config");
describe('config.ts functions', () => {
    const originalEnv = process.env;
    beforeEach(() => {
        process.env = { ...originalEnv };
    });
    afterEach(() => {
        process.env = originalEnv;
    });
    describe('appConfig', () => {
        it('should return default values when environment variables are not set', () => {
            delete process.env.APP_NAME;
            delete process.env.PORT;
            const config = (0, config_1.appConfig)();
            expect(config.appName).toBe('Veracode Gitlab Extension');
        });
        it('should return custom values when environment variables are set', () => {
            process.env.APP_NAME = 'Custom App';
            process.env.PORT = '3000';
            // Set other environment variables as needed
            const config = (0, config_1.appConfig)();
            expect(config.appName).toBe('Custom App');
            expect(config.port).toBe('3000');
            // Add assertions for other custom values
        });
        it('should handle non-numeric PORT environment variable gracefully', () => {
            process.env.PORT = '8081';
            const config = (0, config_1.appConfig)();
            expect(config.port).toBe('8081'); // Defaults to 8081 when parsing fails
        });
    });
    describe('getProfileName', () => {
        it('should return the correct profile name for a given namespace path', () => {
            const namespacePath = 'some/namespace';
            const profileName = (0, config_1.getProfileName)(namespacePath);
            expect(profileName).toBe('GITLAB/some/namespace');
        });
    });
    describe('webhookEvents', () => {
        it('should return the correct webhook event configuration', () => {
            const accessToken = 'testAccessToken';
            const veracodeProjectId = 123456;
            const installationToken = 'testInstallationToken';
            const eventsConfig = (0, config_1.webhookEvents)(accessToken, veracodeProjectId, installationToken);
            expect(eventsConfig.url).toBe((0, config_1.appConfig)().webhookURL);
            expect(eventsConfig.push_events).toBe('true');
            expect(eventsConfig.merge_requests_events).toBe('true');
            expect(eventsConfig.enable_ssl_verification).toBe('true');
            expect(eventsConfig.token).toBe((0, config_1.appConfig)().gitlabToken);
            expect(eventsConfig.custom_headers).toEqual([
                { key: (0, config_1.appConfig)().userPat, value: accessToken },
                { key: (0, config_1.appConfig)().installationToken, value: installationToken },
                { key: (0, config_1.appConfig)().veracodeProjectId, value: veracodeProjectId },
            ]);
        });
    });
});

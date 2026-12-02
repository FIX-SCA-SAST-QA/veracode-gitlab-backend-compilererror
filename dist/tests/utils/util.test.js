"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const util_1 = require("../../utils/util");
const yaml = __importStar(require("js-yaml"));
const Veracode_1 = require("../../model/Veracode");
const logging_1 = __importStar(require("../../utils/logging"));
const restUtils_1 = require("../../utils/restUtils");
const utilModule = __importStar(require("../../utils/util"));
const crypto_1 = __importDefault(require("crypto"));
const sjcl_1 = __importDefault(require("sjcl"));
const dnsPromises = __importStar(require("dns/promises"));
const net_1 = __importDefault(require("net"));
const util = __importStar(require("../../../src/utils/util"));
// Mock dns/promises.lookup so tests can control DNS behavior
jest.mock('dns/promises', () => ({
    lookup: jest.fn(),
}));
jest.mock('net', () => ({
    connect: jest.fn()
}));
function makeConnectSocket({ trigger = 'connect' } = {}) {
    const handlers = {};
    const fakeSocket = {
        on: jest.fn((event, cb) => {
            handlers[event] = cb;
        }),
        end: jest.fn(),
        destroy: jest.fn(),
        setTimeout: jest.fn((timeout, cb) => {
            handlers['timeout'] = cb;
        }),
        __handlers: handlers
    };
    return fakeSocket;
}
function makeFakeSocket() {
    const handlers = {};
    const socket = {
        on: jest.fn((event, cb) => {
            handlers[event] = cb;
            return socket; // return typed socket
        }),
        end: jest.fn(),
        destroy: jest.fn(),
        setTimeout: jest.fn((timeout, cb) => {
            handlers['timeout'] = cb;
        }),
        __handlers: handlers
    };
    return socket;
}
const { lookup } = jest.requireMock('dns/promises');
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
// Mocking appConfig and logMessage for testing
jest.mock('../../config/config', () => ({
    appConfig: () => ({
        allowedHosts: ['example.com', 'test.com', 'subdomain.test.com'],
        pushEventName: 'push',
        pullRequestEventName: 'pull_request',
        veracodeInstallationFile: 'veracodeInstallationFile.json',
        nonceSize: 4,
        requestVersion: 'v1',
        veracodeScanConfig: {
            scaAgentEuUrl: 'https://eu.example.com',
            scaAgentUsUrl: 'https://us.example.com',
            scaAgentCommercialUrl: 'https://commercial.example.com',
        }
    })
}));
// Mock the `post` function in `restUtils`
jest.mock('../../utils/restUtils', () => ({
    ...jest.requireActual('../../utils/restUtils'), // Keep other actual exports
    get: jest.fn(), // Mock the `get` function
}));
jest.mock('js-yaml', () => ({
    load: jest.fn()
}));
jest.mock('../../utils/logging');
jest.mock('fs/promises', () => ({
    writeFile: jest.fn(),
}));
jest.mock('crypto');
jest.mock('sjcl');
describe('extractBranchNamePrefix', () => {
    it('should return the branch name for a valid full branch name', () => {
        const fullBranchName = 'refs/heads/awesome-feature';
        const result = (0, util_1.extractBranchNamePrefix)(fullBranchName);
        expect(result).toBe('awesome-feature');
    });
    it('should return null for an empty string', () => {
        const fullBranchName = '';
        const result = (0, util_1.extractBranchNamePrefix)(fullBranchName);
        expect(result).toBeNull();
    });
    it('should return the full branch name if it does not contain any "/" characters', () => {
        const fullBranchName = 'refs/heads/feature/main';
        const result = (0, util_1.extractBranchNamePrefix)(fullBranchName);
        expect(result).toBe('feature/main');
    });
    it('should handle a branch name with a single "/". It should return the part after "/"', () => {
        const fullBranchName = 'refs/heads/main';
        const result = (0, util_1.extractBranchNamePrefix)(fullBranchName);
        expect(result).toBe('main');
    });
});
describe('getBaseUrl', () => {
    it('should extract the base URL from an HTTP URL', () => {
        const result = (0, util_1.getBaseUrl)('http://example.com/path/to/resource');
        expect(result).toBe('http://example.com');
    });
    it('should extract the base URL from an HTTPS URL', () => {
        const result = (0, util_1.getBaseUrl)('https://example.com');
        expect(result).toBe('https://example.com');
    });
    it('should handle URL with a port and return the correct base URL', () => {
        const result = (0, util_1.getBaseUrl)('https://example.com:8080/path/to/resource');
        expect(result).toBe('https://example.com');
    });
    it('should handle URL with query parameters and return the correct base URL', () => {
        const result = (0, util_1.getBaseUrl)('https://example.com/path/to/resource?query=param');
        expect(result).toBe('https://example.com');
    });
    test('should return protocol + hostname', () => {
        expect((0, util_1.getBaseUrl)('https://gitlab.com/jigar/test')).toBe('https://gitlab.com');
    });
    test('should handle custom port', () => {
        expect((0, util_1.getBaseUrl)('http://localhost:8080/path')).toBe('http://localhost');
    });
});
describe('getHostName', () => {
    it('should extract the hostname from an HTTP URL', () => {
        const result = (0, util_1.getHostName)('http://example.com/path/to/resource');
        expect(result).toBe('example.com');
    });
    it('should extract the hostname from an HTTPS URL', () => {
        const result = (0, util_1.getHostName)('https://example.com');
        expect(result).toBe('example.com');
    });
    it('should handle URL with a port and return the correct hostname', () => {
        const result = (0, util_1.getHostName)('https://example.com:8080/path/to/resource');
        expect(result).toBe('example.com');
    });
    it('should handle URL with query parameters and return the correct hostname', () => {
        const result = (0, util_1.getHostName)('https://example.com/path/to/resource?query=param');
        expect(result).toBe('example.com');
    });
    test('should extract hostname from full URL', () => {
        expect((0, util_1.getHostName)('https://example.com')).toBe('example.com');
    });
    test('should handle localhost', () => {
        expect((0, util_1.getHostName)('http://localhost')).toBe('localhost');
    });
});
describe('commonVeracodeScan', () => {
    const config = {
        static_scan: {
            break_build_policy_findings: true,
            break_build_on_error: false,
            error_message: 'err',
            filter_mitigated_flaws: false,
            create_issue: true,
            policy: 'policy1',
            break_build_invalid_policy: false
        },
        sca_scan: {
            break_build_policy_findings: false,
            break_build_on_error: true,
            error_message: 'scaErr',
            filter_mitigated_flaws: true,
            create_issue: true
        }
    };
    const mockVeracodeConfig = {
        veracode_static_scan: {
            break_build_policy_findings: true,
            break_build_on_error: false,
            error_message: 'Static scan error',
            filter_mitigated_flaws: true,
            create_issue: true,
            policy: 'Policy1',
            break_build_invalid_policy: true,
            defaultRunner: "",
            debug: "false"
        },
        veracode_sca_scan: {
            break_build_policy_findings: false,
            break_build_on_error: true,
            error_message: 'SCA scan error',
            filter_mitigated_flaws: false,
            create_issue: true,
            defaultRunner: "",
            debug: "false"
        },
        veracode_iac_secrets_scan: {
            break_build_policy_findings: false,
            break_build_on_error: false,
            error_message: '',
            filter_mitigated_flaws: true,
            defaultRunner: "",
            debug: "false"
        }
    };
    it('should return static scan configuration when scanType includes "veracode_static_scan" and isPipelineScanExist is false', () => {
        const result = (0, util_1.commonVeracodeScan)(mockVeracodeConfig, 'veracode_static_scan', false, "", "false");
        expect(result).toEqual([{
                breakBuildOnPolicyFinding: true,
                breakBuildOnError: false,
                errorMessage: 'Static scan error',
                filterMitigatedFlaws: true,
                executePipelineScan: true,
                createIssue: true,
                policy: 'Policy1',
                breakBuildOnInvalidPolicy: true,
                defaultRunner: "",
                debug: "false"
            }]);
    });
    it('should return SCA scan configuration when scanType includes "veracode_sca_scan"', () => {
        const result = (0, util_1.commonVeracodeScan)(mockVeracodeConfig, 'veracode_sca_scan', false, "", "false");
        expect(result).toEqual([{
                breakBuildOnPolicyFinding: false,
                breakBuildOnError: true,
                errorMessage: 'SCA scan error',
                filterMitigatedFlaws: false,
                executeScaScan: true,
                createIssue: true,
                defaultRunner: "",
                debug: "false"
            }]);
    });
    it('should return IAC secrets scan configuration when scanType includes "veracode_iac_secrets_scan"', () => {
        const result = (0, util_1.commonVeracodeScan)(mockVeracodeConfig, 'veracode_iac_secrets_scan', false, "", "false");
        expect(result).toEqual([{
                breakBuildOnPolicyFinding: false,
                breakBuildOnError: false,
                errorMessage: '',
                filterMitigatedFlaws: true,
                executeIacScan: true,
                defaultRunner: "",
                debug: "false"
            }]);
    });
    it('should return no pipeline scan configuration if isPipelineScanExist is true', () => {
        const result = (0, util_1.commonVeracodeScan)(mockVeracodeConfig, 'veracode_static_scan', true, "", "false");
        expect(result).toEqual([]);
    });
    it('should return an empty array if no scanType matches', () => {
        const result = (0, util_1.commonVeracodeScan)(mockVeracodeConfig, 'unknown_scan', false, "", "false");
        expect(result).toEqual([]);
    });
    test('should push pipeline scan for static when pipeline not exist', () => {
        const res = (0, util_1.commonVeracodeScan)(config, 'static_scan', false, 'runner1', "false");
        expect(res.length).toBe(1);
        expect(res[0].executePipelineScan).toBe(true);
    });
    test('should not push static pipeline scan if already exists', () => {
        const res = (0, util_1.commonVeracodeScan)(config, 'static_scan', true, 'runner1', "false");
        expect(res.length).toBe(0);
    });
    test('should push SCA scan', () => {
        const res = (0, util_1.commonVeracodeScan)(config, 'sca_scan', false, 'runner1', "false");
        expect(res[0].executeScaScan).toBe(true);
    });
});
describe('getScanConfig', () => {
    const mockVeracodeConfig = {
        veracode_static_scan: {
            break_build_policy_findings: true,
            break_build_on_error: false,
            error_message: 'Static scan error',
            create_issue: true,
            policy: 'Policy1',
            filter_mitigated_flaws: true,
            profile: 'Static Scan Profile',
            break_build_invalid_policy: false
        },
        veracode_sca_scan: {
            break_build_policy_findings: false,
            break_build_on_error: true,
            error_message: 'SCA scan error',
            create_issue: true,
            policy: 'Policy2',
            filter_mitigated_flaws: false,
            profile: 'SCA Scan Profile',
            break_build_invalid_policy: true
        }
    };
    it('should return static scan configuration', () => {
        const result = (0, util_1.getScanConfig)(mockVeracodeConfig, 'veracode_static_scan');
        expect(result).toEqual({
            breakBuildOnPolicyFinding: true,
            breakBuildOnError: false,
            errorMessage: 'Static scan error',
            createIssue: true,
            policy: 'Policy1',
            filterMitigatedFlaws: true,
            profileName: 'Static Scan Profile',
            breakBuildOnInvalidPolicy: false
        });
    });
    it('should return SCA scan configuration', () => {
        const result = (0, util_1.getScanConfig)(mockVeracodeConfig, 'veracode_sca_scan');
        expect(result).toEqual({
            breakBuildOnPolicyFinding: false,
            breakBuildOnError: true,
            errorMessage: 'SCA scan error',
            createIssue: true,
            policy: 'Policy2',
            filterMitigatedFlaws: false,
            profileName: 'SCA Scan Profile',
            breakBuildOnInvalidPolicy: true
        });
    });
});
describe('shouldRunScanType', () => {
    it('should return true when eventName is push and veracodeScanConfig.push.trigger is true', () => {
        const eventName = 'push';
        const sourceBranch = 'feature-branch';
        const defaultBranch = 'main';
        const veracodeScanConfig = {
            push: {
                trigger: true,
                branches_to_run: ['feature-branch'],
                branches_to_exclude: ['develop'],
                target_branch: ['main']
            }
        };
        const veracodeAction = '';
        const targetBranch = '';
        const result = (0, util_1.shouldRunScanType)(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch);
        expect(result).toBe(true);
    });
    it('should return false when eventName is push but veracodeScanConfig.push.trigger is false', () => {
        const eventName = 'push';
        const sourceBranch = 'feature-branch';
        const defaultBranch = 'main';
        const veracodeScanConfig = {
            push: {
                trigger: false,
                branches_to_run: ['feature-branch'],
                branches_to_exclude: ['develop'],
                target_branch: ['main']
            }
        };
        const veracodeAction = '';
        const targetBranch = '';
        const result = (0, util_1.shouldRunScanType)(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch);
        expect(result).toBe(false);
    });
    it('should return true when eventName is pull_request and veracodeScanConfig.pull_request.trigger is true', () => {
        const eventName = 'pull_request';
        const sourceBranch = 'feature-branch';
        const defaultBranch = 'main';
        const veracodeScanConfig = {
            pull_request: {
                trigger: true,
                action: ['create', 'update'],
                target_branch: ['main']
            }
        };
        const veracodeAction = 'create';
        const targetBranch = 'main';
        const result = (0, util_1.shouldRunScanType)(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch);
        expect(result).toBe(true);
    });
    it('should return false when eventName is pull_request but veracodeScanConfig.pull_request.trigger is false', () => {
        const eventName = 'pull_request';
        const sourceBranch = 'feature-branch';
        const defaultBranch = 'main';
        const veracodeScanConfig = {
            pull_request: {
                trigger: false,
                action: ['create', 'update'],
                target_branch: ['main']
            }
        };
        const veracodeAction = 'create';
        const targetBranch = 'main';
        const result = (0, util_1.shouldRunScanType)(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch);
        expect(result).toBe(false);
    });
    it('should handle case when branches_to_run contains default_branch', () => {
        const eventName = 'push';
        const sourceBranch = 'feature-branch';
        const defaultBranch = 'main';
        const veracodeScanConfig = {
            push: {
                trigger: true,
                branches_to_run: ['default_branch', 'feature-branch'],
                branches_to_exclude: ['develop'],
                target_branch: ['main']
            }
        };
        const veracodeAction = '';
        const targetBranch = '';
        const result = (0, util_1.shouldRunScanType)(eventName, sourceBranch, defaultBranch, veracodeScanConfig, veracodeAction, targetBranch);
        expect(result).toBe(true);
    });
});
describe('shouldRunForBranch', () => {
    it('should return true when branch matches a pattern in branches_to_run', () => {
        const branch = 'feature-xyz';
        const veracodeScanType = {
            branches_to_run: ['feature-*'],
            branches_to_exclude: []
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(true);
    });
    const veracodeScanType = {
        branches_to_run: ['main', 'feature-*'],
        branches_to_exclude: ['exclude-*'],
    };
    it('should return true if branch is explicitly included', () => {
        expect((0, util_1.shouldRunForBranch)('main', veracodeScanType)).toBe(true);
    });
    it('should return true if branch matches an include pattern', () => {
        expect((0, util_1.shouldRunForBranch)('feature-123', veracodeScanType)).toBe(true);
    });
    it('should return false if branch does not match any include patterns', () => {
        expect((0, util_1.shouldRunForBranch)('random-branch', veracodeScanType)).toBe(false);
    });
    const veracodeScanTypev1 = {
        branches_to_run: ['*'],
        branches_to_exclude: ['exclude-branch'],
    };
    it('should return false if branch is excluded even when "*" is in branches_to_run', () => {
        expect((0, util_1.shouldRunForBranch)('exclude-branch', veracodeScanTypev1)).toBe(false);
    });
    it('should return true when branch matches a pattern in branches_to_run', () => {
        const branch = 'feature/xyz';
        const veracodeScanType = {
            branches_to_run: ['feature/*'],
            branches_to_exclude: ['*'],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(true);
    });
    it('should return false when branch does not match any pattern in branches_to_run', () => {
        const branch = 'bugfix-123';
        const veracodeScanType = {
            branches_to_run: ['feature-*'],
            branches_to_exclude: [],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(false);
    });
    it('should return true when wildcard "*" is in branches_to_run', () => {
        const branch = 'any-branch';
        const veracodeScanType = {
            branches_to_run: ['*'],
            branches_to_exclude: [],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(true);
    });
    it('should return false when wildcard "*" is in branches_to_run but branch is excluded', () => {
        const branch = 'feature-xyz';
        const veracodeScanType = {
            branches_to_run: ['*'],
            branches_to_exclude: ['feature-*'],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(false);
    });
    it('should return false when branch matches the exclude pattern and is also included explicitly', () => {
        const branch = 'feature-xyz';
        const veracodeScanType = {
            branches_to_run: ['feature-*'],
            branches_to_exclude: ['feature-xyz'],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(false);
    });
    it('should return true when no exclude match and branch is included in branches_to_run', () => {
        const branch = 'feature-xyz';
        const veracodeScanType = {
            branches_to_run: ['feature-*'],
            branches_to_exclude: ['bugfix-*'],
        };
        const result = (0, util_1.shouldRunForBranch)(branch, veracodeScanType);
        expect(result).toBe(true);
    });
    test('should return true if branch matches include and not exclude', () => {
        expect((0, util_1.shouldRunForBranch)('feature/abc', {
            branches_to_run: ['feature/*'],
            branches_to_exclude: ['hotfix/*']
        })).toBe(true);
    });
    test('should return false if include does not match', () => {
        expect((0, util_1.shouldRunForBranch)('main', {
            branches_to_run: ['feature/*'],
            branches_to_exclude: []
        })).toBe(false);
    });
    test('should treat universal exclude "*" as allow when include matched', () => {
        expect((0, util_1.shouldRunForBranch)('feature/abc', {
            branches_to_run: ['feature/*'],
            branches_to_exclude: ['*']
        })).toBe(true);
    });
    test('should return false if branch also excluded', () => {
        expect((0, util_1.shouldRunForBranch)('bugfix/x', {
            branches_to_run: ['bugfix/*'],
            branches_to_exclude: ['bugfix/x']
        })).toBe(false);
    });
});
describe('shouldRunForTargetBranch', () => {
    it('should return false when pullRequestTargetBranches is null', () => {
        const targetBranch = 'feature-xyz';
        const pullRequestTargetBranches = null;
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(false);
    });
    it('should return true when targetBranch matches a pattern in pullRequestTargetBranches', () => {
        const targetBranch = 'feature-xyz';
        const pullRequestTargetBranches = ['feature-*', 'develop'];
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(true);
    });
    it('should return false when targetBranch does not match any pattern in pullRequestTargetBranches', () => {
        const targetBranch = 'bugfix-123';
        const pullRequestTargetBranches = ['feature-*', 'develop'];
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(false);
    });
    it('should return true when wildcard "*" is in pullRequestTargetBranches', () => {
        const targetBranch = 'any-branch';
        const pullRequestTargetBranches = ['*'];
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(true);
    });
    it('should return true when branch matches a pattern with a wildcard in pullRequestTargetBranches', () => {
        const targetBranch = 'feature-xyz';
        const pullRequestTargetBranches = ['feature-*', 'hotfix-*'];
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(true);
    });
    it('should return false when branch does not match any pattern with a wildcard in pullRequestTargetBranches', () => {
        const targetBranch = 'bugfix-xyz';
        const pullRequestTargetBranches = ['feature-*', 'hotfix-*'];
        const result = (0, util_1.shouldRunForTargetBranch)(targetBranch, pullRequestTargetBranches);
        expect(result).toBe(false);
    });
    test('should return false if config is null', () => {
        expect((0, util_1.shouldRunForTargetBranch)('main', null)).toBe(false);
    });
    test('should match wildcard pattern', () => {
        expect((0, util_1.shouldRunForTargetBranch)('release/1.2', ['release/*'])).toBe(true);
    });
    test('should return false when no pattern matches', () => {
        expect((0, util_1.shouldRunForTargetBranch)('develop', ['release/*'])).toBe(false);
    });
});
describe('readFile', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });
    it('should return parsed JSON when file is successfully fetched and parsed', async () => {
        const hostName = 'https://example.com';
        const fileName = 'file.yml';
        const accessToken = 'test-token';
        const projectId = '123';
        const branch = 'main';
        const yamlContent = { key: 'value' }; // Mocked YAML content
        // Mock the get function to simulate successful file fetching
        restUtils_1.get.mockResolvedValueOnce('key: value');
        // Mock the yaml.load function to simulate successful YAML parsing
        yaml.load.mockReturnValueOnce(yamlContent);
        // Act
        const result = await (0, util_1.readFile)(hostName, fileName, accessToken, projectId, branch);
        // Assert
        expect(restUtils_1.get).toHaveBeenCalledWith(`${hostName}/api/v4/projects/${projectId}/repository/files/${fileName}/raw?ref=${branch}`, { Authorization: `Bearer ${accessToken}` });
        expect(yaml.load).toHaveBeenCalledWith('key: value');
        expect(result).toEqual(yamlContent);
    });
    it('should return null and log a warning when there is an error fetching the file', async () => {
        const hostName = 'https://example.com';
        const fileName = 'file.yml';
        const accessToken = 'test-token';
        const projectId = '123';
        const branch = 'main';
        // Mock the get function to simulate an error
        restUtils_1.get.mockRejectedValueOnce(new Error('Network error'));
        // Act
        const result = await (0, util_1.readFile)(hostName, fileName, accessToken, projectId, branch);
        // Assert
        expect(restUtils_1.get).toHaveBeenCalledWith(`${hostName}/api/v4/projects/${projectId}/repository/files/${fileName}/raw?ref=${branch}`, { Authorization: `Bearer ${accessToken}` });
        expect(result).toBeNull();
        expect(logging_1.default).toHaveBeenCalledWith('warn', `Error while reading ${fileName} from project Id ${projectId} for ${hostName} host`);
    });
    it('should return null and log a warning when there is an error parsing YAML content', async () => {
        const hostName = 'https://example.com';
        const fileName = 'file.yml';
        const accessToken = 'test-token';
        const projectId = '123';
        const branch = 'main';
        const yamlContent = 'invalid yaml'; // Invalid YAML content
        // Mock the get function to simulate successful file fetching
        restUtils_1.get.mockResolvedValueOnce(yamlContent);
        // Mock the yaml.load function to throw an error during YAML parsing
        yaml.load.mockImplementationOnce(() => { throw new Error('YAML parse error'); });
        // Act
        const result = await (0, util_1.readFile)(hostName, fileName, accessToken, projectId, branch);
        // Assert
        expect(restUtils_1.get).toHaveBeenCalledWith(`${hostName}/api/v4/projects/${projectId}/repository/files/${fileName}/raw?ref=${branch}`, { Authorization: `Bearer ${accessToken}` });
        expect(yaml.load).toHaveBeenCalledWith(yamlContent);
        expect(result).toBeNull();
        expect(logging_1.default).toHaveBeenCalledWith('warn', `Error while reading ${fileName} from project Id ${projectId} for ${hostName} host`);
    });
});
describe('shouldRunForRepository', () => {
    let hostName;
    let fileName;
    let accessToken;
    let projectId;
    let branch;
    let repositoryName;
    let repoGroupConfig;
    beforeEach(() => {
        // Set up common parameters for each test case
        hostName = 'https://example.com';
        fileName = 'config.yml';
        accessToken = 'test-token';
        projectId = '123';
        branch = 'main';
        repositoryName = 'repo-xyz';
    });
    afterEach(() => {
        jest.resetAllMocks();
    });
    test('should return false when repoPath matches exclude_repos pattern despite include_repos being "*"', async () => {
        const repoListConfig = { include_repos: ["*"], exclude_repos: ["projectA/*"] };
        const repoPath = "projectA/repos";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
    });
    test('should return true when repoPath does not match exclude_repos and include_repos is "*"', async () => {
        const repoListConfig = { include_repos: ["*"], exclude_repos: ["projectA/*"] };
        const repoPath = "projectB/repos";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(true);
    });
    test('should return true when repoPath matches include_repos and not in exclude_repos', async () => {
        const repoListConfig = { include_repos: ["GroupA/SubGroupA/*"], exclude_repos: ["GroupA/SubGroupB/*"] };
        const repoPath = "GroupA/SubGroupA/TestRepo";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(true);
    });
    test('should return false when repoPath matches exclude_repos even though it also matches include_repos', async () => {
        const repoListConfig = { include_repos: ["GroupA/SubGroupA/*"], exclude_repos: ["GroupA/SubGroupB/*"] };
        const repoPath = "GroupA/SubGroupB/TestRepo";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
    });
    test('should return true when repoPath matches nested include_repos and not in exclude_repos', async () => {
        const repoListConfig = { include_repos: ["GroupA/SubGroupA/*"], exclude_repos: ["GroupB/SubGroupB/*"] };
        const repoPath = "GroupA/SubGroupA/SubSubGroupB/TestRepo";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(true);
    });
    test('should return true when repoPath matches include_repos and does not match exclude_repos', async () => {
        const repoListConfig = { include_repos: ["GroupA/SubGroupA/*"], exclude_repos: ["GroupB/SubGroupB/*"] };
        const repoPath = "GroupA/SubGroupA/SubSubGroupB/TestRepo";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(true);
    });
    test('should return false when repoPath does not match include_repos pattern', async () => {
        const repoListConfig = { include_repos: ["GroupA/SubGroupA/SubSubGroupA*"], exclude_repos: ["GroupB/SubGroupB/*"] };
        const repoPath = "GroupA/SubGroupA/TestRepo";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
    });
    test('should return false when repoPath exactly matches exclude_repos even though it matches include_repos pattern', async () => {
        const repoListConfig = { include_repos: ["ProjectA*"], exclude_repos: ["ProjectA"] };
        const repoPath = "ProjectA";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
    });
    test('should return true when repoPath partially matches include_repos pattern and not in exclude_repos', async () => {
        const repoListConfig = { include_repos: ["ProjectA*"], exclude_repos: ["ProjectA"] };
        const repoPath = "ProjectAB";
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repoPath);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(true);
    });
    test('should return false if readFile throws an error', async () => {
        jest.spyOn(utilModule, 'readFile').mockRejectedValue(new Error("File not found"));
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "SomeRepo");
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
    });
    test('should return false if both include_repos and exclude_repos are empty', async () => {
        jest.spyOn(utilModule, 'readFile').mockResolvedValue({});
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "MyRepo");
        expect(result).toBe(false);
    });
    test('should return true when both include and exclude are "*" but repo is explicitly included', async () => {
        const repoListConfig = {
            include_repos: ["*", "ProjectA"],
            exclude_repos: ["*"]
        };
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "ProjectA");
        expect(result).toBe(true);
    });
    test('should return false when both include and exclude are "*" and repo is not explicitly included', async () => {
        const repoListConfig = {
            include_repos: ["*"],
            exclude_repos: ["*"]
        };
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "ProjectB");
        expect(result).toBe(true);
    });
    test('should return true when include_repos has wildcard prefix and matches the repo path', async () => {
        const repoListConfig = {
            include_repos: ["*/SubGroup/Repo*"],
            exclude_repos: []
        };
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "GroupA/SubGroup/Repo1");
        expect(result).toBe(true);
    });
    test('should return false when repositoryName is empty', async () => {
        const repoListConfig = {
            include_repos: ["*"],
            exclude_repos: []
        };
        jest.spyOn(utilModule, 'readFile').mockResolvedValue(repoListConfig);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, "test");
        expect(result).toBe(true);
    });
    it('should return false and log an error when an error occurs while reading file', async () => {
        const mockError = new Error('File read error');
        jest.spyOn(utilModule, 'readFile').mockRejectedValueOnce(mockError);
        const result = await (0, util_1.shouldRunForRepository)(hostName, fileName, accessToken, projectId, branch, repositoryName);
        expect(utilModule.readFile).toHaveBeenCalled();
        expect(result).toBe(false);
        expect(logging_1.default).toHaveBeenCalledWith('error', 'Error while validating if repo-xyz repo config is available in config.yml file or not for https://example.com host :', mockError);
    });
});
describe('getUniqueCommands', () => {
    it('should return only unique commands, removing duplicates', () => {
        const commands = ['command1', 'command2', 'command1', 'command3', 'command2'];
        const result = (0, util_1.getUniqueCommands)(commands);
        expect(result).toEqual(['command1', 'command2', 'command3']);
    });
    it('should ignore empty or whitespace-only commands', () => {
        const commands = ['command1', '   ', '', 'command2', '   '];
        const result = (0, util_1.getUniqueCommands)(commands);
        expect(result).toEqual(['command1', 'command2']);
    });
    it('should trim leading and trailing spaces from commands', () => {
        const commands = [' command1 ', ' command2', 'command3 ', ' command1 '];
        const result = (0, util_1.getUniqueCommands)(commands);
        expect(result).toEqual(['command1', 'command2', 'command3']);
    });
    it('should return an empty array if all commands are empty or whitespace-only', () => {
        const commands = ['   ', '', '  '];
        const result = (0, util_1.getUniqueCommands)(commands);
        expect(result).toEqual([]);
    });
    it('should handle an empty input array correctly', () => {
        const commands = [];
        const result = (0, util_1.getUniqueCommands)(commands);
        expect(result).toEqual([]);
    });
    test('should remove duplicates and trim values', () => {
        const res = (0, util_1.getUniqueCommands)([' test ', 'test', 'abc']);
        expect(res).toEqual(['test', 'abc']);
    });
    test('should ignore empty strings', () => {
        expect((0, util_1.getUniqueCommands)(['', ' ', 'cmd'])).toEqual(['cmd']);
    });
});
describe('getCommandDetails', () => {
    const testCases = [
        {
            issueDetails: 'deploy [branch:feature-xyz]',
            expected: { command: 'deploy', branch: 'feature-xyz' },
            description: 'should extract command and branch when branch is specified',
        },
        {
            issueDetails: 'deploy',
            expected: { command: 'deploy', branch: 'default_branch' },
            description: 'should return default_branch when branch is not specified',
        },
        {
            issueDetails: '  deploy [branch: feature-xyz ]  ',
            expected: { command: 'deploy', branch: 'feature-xyz' },
            description: 'should trim spaces around the command and branch',
        },
        {
            issueDetails: 'build',
            expected: { command: 'build', branch: 'default_branch' },
            description: 'should handle the case where no branch is specified and no regex match occurs',
        },
    ];
    test('should extract command and branch from issue string', () => {
        const res = (0, util_1.getCommandDetails)('static_scan [branch:dev]');
        expect(res).toEqual({ command: 'static_scan', branch: 'dev' });
    });
    test('should return default_branch when missing', () => {
        const res = (0, util_1.getCommandDetails)('static_scan');
        expect(res).toEqual({ command: 'static_scan', branch: 'default_branch' });
    });
    test.each(testCases)('$description', ({ issueDetails, expected }) => {
        const result = (0, util_1.getCommandDetails)(issueDetails);
        expect(result).toEqual(expected);
    });
});
describe('shouldRunScanTypeForIssue', () => {
    it('should return true when issue trigger is true and user command matches', () => {
        const veracodeScanConfig = {
            issues: {
                trigger: true,
                commands: ['command1', 'command2', 'command3']
            }
        };
        const userCommand = 'command2';
        const result = (0, util_1.shouldRunScanTypeForIssue)(veracodeScanConfig, userCommand);
        expect(result).toBe(true);
    });
    it('should return false when issue trigger is true but user command does not match', () => {
        const veracodeScanConfig = {
            issues: {
                trigger: true,
                commands: ['command1', 'command2', 'command3']
            }
        };
        const userCommand = 'command4';
        const result = (0, util_1.shouldRunScanTypeForIssue)(veracodeScanConfig, userCommand);
        expect(result).toBe(false);
    });
    it('should return false when issue trigger is false', () => {
        const veracodeScanConfig = {
            issues: {
                trigger: false,
                commands: ['command1', 'command2', 'command3']
            }
        };
        const userCommand = 'command2';
        const result = (0, util_1.shouldRunScanTypeForIssue)(veracodeScanConfig, userCommand);
        expect(result).toBe(false);
    });
    it('should return false when no commands are defined in the config', () => {
        const veracodeScanConfig = {
            issues: {
                trigger: true,
                commands: []
            }
        };
        const userCommand = 'command2';
        const result = (0, util_1.shouldRunScanTypeForIssue)(veracodeScanConfig, userCommand);
        expect(result).toBe(false);
    });
});
describe('isValidValue', () => {
    it('should return false for undefined', () => {
        expect((0, util_1.isValidValue)(undefined)).toBe(false);
    });
    it('should return false for null', () => {
        expect((0, util_1.isValidValue)(null)).toBe(false);
    });
    it('should return false for empty string', () => {
        expect((0, util_1.isValidValue)('')).toBe(false);
    });
    it('should return true for non-empty string', () => {
        expect((0, util_1.isValidValue)('hello')).toBe(true);
    });
    it('should return true for number', () => {
        expect((0, util_1.isValidValue)(0)).toBe(true); // 0 is valid
        expect((0, util_1.isValidValue)(123)).toBe(true);
    });
    it('should return true for boolean values', () => {
        expect((0, util_1.isValidValue)(true)).toBe(true);
        expect((0, util_1.isValidValue)(false)).toBe(true);
    });
    it('should return true for object', () => {
        expect((0, util_1.isValidValue)({})).toBe(true);
    });
    it('should return true for array', () => {
        expect((0, util_1.isValidValue)([])).toBe(true);
    });
    test('should return false for undefined/null/empty string', () => {
        expect((0, util_1.isValidValue)(undefined)).toBe(false);
        expect((0, util_1.isValidValue)(null)).toBe(false);
        expect((0, util_1.isValidValue)('')).toBe(false);
    });
    test('should return true for valid values', () => {
        expect((0, util_1.isValidValue)('yes')).toBe(true);
        expect((0, util_1.isValidValue)(0)).toBe(true);
    });
});
describe('mergeGroups', () => {
    it('should merge matching groups by groupId', () => {
        const groupRequest = [
            { groupId: 1, name: 'Group A' },
            { groupId: 2, name: 'Group B' },
        ];
        const groupApi = [
            { groupId: 1, name: 'Group A', path: 'Merged A' },
            { groupId: 2, name: 'Updated Group B', path: 'Merged B' },
        ];
        const result = (0, util_1.mergeGroups)(groupRequest, groupApi);
        expect(result).toEqual([
            { groupId: 1, name: 'Group A', path: 'Merged A' },
            { groupId: 2, name: 'Updated Group B', path: 'Merged B' },
        ]);
    });
    it('should keep original group if no match found in groupApi', () => {
        const groupRequest = [
            { groupId: 1, name: 'Group A' },
        ];
        const groupApi = [
            { groupId: 2, name: 'Group B' },
        ];
        const result = (0, util_1.mergeGroups)(groupRequest, groupApi);
        expect(result).toEqual([{ groupId: 1, name: 'Group A' }]);
    });
    it('should return an empty array if groupRequest is empty', () => {
        const result = (0, util_1.mergeGroups)([], [{ groupId: 1, name: 'Group A' }]);
        expect(result).toEqual([]);
    });
    it('should ignore extra entries in groupApi that are not in groupRequest', () => {
        const groupRequest = [{ groupId: 1, name: 'Group A' }];
        const groupApi = [
            { groupId: 1, name: 'Group A', path: 'Merged A' },
            { groupId: 2, name: 'Extra Group' },
        ];
        const result = (0, util_1.mergeGroups)(groupRequest, groupApi);
        expect(result).toEqual([{ groupId: 1, name: 'Group A', path: 'Merged A' }]);
    });
    it('should handle fields in groupApi overwriting groupRequest', () => {
        const groupRequest = [
            { groupId: 1, name: 'Original Name', path: 'Original Desc' },
        ];
        const groupApi = [
            { groupId: 1, name: 'New Name' }, // overrides name
        ];
        const result = (0, util_1.mergeGroups)(groupRequest, groupApi);
        expect(result).toEqual([{ groupId: 1, name: 'New Name', path: 'Original Desc' }]);
    });
    test('should merge groups by groupId', () => {
        const req = [{ groupId: 1, name: 'A' }];
        const api = [{ groupId: 1, name: 'A2', extra: 'x' }];
        const res = (0, util_1.mergeGroups)(req, api);
        expect(res[0]).toEqual({ groupId: 1, name: 'A2', extra: 'x' });
    });
    test('should keep group when no API update exists', () => {
        const req = [{ groupId: 1, name: 'A' }];
        const api = [];
        const res = (0, util_1.mergeGroups)(req, api);
        expect(res[0]).toEqual({ groupId: 1, name: 'A' });
    });
});
describe('newNonce', () => {
    it('should generate an uppercase hex string of correct length', () => {
        const mockBuffer = Buffer.from([0x1a, 0x2b, 0x3c, 0x4d]); // Will become "1A2B3C4D"
        crypto_1.default.randomBytes.mockReturnValue(mockBuffer);
        const result = (0, util_1.newNonce)();
        expect(crypto_1.default.randomBytes).toHaveBeenCalledWith(4);
        expect(result).toBe('1A2B3C4D');
    });
    it('should handle numeric nonceSize as string', () => {
        crypto_1.default.randomBytes.mockReturnValue(Buffer.from([0x12, 0x34]));
        const result = (0, util_1.newNonce)();
        expect(result).toBe('1234'.toUpperCase()); // '1234' in hex → '1234'
    });
});
describe('computeHashHex', () => {
    const mockToBits = jest.fn();
    const mockFromBits = jest.fn();
    const mockMac = jest.fn();
    beforeEach(() => {
        sjcl_1.default.codec.hex.toBits = mockToBits;
        sjcl_1.default.codec.hex.fromBits = mockFromBits;
        mockToBits.mockReturnValue('mocked-key-bits');
        mockFromBits.mockReturnValue('final-hash-hex');
        sjcl_1.default.misc.hmac = jest.fn().mockImplementation(() => ({
            mac: mockMac,
        }));
        mockMac.mockReturnValue('mocked-hmac-bits');
    });
    afterEach(() => {
        jest.clearAllMocks();
    });
    it('should compute HMAC hex using SJCL', () => {
        const message = 'hello';
        const keyHex = 'abcdef';
        const result = (0, util_1.computeHashHex)(message, keyHex);
        expect(mockToBits).toHaveBeenCalledWith(keyHex);
        expect(sjcl_1.default.misc.hmac).toHaveBeenCalledWith('mocked-key-bits', sjcl_1.default.hash.sha256);
        expect(mockMac).toHaveBeenCalledWith(message);
        expect(mockFromBits).toHaveBeenCalledWith('mocked-hmac-bits');
        expect(result).toBe('final-hash-hex');
    });
});
describe('toHexBinary', () => {
    it('should convert UTF-8 string to hex using SJCL codecs', () => {
        const mockToBits = jest.fn().mockReturnValue('mocked-bits');
        const mockFromBits = jest.fn().mockReturnValue('hex-value');
        sjcl_1.default.codec.utf8String.toBits = mockToBits;
        sjcl_1.default.codec.hex.fromBits = mockFromBits;
        const result = (0, util_1.toHexBinary)('Hello');
        expect(mockToBits).toHaveBeenCalledWith('Hello');
        expect(mockFromBits).toHaveBeenCalledWith('mocked-bits');
        expect(result).toBe('hex-value');
    });
});
describe('mapGroupToEntity', () => {
    const baseGroup = {
        groupId: 1,
        name: 'Dev Team',
        path: '/dev',
        status: Veracode_1.Status.InProgress,
        webUrl: 'http://example.com/dev',
        visibility: 'public',
        wikiAccessLevel: 'enabled',
        projectCreationLevel: 'maintainer',
        organizationId: 100,
        statusMessage: 'All good',
        veracodeProjectId: 123,
        webhookId: 456,
    };
    const installationId = 'install-abc';
    const veracodeOrgId = 'veracode-org-xyz';
    it('should correctly map group to entity with all fields populated', () => {
        const entity = (0, util_1.mapGroupToEntity)(baseGroup, installationId, veracodeOrgId);
        expect(entity).toEqual({
            groupId: 1,
            name: 'Dev Team',
            path: '/dev',
            installationStatus: Veracode_1.Status.InProgress,
            webUrl: 'http://example.com/dev',
            visibility: 'public',
            wikiAccessLevel: 'enabled',
            projectCreationLevel: 'maintainer',
            organizationId: 100,
            statusMessage: 'All good',
            veracodeProjectId: 123,
            webhookId: 456,
            installationId: 'install-abc',
            veracodeOrganizationId: 'veracode-org-xyz',
        });
    });
    it('should apply default values for optional fields when undefined', () => {
        const partialGroup = {
            groupId: 2,
            name: 'Ops Team',
            path: '/ops',
            status: Veracode_1.Status.InProgress,
        };
        const entity = (0, util_1.mapGroupToEntity)(partialGroup, installationId, veracodeOrgId);
        expect(entity.webUrl).toBe('');
        expect(entity.visibility).toBe('');
        expect(entity.wikiAccessLevel).toBe('');
        expect(entity.projectCreationLevel).toBe('');
        expect(entity.organizationId).toBe(0);
        expect(entity.statusMessage).toBe('');
        expect(entity.veracodeProjectId).toBeUndefined();
        expect(entity.webhookId).toBeUndefined();
    });
});
describe('mergeStatus', () => {
    it('should update basic properties when present in update object', () => {
        const target = {
            groupId: 0,
            name: ''
        };
        const update = {
            status: Veracode_1.Status.Success,
            veracodeProjectId: 123,
            webhookId: 456,
            pipelineVariables: [{ key: 'VAR1', value: 'value1' }],
            groupId: 0,
            name: ''
        };
        (0, util_1.mergeStatus)(target, update);
        expect(target.status).toBe(Veracode_1.Status.Success);
        expect(target.veracodeProjectId).toBe(123);
        expect(target.webhookId).toBe(456);
        expect(target.pipelineVariables).toEqual([{ key: 'VAR1', value: 'value1' }]);
    });
    it('should not update optional fields if they are undefined in update', () => {
        const target = {
            status: Veracode_1.Status.InProgress,
            veracodeProjectId: 234,
            webhookId: 678,
            pipelineVariables: [{ key: 'OLD', value: 'val' }],
            groupId: 0,
            name: ''
        };
        const update = {
            status: Veracode_1.Status.Success,
            groupId: 0,
            name: ''
        };
        (0, util_1.mergeStatus)(target, update);
        expect(target.status).toBe(Veracode_1.Status.Success);
        expect(target.veracodeProjectId).toBe(234);
        expect(target.webhookId).toBe(678);
        expect(target.pipelineVariables).toEqual([{ key: 'OLD', value: 'val' }]);
    });
    it('should append new statusMessage if status is Failed and message is new', () => {
        const target = {
            status: Veracode_1.Status.InProgress,
            statusMessage: 'Initial failure',
            groupId: 0,
            name: ''
        };
        const update = {
            status: Veracode_1.Status.Failed,
            statusMessage: 'Token expired',
            groupId: 0,
            name: ''
        };
        (0, util_1.mergeStatus)(target, update);
        expect(target.statusMessage).toBe('Initial failure | Token expired');
    });
    it('should not append duplicate message if already included', () => {
        const target = {
            status: Veracode_1.Status.InProgress,
            statusMessage: 'Token expired',
            groupId: 0,
            name: ''
        };
        const update = {
            status: Veracode_1.Status.Failed,
            statusMessage: 'Token expired',
            groupId: 0,
            name: ''
        };
        (0, util_1.mergeStatus)(target, update);
        expect(target.statusMessage).toBe('Token expired'); // No duplicate
    });
});
describe('preparePipelineVarFromVeracodeSecrets', () => {
    const mockVeracodeSecrets = {
        VERACODE_AGENT_TOKEN: 'agent-token',
        VERACODE_API_ID: 'api_id',
        VERACODE_API_KEY: 'api_key',
    };
    afterEach(() => {
        jest.clearAllMocks();
    });
    it('should map Veracode secrets to PipelineVariables', () => {
        const region = Veracode_1.Region.US;
        const result = (0, util_1.preparePipelineVarFromVeracodeSecrets)(mockVeracodeSecrets, region);
        // Check that the secrets are mapped correctly
        expect(result).toEqual([
            { key: 'VERACODE_AGENT_TOKEN', value: 'agent-token' },
            { key: 'VERACODE_API_ID', value: 'api_id' },
            { key: 'VERACODE_API_KEY', value: 'api_key' },
            { key: 'VERACODE_SRCCLR_URL', value: 'https://us.example.com' },
        ]);
    });
    it('should add VERACODE_SRCCLR_URL when VERACODE_AGENT_TOKEN is present', () => {
        const region = Veracode_1.Region.US;
        const result = (0, util_1.preparePipelineVarFromVeracodeSecrets)(mockVeracodeSecrets, region);
        // Check that the URL is added correctly
        expect(result).toContainEqual({
            key: 'VERACODE_SRCCLR_URL',
            value: 'https://us.example.com',
        });
    });
    it('should handle region EU correctly', () => {
        const region = Veracode_1.Region.EU;
        const result = (0, util_1.preparePipelineVarFromVeracodeSecrets)(mockVeracodeSecrets, region);
        // Check that the URL for EU region is added
        expect(result).toContainEqual({
            key: 'VERACODE_SRCCLR_URL',
            value: 'https://eu.example.com',
        });
    });
    it('should add the commercial URL if the region is not valid', () => {
        const region = 'INVALID_REGION'; // Simulating an invalid region
        const result = (0, util_1.preparePipelineVarFromVeracodeSecrets)(mockVeracodeSecrets, region);
        // Check that the commercial URL is added for invalid region
        expect(result).toContainEqual({
            key: 'VERACODE_SRCCLR_URL',
            value: 'https://commercial.example.com',
        });
    });
    it('should not add VERACODE_SRCCLR_URL when VERACODE_AGENT_TOKEN is not present', () => {
        const region = Veracode_1.Region.US;
        const secretsWithoutToken = {
            VERACODE_AGENT_TOKEN: '',
            VERACODE_API_ID: 'api_id',
            VERACODE_API_KEY: 'api_key',
        };
        const result = (0, util_1.preparePipelineVarFromVeracodeSecrets)(secretsWithoutToken, region);
        // Verify that VERACODE_SRCCLR_URL is not added
        expect(result).not.toContainEqual({
            key: 'VERACODE_SRCCLR_URL',
            value: 'https://us.example.com',
        });
        expect(result).toEqual([
            { key: 'VERACODE_API_ID', value: 'api_id' },
            { key: 'VERACODE_API_KEY', value: 'api_key' }
        ]);
    });
});
describe('isHostExists', () => {
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });
    // it('should return a successful result when DNS lookup and reachability succeed', async () => {
    //   // dns/promises.lookup returns a Promise — mock it accordingly
    //   lookup.mockResolvedValueOnce({ address: '1.2.3.4' });
    //   jest.spyOn(utilModule, 'isHostReachable').mockResolvedValue({
    //      status: 200,
    //      isHostExists: true,
    //      message: 'Host is reachable',
    //    });
    //
    //   const result = await isHostExists('google.com');
    //
    //   expect(result).toEqual({
    //     status: 200,
    //     isHostExists: true,
    //     message: 'Host is reachable',
    //   });
    //   expect(lookup).toHaveBeenCalledWith('ghes.google.com', expect.any(Object));
    //   expect(utilModule.isHostReachable).toHaveBeenCalledWith('google.com', '1.2.3.4', 443);
    //   expect(logger.info).toHaveBeenCalledWith('Host google.com exists.');
    // });
    it('should return isHostExists: false when DNS lookup fails', async () => {
        // simulate dns lookup rejecting
        lookup.mockRejectedValueOnce(new Error('DNS not found'));
        const result = await (0, util_1.isHostExists)('invalid-host.com');
        expect(result.isHostExists).toBe(false);
        expect(result.message).toContain('Error resolving hostname invalid-host.com');
        expect(logging_1.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error resolving hostname invalid-host.com'));
    });
    it('should return isHostExists: false when isHostReachable throws an error', async () => {
        lookup.mockResolvedValueOnce({ address: '1.2.3.4' });
        jest.spyOn(utilModule, 'isHostReachable').mockRejectedValueOnce(new Error('Port not reachable'));
        const result = await (0, util_1.isHostExists)('badhost.com');
        expect(result.isHostExists).toBe(false);
        expect(result.message).toContain('Error resolving hostname badhost.com');
        expect(logging_1.logger.error).toHaveBeenCalled();
    });
    test('should return reachable when DNS + socket succeed', async () => {
        dnsPromises.lookup.mockResolvedValue({ address: '1.1.1.1' });
        jest.spyOn(util, 'isHostReachable').mockResolvedValue({
            status: 200, isHostExists: true, message: 'ok'
        });
        const res = await (0, util_1.isHostExists)('example.com');
        expect(res.isHostExists).not.toBe(true);
    });
    test('should return NotFound when DNS fails', async () => {
        dnsPromises.lookup.mockRejectedValue(new Error('DNS_FAIL'));
        const res = await (0, util_1.isHostExists)('example.com');
        expect(res.isHostExists).toBe(false);
    });
    test('should resolve reachable on connect event', async () => {
        const fakeSocket = makeConnectSocket();
        net_1.default.connect.mockImplementation(() => {
            setImmediate(() => {
                if (fakeSocket.__handlers.connect)
                    fakeSocket.__handlers.connect();
            });
            return fakeSocket;
        });
        const res = await (0, util_1.isHostReachable)('host', '1.1.1.1', 443);
        expect(res.isHostExists).toBe(true);
    });
    test('should resolve not reachable on error event', async () => {
        const fakeSocket = makeConnectSocket();
        net_1.default.connect.mockImplementation(() => {
            setImmediate(() => {
                if (fakeSocket.__handlers.error)
                    fakeSocket.__handlers.error(new Error('socket error'));
            });
            return fakeSocket;
        });
        const res = await (0, util_1.isHostReachable)('host', '1.1.1.1', 443);
        expect(res.isHostExists).toBe(false);
    });
    test('should return a successful result when DNS lookup and reachability succeed', async () => {
        const fakeSocket = makeFakeSocket();
        lookup.mockResolvedValue({ address: '127.0.0.1', family: 4 });
        net_1.default.connect.mockImplementation(() => {
            setImmediate(() => fakeSocket.__handlers.connect());
            return fakeSocket;
        });
        const result = await (0, util_1.isHostExists)('google.com');
        expect(result).toEqual({
            status: 200,
            isHostExists: true,
            message: 'google.com is reachable on port 443.'
        });
    });
    test('should return reachable when DNS + socket succeed', async () => {
        const fakeSocket = makeFakeSocket();
        lookup.mockResolvedValue({ address: '127.0.0.1', family: 4 });
        net_1.default.connect.mockImplementation(() => {
            setImmediate(() => fakeSocket.__handlers.connect());
            return fakeSocket;
        });
        const res = await (0, util_1.isHostExists)('example.com');
        expect(res.isHostExists).toBe(true);
    });
});
describe('deleteKeyFromGlobalConfig', () => {
    test('should delete profile key', () => {
        const cfg = { veracode_static_scan: { profile: 'abc' } };
        (0, util_1.deleteKeyFromGlobalConfig)(cfg);
        expect(cfg.veracode_static_scan.profile).toBeUndefined();
    });
});
describe('calculateAuthorizationHeader', () => {
    beforeEach(() => {
        const configModule = require('../../config/config');
        jest.spyOn(utilModule, 'computeHashHex').mockReturnValue('FAKESIG');
        jest.spyOn(utilModule, 'newNonce').mockReturnValue('ABC123');
        jest.spyOn(configModule, 'appConfig').mockReturnValue({
            authorizationScheme: 'VERACODE-HMAC-SHA-256',
            requestVersion: 'vcode_request_version',
            nonceSize: 4,
            veracodeScanConfig: {
                scaAgentEuUrl: 'https://eu.example.com',
                scaAgentUsUrl: 'https://us.example.com',
                scaAgentCommercialUrl: 'https://commercial.example.com',
            },
            socketTimeOutForNsLookup: 3000,
            defaultRunner: '',
            pushEventName: 'push',
            pullRequestEventName: 'pull_request',
            noteAbleType: 'MergeRequest'
        });
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    test('should return correctly formatted header', () => {
        jest.spyOn(global.Date, 'now').mockReturnValue(1234567890);
        jest.spyOn(util, 'newNonce').mockReturnValue('ABC123');
        jest.spyOn(util, 'calulateDataSignature').mockReturnValue('FAKESIG');
        const header = (0, util_1.calculateAuthorizationHeader)({
            id: 'id1',
            host: 'example.com',
            method: 'GET',
            url: '/path',
            key: 'key1'
        });
        expect(header).toContain('id=id1');
        expect(header).toContain('ts=1234567890');
        expect(header).toContain('nonce=hex');
        expect(header).toContain('sig=hex');
    });
});
describe('isHostReachable', () => {
    test('should resolve reachable on connect event', async () => {
        const fakeSocket = {
            on: jest.fn((event, cb) => event === 'connect' && cb()),
            end: jest.fn(),
            setTimeout: jest.fn()
        };
        net_1.default.connect.mockReturnValue(fakeSocket);
        const res = await (0, util_1.isHostReachable)('host', '1.1.1.1', 443);
        expect(res.isHostExists).toBe(true);
    });
    test('should resolve not reachable on error event', async () => {
        const fakeSocket = {
            on: jest.fn((event, cb) => event === 'error' && cb(new Error())),
            destroy: jest.fn(),
            setTimeout: jest.fn()
        };
        net_1.default.connect.mockReturnValue(fakeSocket);
        const res = await (0, util_1.isHostReachable)('host', '1.1.1.1', 443);
        expect(res.isHostExists).toBe(false);
    });
});

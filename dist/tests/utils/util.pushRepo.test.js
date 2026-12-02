"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const util_1 = require("../../utils/util");
const fs_extra_1 = __importDefault(require("fs-extra"));
const config_1 = require("../../config/config");
jest.mock("fs-extra");
const mockGit = {
    clone: jest.fn(),
    fetch: jest.fn(),
    reset: jest.fn(),
    addConfig: jest.fn(),
    readdir: jest.fn(),
    add: jest.fn(),
    commit: jest.fn(),
    push: jest.fn(),
    branch: jest.fn(),
    checkout: jest.fn(),
    checkoutLocalBranch: jest.fn()
};
jest.mock("simple-git", () => ({
    __esModule: true,
    simpleGit: jest.fn(() => mockGit)
}));
jest.mock('../../config/config', () => ({
    appConfig: jest.fn().mockReturnValue({
        veracodeSourceProjectName: "veracodeSourceProjectName",
        excludeFromUpdate: "excludeFromUpdate",
        veracodeProjectName: "veracodeProjectName",
        geImportUrl: "geImportUrl"
    }),
    getProfileName: jest.fn(),
    webhookEvents: jest.fn(),
}));
config_1.appConfig.mockReturnValue({
    veracodeSourceProjectName: "veracode-template",
    excludeFromUpdate: ["README.md"],
    veracodeProjectName: "veracode",
    geImportUrl: "https://github.com/veracode/template.git"
});
describe("pushRepo", () => {
    const hostName = "github.com";
    const token = "token";
    const namespace = "test-org";
    beforeEach(() => {
        jest.clearAllMocks();
        fs_extra_1.default.existsSync.mockReturnValue(true);
        fs_extra_1.default.readdir.mockResolvedValue(["file1.yml", ".git"]);
        fs_extra_1.default.remove.mockResolvedValue(undefined);
        fs_extra_1.default.copy.mockResolvedValue(undefined);
        fs_extra_1.default.rm.mockResolvedValue(undefined);
        mockGit.branch.mockResolvedValue({ all: ["main"] });
    });
    it("should reuse template repo and push successfully", async () => {
        const res = await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(mockGit.fetch).toHaveBeenCalled();
        expect(mockGit.reset).toHaveBeenCalledWith(["--hard", "origin/main"]);
        expect(mockGit.clone).toHaveBeenCalledTimes(1); // target repo
        expect(mockGit.commit).toHaveBeenCalledWith("Sync workflow files");
        expect(mockGit.push).toHaveBeenCalledWith("origin", "main");
        expect(res.status).toBe(200);
    });
    it("should clone template repo if it does not exist", async () => {
        fs_extra_1.default.existsSync.mockReturnValue(false);
        await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(mockGit.clone).toHaveBeenCalledWith("https://github.com/veracode/template.git", expect.stringContaining("veracode-repo"), ["--depth=1"]);
    });
    it("should create main branch if missing", async () => {
        mockGit.branch.mockResolvedValue({ all: ["dev"] });
        await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(mockGit.checkoutLocalBranch).toHaveBeenCalledWith("main");
    });
    it("should handle 403 error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("403"));
        const res = await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(res.status).toBe(403);
        expect(res.message).toContain("Permission denied");
    });
    it("should handle 404 error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("404"));
        const res = await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(res.status).toBe(404);
    });
    it("should handle unknown error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("Something broke"));
        const res = await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(res.status).toBe(500);
        expect(res.message).toContain("Something broke");
    });
    it("should not fail if cleanup fails", async () => {
        fs_extra_1.default.rm.mockRejectedValueOnce(new Error("rm failed"));
        const res = await (0, util_1.pushRepo)(hostName, token, namespace);
        expect(res.status).toBe(200);
    });
});

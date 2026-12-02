import {pushRepo} from '../../utils/util';
import fs from "fs-extra";

import {appConfig} from '../../config/config';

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

(appConfig as jest.Mock).mockReturnValue({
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

        (fs.existsSync as jest.Mock).mockReturnValue(true);
        (fs.readdir as unknown as jest.Mock).mockResolvedValue(["file1.yml", ".git"]);
        (fs.remove as jest.Mock).mockResolvedValue(undefined);
        (fs.copy as jest.Mock).mockResolvedValue(undefined);
        (fs.rm as unknown as jest.Mock).mockResolvedValue(undefined);

        mockGit.branch.mockResolvedValue({all: ["main"]});
    });

    it("should reuse template repo and push successfully", async () => {
        const res = await pushRepo(hostName, token, namespace);

        expect(mockGit.fetch).toHaveBeenCalled();
        expect(mockGit.reset).toHaveBeenCalledWith(["--hard", "origin/main"]);
        expect(mockGit.clone).toHaveBeenCalledTimes(1); // target repo
        expect(mockGit.commit).toHaveBeenCalledWith("Sync workflow files");
        expect(mockGit.push).toHaveBeenCalledWith("origin", "main");

        expect(res.status).toBe(200);
    });

    it("should clone template repo if it does not exist", async () => {
        (fs.existsSync as jest.Mock).mockReturnValue(false);

        await pushRepo(hostName, token, namespace);

        expect(mockGit.clone).toHaveBeenCalledWith(
            "https://github.com/veracode/template.git",
            expect.stringContaining("veracode-repo"),
            ["--depth=1"]
        );
    });

    it("should create main branch if missing", async () => {
        mockGit.branch.mockResolvedValue({all: ["dev"]});

        await pushRepo(hostName, token, namespace);

        expect(mockGit.checkoutLocalBranch).toHaveBeenCalledWith("main");
    });

    it("should handle 403 error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("403"));

        const res = await pushRepo(hostName, token, namespace);

        expect(res.status).toBe(403);
        expect(res.message).toContain("Permission denied");
    });

    it("should handle 404 error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("404"));

        const res = await pushRepo(hostName, token, namespace);

        expect(res.status).toBe(404);
    });

    it("should handle unknown error", async () => {
        mockGit.clone.mockRejectedValueOnce(new Error("Something broke"));

        const res = await pushRepo(hostName, token, namespace);

        expect(res.status).toBe(500);
        expect(res.message).toContain("Something broke");
    });

    it("should not fail if cleanup fails", async () => {
        (fs.rm as unknown as jest.Mock).mockRejectedValueOnce(new Error("rm failed"));

        const res = await pushRepo(hostName, token, namespace);

        expect(res.status).toBe(200);
    });
})
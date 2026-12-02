export interface EventInfo {
    defaultBranch?: string;
    branch?: string;
    sourceBranch: string;
    targetBranch?: string;
    action?: string;
    sha?: string;
    eventName: string;
    totalCommitsCount: number;
}

export interface VeracodeScans {
    executePipelineScan?: boolean;
    executePolicyScan?: boolean;
    executeSandboxScan?: boolean;
    executeRemoveSandboxScan?: boolean;
    executeScaScan?: boolean;
    executeIacScan?: boolean;
    branch?: string;
    breakBuildOnError?: boolean;
    breakBuildOnPolicyFinding?: boolean;
    errorMessage?: string;
    createIssue?: boolean;
    policy?: string;
    filterMitigatedFlaws?: boolean;
    profileName?: string;
    breakBuildOnInvalidPolicy?: boolean;
    default?: VeracodeScanDefaultVariable;
    defaultRunner?: string;
    debug?: string;
    predependency_command?: string;
}

export enum Region {
    US = 'US',
    EU = 'EU',
    COM = 'COM'
}

export enum Status {
    Success = 'Success',
    Failed = 'Failed',
    InProgress = 'InProgress',
    UnInstalled = 'UnInstalled',
    NULL = ''
}

export interface PipelineVariable {
    key: string;
    value: string
}
export interface Group {
    groupId: number;
    name: string;
    path?: string;
    webUrl?: string;
    visibility?: string;
    wikiAccessLevel?: string;
    projectCreationLevel?: string;
    organizationId?: number;
    status?: Status;
    statusMessage?: string;
    veracodeProjectId?: number;
    webhookId?: number;
    pipelineVariables?: PipelineVariable[];
}

export interface VeracodeSecrets {
    VERACODE_API_ID: string;
    VERACODE_API_KEY: string;
    VERACODE_AGENT_TOKEN: string;
}

export interface BaseRequest {
    privateToken: string;
    region: Region;
    hostName?: string;
}

export interface InstallRequest extends BaseRequest {
    groups: Group[];
    veracodeSecrets: VeracodeSecrets;
    isInstalled?: boolean;
    page?: number;
    perPage?: number;
    searchQuery: string;
    sort: string;
    orderBy: string;
}

export interface GitlabUser {
    username: string | null;
    status?: number;
    statusMessage?: string;
}

export interface UpdateRequest extends BaseRequest {
    veracodeSecrets: VeracodeSecrets;
}

export interface DeleteRequest extends BaseRequest{
    groups : Group[],
}

export interface Response {
    status?: number;
    statusMessage?: string;
}

export interface GroupResponse extends Response {
    status?: number;
    statusMessage?: string;
    data?: Group[];
    nextPage?: number;
}

export interface AuthorizationHeaderParams {
    id: string;
    key: string;
    host: string;
    url: string;
    method: string;
}
export interface EventResponse {
    isExecuted?: boolean;
    statusMessage?: string;
}
export interface HostReachableResult {
    status?: number;
    isHostExists?: boolean;
    message?: string;
}
export interface VeracodeScanDefaultVariable {
    runs_on?: string
}
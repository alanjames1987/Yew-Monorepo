export declare abstract class BaseTask {
    type: string;
    payload: any;
    constructor(config: {
        type: string;
        payload: any;
    });
}
export declare class BaseTaskOutput {
    code: number;
    name: string;
    content: string;
    constructor(config?: BaseTaskOutput);
}
export declare abstract class BaseTaskResult {
    output: any[];
    tasks?: BaseTask[];
    constructor();
}
export declare abstract class BaseAuthCredentials {
    [key: string]: string | number;
}
export declare abstract class BaseIntegration {
    private credentials;
    constructor(credentials: any);
    /** Validate the provided credentials */
    abstract validateAuthentication(): Promise<boolean>;
    /** Called once when integration is first configured */
    initialize(): Promise<void>;
    /**
     * Run a task against the integration.
     * This can return raw payloads, pages, or queued items.
     */
    abstract runTask(task: BaseTask): Promise<BaseTaskResult>;
    /** Optional: clean-up logic or disconnect */
    shutdown(): Promise<void>;
    /** Utility to get auth key */
    getCredential(key: string): string | number | undefined;
}

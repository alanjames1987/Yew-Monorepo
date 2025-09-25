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
    abstract validateAuthentication(): Promise<boolean>;
    initialize(): Promise<void>;
    abstract runTask(task: BaseTask): Promise<BaseTaskResult>;
    shutdown(): Promise<void>;
    getCredential(key: string): string | number | undefined;
}

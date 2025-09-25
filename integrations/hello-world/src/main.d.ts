import { BaseIntegration, BaseAuthCredentials, BaseTask, BaseTaskOutput, BaseTaskResult } from '../../_base/main';
export type HelloWorldTaskType = 'helloworld' | 'goodbye';
export declare class HelloWorldTaskPayload {
    sentence: string;
    constructor(config: HelloWorldTaskPayload);
}
export declare class HelloWorldTask extends BaseTask {
    type: HelloWorldTaskType;
    payload: HelloWorldTaskPayload;
    constructor(type: HelloWorldTaskType, payload: HelloWorldTaskPayload);
}
export declare class HelloWorldTaskOutput extends BaseTaskOutput {
}
export declare class HelloWorldTaskResult extends BaseTaskResult {
    output: HelloWorldTaskOutput[];
    tasks?: HelloWorldTask[];
    constructor(config?: HelloWorldTaskResult);
}
export declare class HelloWorldAuthCredentials extends BaseAuthCredentials {
    constructor();
}
export declare class HelloWorldIntegration extends BaseIntegration {
    constructor(credentials: HelloWorldAuthCredentials);
    initialize(): Promise<void>;
    validateAuthentication(): Promise<boolean>;
    runTask(task: HelloWorldTask): Promise<any>;
}

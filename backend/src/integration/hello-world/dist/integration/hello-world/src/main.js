"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.integration = exports.main = exports.Integration = exports.AuthCredentials = exports.TaskResult = exports.TaskOutput = exports.Task = exports.TaskPayload = void 0;
// @ts-ignore
const hello_world_npm_1 = require("hello-world-npm");
const main_1 = require("../../_base/main");
class TaskPayload {
    constructor(config) {
        this.sentence = '';
        const { sentence } = config || {};
        if (sentence) {
            this.sentence = sentence;
        }
    }
}
exports.TaskPayload = TaskPayload;
class Task extends main_1.BaseTask {
    constructor(type, payload) {
        super({ type, payload });
        this.type = type;
        this.payload = payload;
    }
}
exports.Task = Task;
class TaskOutput extends main_1.BaseTaskOutput {
}
exports.TaskOutput = TaskOutput;
class TaskResult extends main_1.BaseTaskResult {
    constructor(config) {
        super();
        this.output = config?.output || [];
        this.tasks = config?.tasks || [];
    }
}
exports.TaskResult = TaskResult;
class AuthCredentials extends main_1.BaseAuthCredentials {
    constructor() {
        super();
    }
}
exports.AuthCredentials = AuthCredentials;
class Integration extends main_1.BaseIntegration {
    constructor(credentials) {
        super(credentials);
    }
    // TODO: should this try catch?
    async initialize() { }
    async validateAuthentication() {
        return true;
    }
    async runTask(task) {
        const output = [];
        const tasks = [];
        // determine what type of task to run
        if (task.type === 'helloworld') {
            output.push({
                code: 200,
            });
            tasks.push(new Task('goodbye', {
                sentence: 'goodbye',
            }));
        }
        return new TaskResult({
            output,
            tasks,
        });
    }
}
exports.Integration = Integration;
const main = async () => {
    return (0, hello_world_npm_1.helloWorld)();
};
exports.main = main;
// register
exports.integration = {
    name: 'hello-world',
    version: '1.0.0',
    register() {
        return exports.main;
    },
};

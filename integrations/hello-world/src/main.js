"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HelloWorldIntegration = exports.HelloWorldAuthCredentials = exports.HelloWorldTaskResult = exports.HelloWorldTaskOutput = exports.HelloWorldTask = exports.HelloWorldTaskPayload = void 0;
const main_1 = require("../../_base/main");
class HelloWorldTaskPayload {
    constructor(config) {
        this.sentence = '';
        const { sentence } = config || {};
        if (sentence) {
            this.sentence = sentence;
        }
    }
}
exports.HelloWorldTaskPayload = HelloWorldTaskPayload;
class HelloWorldTask extends main_1.BaseTask {
    constructor(type, payload) {
        super({ type, payload });
        this.type = type;
        this.payload = payload;
    }
}
exports.HelloWorldTask = HelloWorldTask;
class HelloWorldTaskOutput extends main_1.BaseTaskOutput {
}
exports.HelloWorldTaskOutput = HelloWorldTaskOutput;
class HelloWorldTaskResult extends main_1.BaseTaskResult {
    constructor(config) {
        super();
        this.output = config?.output || [];
        this.tasks = config?.tasks || [];
    }
}
exports.HelloWorldTaskResult = HelloWorldTaskResult;
class HelloWorldAuthCredentials extends main_1.BaseAuthCredentials {
    constructor() {
        super();
    }
}
exports.HelloWorldAuthCredentials = HelloWorldAuthCredentials;
class HelloWorldIntegration extends main_1.BaseIntegration {
    constructor(credentials) {
        super(credentials);
    }
    async initialize() {
    }
    async validateAuthentication() {
        return true;
    }
    async runTask(task) {
        const output = [];
        const tasks = [];
        if (task.type === 'helloworld') {
            output.push({
                code: 200,
            });
            tasks.push(new HelloWorldTask('goodbye', {
                sentence: 'goodbye',
            }));
        }
        return new HelloWorldTaskResult({
            output,
            tasks,
        });
    }
}
exports.HelloWorldIntegration = HelloWorldIntegration;
//# sourceMappingURL=main.js.map
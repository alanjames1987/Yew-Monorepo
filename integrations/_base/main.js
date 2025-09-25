"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseIntegration = exports.BaseAuthCredentials = exports.BaseTaskResult = exports.BaseTaskOutput = exports.BaseTask = void 0;
class BaseTask {
    constructor(config) {
        const { type, payload } = config;
        this.type = type;
        this.payload = payload;
    }
}
exports.BaseTask = BaseTask;
class BaseTaskOutput {
    constructor(config) {
        this.code = config?.code || 0;
        this.name = config?.name || '';
        this.content = config?.content || '';
    }
}
exports.BaseTaskOutput = BaseTaskOutput;
class BaseTaskResult {
    constructor() {
        this.output = [];
        this.tasks = [];
    }
}
exports.BaseTaskResult = BaseTaskResult;
class BaseAuthCredentials {
}
exports.BaseAuthCredentials = BaseAuthCredentials;
class BaseIntegration {
    constructor(credentials) {
        this.credentials = credentials;
    }
    async initialize() {
    }
    async shutdown() {
    }
    getCredential(key) {
        return this.credentials[key];
    }
}
exports.BaseIntegration = BaseIntegration;
//# sourceMappingURL=main.js.map
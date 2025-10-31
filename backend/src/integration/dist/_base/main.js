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
// the contents of this class should be directly usable by the task runner
// to insert the data into the search index
class BaseTaskOutput {
    // TODO: add more fields
    // like the date the record / file was created
    constructor(config) {
        // setting code to 0 by default
        // this makes sure that we don't get a 200 by default
        this.code = config?.code || 0;
        this.name = config?.name || '';
        this.content = config?.content || '';
    }
}
exports.BaseTaskOutput = BaseTaskOutput;
class BaseTaskResult {
    // TODO: possibly add other fields
    // like metadata, timing, file stats, etc.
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
    /** Called once when integration is first configured */
    async initialize() {
        // Optional: override if your integration needs setup (e.g., establish connections)
    }
    /** Optional: clean-up logic or disconnect */
    async shutdown() {
        // Override for things like closing FTP connections, etc.
    }
    /** Utility to get auth key */
    getCredential(key) {
        return this.credentials[key];
    }
}
exports.BaseIntegration = BaseIntegration;

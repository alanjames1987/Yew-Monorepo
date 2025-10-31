"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.plugin = exports.IntegrationClass = exports.main = exports.Integration = exports.AuthCredentials = exports.TaskResult = exports.TaskOutput = exports.Task = exports.TaskPayload = void 0;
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
exports.IntegrationClass = Integration;
// --- OLD
const dotenv = __importStar(require("dotenv"));
dotenv.config();
exports.plugin = {
    name: 'hello-world',
    version: '1.0.0',
    register(app) {
        console.log('👋 Hello World Integration Registered!');
        // you can use app.use(), app.get(), etc. here if you want to attach to Nest’s app
    },
};

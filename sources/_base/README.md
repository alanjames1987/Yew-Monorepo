TODO: the goal of this is to build a base source provider that is similar to how Home Assistant components work. The source provider should use specific interfaces that are defined in the ETL, API, and UI layers.

Source providers should be able to be configured through the UI but the specifics of that configuration values are needed should be defined in the source provider.

The source provider should then have specific methods defined it exposes to interface with the ETL and API layers. These interfaces might be specific methods to call to invoke fetching data, methods to process data, methods to store data in the core database, etc.

The goal is to allow source providers to be independent of the ETL, API, and UI layers. Source provides should be able to written by anyone without the need to know how core layers work.


# Base Source Integration Framework

This package defines the **abstract base classes** that all *Source Providers* (integrations) should extend in order to be compatible with the system's ETL, API, and UI layers. It is heavily inspired by the modular architecture of **Home Assistant components**, designed for extensibility, modularity, and separation of concerns.

---

## Purpose

The goal of this system is to allow developers to build integrations — called **Source Providers** — that connect to external data systems (e.g., FTP, Gmail, Slack, databases, APIs, etc.) and expose a clean interface to the rest of the application.

These Source Providers:

* Are self-contained modules
* Can be configured via the UI
* Do not need to know how the core ETL or API layers work
* Implement a shared set of methods so they can be invoked and executed in a uniform way

This enables:

* Easy integration of new data sources
* Clean separation of responsibilities
* 3rd-party or community-built modules

---

## Base Classes Overview

### `BaseAuthCredentials`

```ts
export abstract class BaseAuthCredentials {
  [key: string]: string;
}
```

Represents the key-value store for credentials such as:

* API keys
* Tokens
* Usernames/passwords
* Hostnames or ports

Each Source defines which credentials are required.

---

### `BaseTask`

```ts
export abstract class BaseTask {
  type: string;
  payload: any;

  constructor(type: string, payload: any)
}
```

Encapsulates one unit of work for a source (e.g., "list files", "download email"). Each task includes:

* `type`: The task type
* `payload`: Parameters for the task

Used to support incremental, recursive, or paginated syncing.

---

### `BaseSource`

```ts
export abstract class BaseSource {
  constructor(credentials: BaseAuthCredentials)

  abstract validateAuthentication(): Promise<boolean>;

  async initialize(): Promise<void>;

  abstract fetchData(task: BaseTask): Promise<any>;

  abstract processData(data: any): Promise<any[]>;

  abstract getNextTask(currentTask: BaseTask | null): Promise<BaseTask | null>;

  async shutdown(): Promise<void>;

  getCredential(key: string): string | undefined;
}
```

All integrations must extend `BaseSource`. This class provides lifecycle methods and defines how a source interfaces with the system.

---

## 🧠 Method Descriptions

### ⚙️ `initialize()`

Optional method to run any setup logic before tasks are fetched.

Examples:

* Establish a database or FTP connection
* Bootstrap cache
* Load configuration

---

### 🔐 `validateAuthentication()`

Verifies the provided credentials work with the upstream service. Called when setting up a new integration and regularly when performing consistency tests.

Examples:

* Ping the server
* Make a test API call
* Try logging in

---

### 📥 `fetchData(task: BaseTask): Promise<any>`

Fetches raw data from the source based on the task.

Examples:

* List directory contents
* Pull emails or messages
* Retrieve documents or files

---

### 🔄 `processData(data: any): Promise<any[]>`

Converts raw data into structured documents ready for indexing or storage.

Examples:

* Extract text from a file
* Normalize metadata
* Parse email/message bodies

Returns a list of records or entities that can be indexed.

---

### ➕ `getNextTask(currentTask: BaseTask | null): Promise<BaseTask | null>`

Generates the next task to run. Supports:

* Pagination
* Recursive data traversal
* Queued sync steps

Returns `null` when no more work remains.

---

### 🧹 `shutdown()`

Optional. Cleans up resources, closes connections, or performs teardown logic.

---

## 🛠 Example Source Implementation

```ts
export class FtpSource extends BaseSource {
    async initialize(): Promise<void> {
        // Optional: override if your source needs setup (e.g., establish connections)
    }

    async validateAuthentication(): Promise<boolean> {
        // Test FTP connection
    }

    async fetchData(task: FtpTask): Promise<any> {
        // Download or list files
    }

    async processData(data: any): Promise<any[]> {
        // Convert files to documents
    }

    async getNextTask(currentTask: FtpTask | null): Promise<FtpTask | null> {
        // Return next directory or file to process
    }
}
```

---

## 🚀 Use Cases in the System

* **ETL Layer**: Calls `fetchData()` and `processData()` for indexing
* **API Layer**: May trigger syncs using `getNextTask()`
* **UI Layer**: Uses `validateAuthentication()` to validate user inputs

---
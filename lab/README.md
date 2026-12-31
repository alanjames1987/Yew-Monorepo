<h1 align="center">

  [Canknowpy](https://github.com/Canknowpy/Canknowpy)

</h1>

## About

This is the lab for the Canknowpy Monorepo. It has two purposes:

1. **Scripted testing** - reproducible scripts that exercise the running system (queue triggers, connection tests, API smoke tests). These are the approved alternative to manual UI testing.
2. **Experimental code** - ideas, prototypes, and exploratory work that is not yet ready for the main project.

See [Testing](../docs/developer-docs/testing/README.md) for the full testing philosophy and the rules for what belongs here.

## Structure

```
lab/
└── <your-name>/           # one folder per developer
    └── <topic>/           # one folder per test area or experiment
        ├── README.md
        ├── package.json
        └── *.js / *.ts
```

## Existing Tools

| Path | Purpose |
|---|---|
| `alan/client-cli/` | Drive a running backend over its HTTP API: log in, create integrations, search, read synced content |
| `alan/search/` | Run BM25 and vector searches straight against OpenSearch and Ollama, without auth, to diagnose a query |
| `alan/search-tuning/` | Search relevance evaluation: test queries, configs and the history of tuning runs |

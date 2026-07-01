<h1 align="center">

  [Yew](https://github.com/alanjames1987/Yew-Monorepo)

</h1>

## About

This is the lab for the Yew Monorepo. It has two purposes:

1. **Scripted testing** — reproducible scripts that exercise the running system (queue triggers, connection tests, API smoke tests). These are the approved alternative to manual UI testing.
2. **Experimental code** — ideas, prototypes, and exploratory work that is not yet ready for the main project.

See [Testing](../docs/docs/testing/README.md) for the full testing philosophy and the rules for what belongs here.

## Structure

```
lab/
└── <your-name>/           # one folder per developer
    └── <topic>/           # one folder per test area or experiment
        ├── README.md
        ├── package.json
        └── *.js / *.ts
```

## Existing Scripts

| Path | Purpose |
|---|---|
| `alan/testing-queuing/` | Bull queue producer/consumer — trigger integration tasks manually |
| `alan/testing-connection/` | Verify connectivity to Postgres, Redis, and other services |
| `alan/testing-logging/` | Check structured log output |
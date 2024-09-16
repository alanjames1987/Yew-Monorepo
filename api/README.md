<h1 align="center">

  [Unnamed RAG Company API](https://github.com/alanjames1987/RAG-Company-Monorepo)

</h1>

## About

This is the API for the RAG Company Monorepo.

This set of APIs are designed to be the data backend for the RAG Company Monorepo.

The APIs mostly consist of the following:

- User CRUD
- Session CRUD
- Integration:
  - Connect Gmail account to get emails
  - Connect Google Calendar account to get events
  - Connect SFTP account to get files
  - Connect RSync account to get files

## Installation

```bash
$ npm install
```

## Running the app

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## RabbitMQ

TODO

## Cron

This project also runs as a cron job server. If cron ran on all servers then the cron jobs could interfere with each other.

To avoid this we run the cron job on only one server. This is controlled by an environment variable `CRON_SERVER`, which if set to `TRUE` will run the cron job on the server. That way we can control which server the cron job runs on.
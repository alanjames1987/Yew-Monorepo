# Roadmap

## V1

This version is about building out all core systems:

- The structure of integrations, so that more can easily be developed
- The task runner for integrations, so when more are built only the integration has to be built
- The system for storing integration content data, this should use Bull at first and only move to RabbitMQ when it is needed
- User authentication, users will be store in our database and use cookie based auth. We will never use JWT
- Some basic user permissions, including sharing data sources. This should have a focus on extensibility and can be built on as teams are added
- Basic search functionality for the only integration
- The first and only integration will be Gmail
- A basic user interface, similar to Home Assistant, where a user can authorize Gmail and a second interface where users can search within their Gmail
- Synchronizing the Postgres content data with Elasticsearch for better search ability
- Full self hosting on a Raspberry Pi
- Docker building for all images
- A basic website
- Basic docs for how to build more of Yew Search

## V2

- An organizations/company system
- A teams/groups system within a company
- A system for grouping different integration content together into one search
    - Ex: a couple might have a "group" of their emails for their house, but might also have a group just for their individual work and person emails
    - If the couple wants to search all emails for the house they can
    - but they can also search just their own emails
- At least 1 more integration, probably FTP and/or sFTP support
- Improved search algorithm, instead of TFIDF, something more advanced where boosting is involved

## V3

- At least 3 more integrations
- An LLM configuration system where a user can have their search results summarized
    - We want to start with Ollama, but this should be built with LangChain/LangGraph so any LLM can be used

## V4

??? Too far off to plan
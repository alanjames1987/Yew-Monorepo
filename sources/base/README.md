TODO: the goal of this is to build a base source provider that is similar to how Home Assistant components work. The source provider should use specific interfaces that are defined in the ETL, API, and UI layers.

Source providers should be able to be configured through the UI but the specifics of that configuration values are needed should be defined in the source provider.

The source provider should then have specific methods defined it exposes to interface with the ETL and API layers. These interfaces might be specific methods to call to invoke fetching data, methods to process data, methods to store data in the core database, etc.

The goal is to allow source providers to be independent of the ETL, API, and UI layers. Source provides should be able to written by anyone without the need to know how core layers work.
We should never add commit hooks to our system

Developers should be able to commit, push, etc. without any issues and whenever they feel like it

CI/CD workflows should be used to run tests and linting

If the code does not pass tests and linting, the commit will not be able to be merged

That is the point where we block the code merge, we will not block developers before they have committed their code

Imagine a situation where a developer has worked for many hours or days without pushing because we don't allow them to commit and push unless their code passes tests and linting

The developer could lose all of their work if their laptop breaks and have to start over

Additionally, if a developer wants to collaborate they will have to make sure their code passes tests and linting before they can push their code

We want to prioritize quick collaboration and nothing getting in the way of a flow state
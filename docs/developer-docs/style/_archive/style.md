Do not use Barrel files

When possible do not pass parameters
    Instead pass objects with named properties

Arrays should not be used in records except when denormalizing
    Instead a new table / collection should be created
    Any record that would be stored in an array should be stored in the new table / collection with foreign keys to the parent

All children records should maintain foreign keys to their all of their parents
    Table A will only have _id
    Table B will have _id and a_id
    Table C will have _id, a_id, and b_id

When creating a many to many relationship use join tables as a source of truth

You can then denormalize ids into the parent table
    THIS IS THE ONLY WAY TO USE ARRAYS IN RECORDS

Always use soft deletes
    There should be a field that is a boolean that indicates if the record is deleted

Do not write APIs specific to the frontend
    APIs should be generically written and should consume them as if they are a third party service
    The only exception is endpoints that relate to specific analytics
        These endpoints should be written as generically as possible, so as not to be influenced by frontend UI design

All APIs should filter by ids and not 1 id
    Ids fields should always be called `ninIds` or `inIds`, where nin is for not in and in is for in

All APIs response objects must extend the same base response object
    This object can be found in BaseOneResponseDTO and BaseManyResponseDTO
    These objects contain a requestId, query, and processing time
    API performance will be monitored for these properties

APIs should never populate foreign keys
    This can lead to unoptimized queries and bad security issues

All code should run locally since one of our deployment targets is a Raspberry Pi 4 and upward

Do not use third party services that are not self hosted
    If you want to monitor our services use self hosted monitoring tools
    If you want to use a database make sure it is self hosted
        Ex: Do not use Mongo Atlas Search
            Instead use ElasticSearch or another search database
        Ex: Do not use AWS SQS
            Instead use RabbitMQ

Do not ever break API compatibility
    Add to APIs
    Never remove fields
    If a field must be removed in the database the API should still maintain the field
    There are rare exceptions to this rule
        On average this should happen at maximum once per year
        And should be considered by the entire engineering team
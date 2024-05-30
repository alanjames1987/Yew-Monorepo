Mongoose Junction Collections
=============================

Junction collections are collections that are created to store the relationships between two or more collections.

They should always be named in the alphabetical order of the collections they are related to.

For example, if we have a User collection and a Post collection, the junction collection should be named UserPost.

We should always use a junction collection to store the relationships between two or more collections.

### Props over using Arrays:

Junction collections allow us to perform soft deletes when creating relations.

Imagine we have a User collection and a Workspace collection.

The user can be removed from the workspace while still keeping a record of when the user was assigned and removed from the workspace.

This allows our data to be easily audited.

This is especially important in regards to security.

Imagine someone gained access to a customer's account and changed several relationships.

The unassigned users from some workspaces and assigned other users to other workspaces.

Because we use a junction collection, we can easily audit during a time span and know who was maliciously added.

Arrays cannot offer this type functionality and don't allow us to perform soft deletes.

### Caching Junction Collections into Arrays:

While we should always use a junction collection to store the relationships between two or more collections, we can also cache the junction collection into an array within both parent records. This makes it possible to perform queries on the parent records without having to query the junction collection.

To do this we will want to add another step in the junction service on create and update.

We will query the parent records and the junction collection and sync the array between them. This does not infinitely scale but will work in most situations.
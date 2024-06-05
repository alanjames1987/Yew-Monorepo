We will never use populate in our project.

The reason is that it can expose sensitive data and maintaining security around it is very hard if not impossible.

Imagine a situation where a user (User A) has access to a specific document from another user (User B).

The document has the following structure:

```json
{
  "_id": ObjectId,
  "name": String,
  "message": String,
  "userId": ObjectId,
  "createdAt": Date,
  "updatedAt": Date
}

Next imagine that User B wants to makes the document public but want to remain anonymous.

User A can fetch the document and at this point only knows the _id of User B.

User A then makes a request to the user API to get the identity of User B.

Since User B has marked their account as annonymous, we can easily block the request from User A.

However, imagine if we allowed a populate to be used when fetching the document.

User A would have all of User B's profile.

While it is possible to audit every place we use populate and remove sensetive data the use of populate itself widens the area we have to be secure in. We now how to add code on every route to check security on every populate. That adds more code, more complexity, and more places to be insecure.

Instead, any client using the APIs should first call the document API to get the document and then call the user API to get the identity of the user.

The client should stitch the data together and not rely on the APIs to populate the data for them.

This is a much more secure approach and allows us to keep the APIs simple easier to secure.
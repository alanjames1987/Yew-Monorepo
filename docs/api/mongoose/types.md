Mongoose Types
================

Always `new Types.ObjectId()` to create a new ObjectId and to define an ObjectId type.

`Schema.Types.ObjectId` should never be used and is not intended as to be used as an ObjectId.

`Types` is from Mongoose and is imported and used the following way:

```js
import { Types } from 'mongoose';

const id: Types.ObjectId = new Types.ObjectId();
```

You can also import `ObjectId` from MongoDB directly but using `Types.ObjectId` is preferred for consistency.

Here is an example of how to use `ObjectId` from MongoDB, but this should not be done:

```js
import { ObjectId } from 'mongodb';

const id: ObjectId = new ObjectId();
```

`ObjectId` from MongoDB is the same type as `Types.ObjectId`. This is because `Types.ObjectId` extends `ObjectId` from MongoDB.
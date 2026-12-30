import { systemCaller } from '../../src/common/permission/caller';
import { OrganizationUserService } from '../../src/v1/organization-user/organization-user.service';
import { App } from './app.module';

// Nobody is added to an organization directly any more: they accept an
// invitation (Trello BKWs6MvD). Tests that only need someone in an
// organization put them there the way accepting does, through the service.
const A_TEST = systemCaller('a test, adding someone as accepting would');

export async function addMember(
  options: Awaited<ReturnType<typeof App.init>>,
  organizationId: string,
  userId: string,
) {
  return options.app
    .get(OrganizationUserService)
    .createOne({ caller: A_TEST, organizationId, userId });
}

# Microsoft Teams Integration

Indexes Teams channel conversations and chats through Microsoft Graph, on
`ChatIntegration` (`_base/chat.ts`), signing in with OAuth like Outlook
(`_base/microsoft.ts`).

- **listChannels** reads `/me/joinedTeams` and each team's `/channels`, then
  `/me/chats` with their members. Chats are always in, since signing in with
  Microsoft leaves no form to choose.
- **readChannel** reads one page of 50 at a time. A channel's posts come with
  their replies (`$expand=replies`), and each post is a thread. A chat's
  messages come newest first and are grouped by day; a day that may go on in
  the next page rides along in the cursor. The ids seen ride along too, so the
  last page removes saved threads that are gone.
- **readThreads** has nothing to do: threads are read whole with their channel.

Deleted messages (`deletedDateTime`) and anything but `messageType: message`
are left out. A thread's version is its message count and latest change.

The ids are `microsoft-teams:<teamId>|<channelId>:<postId>` and
`microsoft-teams:chat|<chatId>:<YYYY-MM-DD>`.

## Tests

`test/test.spec.ts` runs syncs against fake Teams answering like Graph's API
reference. Not yet tried against a real account; the manifest's `notice` says
so.

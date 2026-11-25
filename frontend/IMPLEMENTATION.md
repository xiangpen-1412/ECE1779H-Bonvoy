# Frontend handoff

## Implemented screens

Home and Explore use the existing destination and post APIs. Login, registration,
email verification, resend, session restoration and logout use the existing auth
service. The post composer validates one JPEG/PNG/WebP up to 5 MiB, previews it,
and retains the created post ID when an upload needs retrying.

Post details include author links, timestamps, comments, likes, bookmarks, owner
edit/delete controls, and destination visit scores. Profiles include editable
names, biography and interests, an initials avatar, published stories, bookmarks,
and visited places. Saved stories also have a dedicated /saved page and removal
controls. Discovery, taste preferences, comparisons and circles keep their
existing API integrations.

All business data currently requires sign-in. The public homepage offers travel
photography and a search entry point; protected screens redirect to login.

## Messaging preview

/messages displays explicitly labelled fictional conversations. Sending adds a
preview bubble only to component state; reloading clears it. It never calls an API,
delivers a message, or claims a live connection. Drafts remain separate per sample
conversation. Existing live-client modules remain available for integration.

The backend developer must supply an agreed conversation contract covering:
- List and retrieve conversations with authorized membership and pagination.
- Retrieve message history and send messages with retry/idempotency behavior.
- Start a private conversation with another user.
- Document live-event transport, authentication, and reconnection behavior.

The existing conversation-api.ts and conversation-stream.ts express the earlier
frontend assumptions. Confirm or revise them against the actual handoff before
mounting MessagingFrame and its child routes. Do not enable that code merely
because a URL exists.

## Other backend dependencies

- Avatar uploads and usernames have no current API fields. The UI uses initials
  and the account's first/last name.
- Destination bookmarks have no current API. /saved contains bookmarked posts;
  visited places remain a separate profile feature.
- Each post supports one image. The UI follows that contract.
- Registration email, place search, image upload and signed image URLs depend on
  the backend's mail, Geoapify and Spaces configuration.
- Circle and taste endpoints require the corresponding migrations on the API
  instance used for the demonstration.

## Verification

Run npm run lint, npx tsc --noEmit, and npm run build from frontend.
Run the existing scripts/smoke-composer.mjs with a loopback frontend and its
documented Playwright configuration to exercise upload retries and place
selection using isolated API responses. This is a fixture-based integration
check; live service verification needs a verified test account and configured API.

Manual demo: sign in, search a destination, create a story and upload one photo,
open the story, rate its destination, visit the author, bookmark the story and
remove it from Saved. Open Messages to demonstrate the labelled preview.

## Drafts and post utilities

Text, tags and selected destinations are stored in sessionStorage under an
account-specific and post-specific key. Recovery is offered after refresh in the
same tab. Photos are excluded from browser storage and must be selected again.
The draft is cleared as soon as the server saves the post, including when a
subsequent photo upload fails. Storage failures display a notice.

Unsaved form changes trigger confirmation for ordinary link navigation and the
browser's refresh/close warning. Browser history navigation and operating-system
termination do not reliably offer confirmation; same-tab post drafts provide
recovery on return. Profile edits are not persisted as drafts.

Post sharing uses native sharing when available, then clipboard copy, then a
selectable URL. Cancelling native sharing does not copy a link. Photo downloads
request a fresh signed attachment link from the existing API; expired links must
be requested again.

The expanded smoke-composer script also checks draft recovery, navigation
cancellation, failed login, bookmarks, visit scores, attachment URLs, clipboard
fallback and native-share cancellation. All API responses in this test are fixtures.

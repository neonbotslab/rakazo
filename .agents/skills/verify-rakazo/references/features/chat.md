# Chat thread

Send a message to a bot and revisit the conversation.

## Sub-features

- Open a bot chat, send a message, and read the reply.

## How to get to it (user POV)

Sign in with email. Open **Chats** and choose **Chief**.

## Driving it with Playwright

Run `verify chat`. Look for the sent text and scripted reply after reload. Open the four screenshot paths it prints.

## Gotchas

Onboarding creates Chief. Complete onboarding before testing the composer. The scripted reply proves execution and persistence.

## Pinned task card

Run `verify spec e2e/chat/pinned-task-card.spec.ts`. For two through seven eligible tasks, choose a dot or use the arrows. Eight or more show a position counter with arrows. Both layouts accept arrow keys while the pager has focus. The spec checks the switch at seven and eight, touch targets, reduced motion, and the external-link confirmation. The output contains desktop and touch screenshots in both themes for 0, 1, 4, and 9 eligible tasks, plus a selected task changing status.

The browser spec supplies a fixture for task reads and writes. It drives refresh, reopening, chat switches, and a new sign-in. The Postgres spec `packages/adapters/src/plugin-host/task-snapshots.postgres.test.ts` exercises storage with the runtime database role. For a deployed check, use an isolated account with a bot already bound to its own task requester, a second chat, and test tasks you can finish or resume.

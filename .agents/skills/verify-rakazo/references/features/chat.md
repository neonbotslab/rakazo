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

Run `verify spec e2e/chat/pinned-task-card.spec.ts`. The spec supplies task cards through a fixture for the chat-card RPCs. It checks arrow and dot navigation, touch targets, reduced motion, and the external-link confirmation. It also checks that a dismissal survives refresh, reopening the chat, switching chats, and signing in again. The output contains desktop and touch screenshots in both themes for 0, 1, 4, and 9 eligible tasks, plus a selected task changing status.

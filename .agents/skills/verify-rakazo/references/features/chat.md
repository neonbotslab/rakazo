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

Run `verify spec e2e/chat/pinned-task-card.spec.ts`. The spec supplies task cards through the existing chat-card query in a direct chat. It checks that the card keeps the last message above the composer, opens task details and the external-link confirmation, and stays dismissed when a finished card returns in a refresh. It also checks the multiple-task list, group-chat absence, and the touch target. The output directory contains desktop and phone screenshots for the scripted states.

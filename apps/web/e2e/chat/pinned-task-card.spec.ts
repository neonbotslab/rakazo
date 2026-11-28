import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import type { HostPluginTaskCard, ThreadSnapshot } from "@rakazo/contracts";
import {
  activeBotId,
  captureScreenshot,
  completeOnboarding,
  refocus,
  rpc,
  signup,
} from "../helpers/helpers";

const conversation = [
  "Can you review the launch checklist?",
  "I'll check the rollout steps and flag anything that still needs a decision.",
  "Start with the release notes and the rollback plan.",
  "The release notes are drafted. The rollback plan needs an owner for each step.",
  "How does the staged rollout look?",
  "The first stage is ready. I'll verify the checks we need before widening the rollout.",
  "Please include the support handoff.",
  "I added the handoff and checked the links in the playbook.",
  "Can you also check the owner for the final sign-off?",
  "The owner is listed in the checklist. I prepared the summary for review.",
  "Keep the summary short. I'll review it here before we send it.",
  "The launch checklist is ready. The summary is waiting for your approval.",
];

const workingTitle = "Thinking trace round 2: fix result rows, controls and raw panel";
const newestTitle = "Pinned task card rough mockup";
const longTitle =
  "Merge the upstream release into the fork, resolve the plugin host conflicts in chat-column and transcript, then rerun web and server tests with four workers and push the branch for review";

async function openChat(page: Page) {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("rakazo.uiAppearance", "system"));
  await signup(page, `task-card-${Date.now()}@example.test`, "password12", "Fixture");
  await completeOnboarding(page);
  const botId = activeBotId(page);
  const now = Date.now();
  await page.clock.setFixedTime(now);
  const working: HostPluginTaskCard = {
    id: "trace",
    title: workingTitle,
    status: "running",
    startedAt: now - 252_000,
    href: "https://example.test/tasks/trace",
  };
  let tasks: HostPluginTaskCard[] = [working];
  await page.route("**/rpc/hostPlugins/list", (route) =>
    route.fulfill({
      json: { json: [{ id: "test/tasks", name: "Tasks", enabled: true, chatCards: true }] },
    }),
  );
  await page.route("**/rpc/hostPlugins/chatCards", (route) =>
    route.fulfill({ json: { json: tasks } }),
  );
  await page.route(/\/rpc\/(bootstrap|threads\/get)$/, async (route) => {
    const response = await route.fetch();
    const body: { json: ThreadSnapshot | { thread?: ThreadSnapshot } } = await response.json();
    const thread = "threadId" in body.json ? body.json : body.json.thread;
    if (thread?.botId === botId) {
      thread.messages = conversation.map((text, index) => ({
        id: `fixture-message-${index}`,
        threadId: thread.threadId,
        seq: index + 1,
        role: index % 2 === 0 ? "user" : "bot",
        botId,
        blocks: [{ kind: "text", text }],
        createdAt: new Date(now - (conversation.length - index) * 60_000).toISOString(),
      }));
      thread.cursor = conversation.length;
    }
    await route.fulfill({ response, json: body });
  });

  await page.reload();
  const card = page.locator("[data-pinned-task]");
  const row = card.getByRole("button", { name: workingTitle, exact: false });
  await expect(row).toBeVisible();
  return {
    botId,
    card,
    now,
    working,
    async setCards(...cards: HostPluginTaskCard[]) {
      tasks = cards;
      const response = page.waitForResponse("**/rpc/hostPlugins/chatCards");
      await refocus(page);
      await response;
    },
  };
}

test("pins task details above the composer and keeps the end in view", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { botId, card, now, working, setCards } = await openChat(page);
  const transcript = page.getByTestId("transcript");
  const latest = transcript.getByText(conversation.at(-1)!, { exact: true });
  const composer = page.getByRole("combobox", { name: "Message Chief" });
  const row = card.getByRole("button", { name: workingTitle, exact: false });
  const details = card.getByRole("region", { name: "Task details" });
  const distanceFromEnd = () =>
    transcript.evaluate((el) => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop));

  async function checkPlacement() {
    await expect(latest).toBeInViewport();
    await expect.poll(distanceFromEnd).toBeLessThan(1);
    const latestBox = await latest.boundingBox();
    const cardBox = await card.boundingBox();
    const composerBox = await composer.boundingBox();
    expect(latestBox!.y + latestBox!.height).toBeLessThan(cardBox!.y);
    expect(cardBox!.y + cardBox!.height).toBeLessThan(composerBox!.y);
  }

  await checkPlacement();
  await expect(transcript.getByText(workingTitle)).toHaveCount(0);
  await expect(row).toContainText("4m 12s");
  await expect(card.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  await setCards({ ...working, progress: 0.6 });
  await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
  await setCards(working);
  await expect(card.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await checkPlacement();
    expect((await row.boundingBox())!.height).toBe(32);
    await captureScreenshot(page, testInfo, `working-${width}-dark`);

    await row.click();
    await expect(row).toBeFocused();
    await expect(details).toContainText("Working for 4m 12s.");
    await checkPlacement();
    await page.mouse.move(1, 1);
    await captureScreenshot(page, testInfo, `expanded-${width}-dark`);
    if (width === 390) {
      await page.emulateMedia({ colorScheme: "light" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await captureScreenshot(page, testInfo, "expanded-390-light");
      await page.emulateMedia({ colorScheme: "dark" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    }
    await row.press("Escape");
    await expect(details).toBeHidden();
    await expect(row).toBeFocused();
    await row.blur();

    await setCards({ ...working, status: "waiting" });
    await expect(row).toContainText("Waiting for you");
    await captureScreenshot(page, testInfo, `waiting-${width}-dark`);

    await setCards({ ...working, status: "done", endedAt: now - 60_000 });
    await expect(row).toContainText("Done");
    await captureScreenshot(page, testInfo, `done-${width}-dark`);

    const newer = { ...working, id: "mockup", title: newestTitle, startedAt: now - 132_000 };
    await setCards(working, newer);
    const newest = card.getByRole("button", { name: newestTitle, exact: false });
    await expect(newest).toContainText("+1");
    await captureScreenshot(page, testInfo, `two-tasks-${width}-dark`);
    await newest.click();
    const list = card.getByRole("region", { name: "Active tasks" }).getByRole("listitem");
    await expect(list).toHaveCount(2);
    await list.nth(1).getByRole("button").click();
    await expect(list.nth(1).getByRole("heading", { name: workingTitle })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list.nth(1).getByRole("heading")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(list.first()).toBeHidden();
    await page.mouse.move(1, 1);

    await setCards({ ...working, title: longTitle });
    const title = card.getByText(longTitle, { exact: true });
    await expect(title).toBeVisible();
    expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await captureScreenshot(page, testInfo, `long-title-${width}-dark`);
    await setCards(working);
    await expect(row).toBeVisible();
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await captureScreenshot(page, testInfo, "working-1280-light");

  await setCards({ ...working, status: "waiting" });
  await card.getByRole("link", { name: "Open task" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Leave Rakazo?" });
  await expect(confirm).toContainText(working.href);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toHaveAttribute("aria-expanded", "false");

  await page.setViewportSize({ width: 390, height: 844 });
  await transcript.evaluate((el) => el.scrollTo(0, 0));
  await expect(page.getByRole("button", { name: "Jump to latest" })).toBeVisible();
  await row.click();
  await expect.poll(distanceFromEnd).toBeGreaterThan(80);

  const done = { ...working, status: "done", endedAt: now } satisfies HostPluginTaskCard;
  await setCards(done);
  await card.getByRole("button", { name: "Dismiss task" }).click();
  await expect(card).toHaveCount(0);
  await expect(composer).toBeFocused();
  await setCards({ ...done });
  await expect(card).toHaveCount(0);

  const member = await rpc<{ id: string }>(page, "bots/create", {
    name: "Researcher",
    description: "",
    notifyOnFinish: true,
    computerMode: "team",
  });
  const group = await rpc<{ id: string }>(page, "groups/create", {
    name: "Release team",
    botIds: [botId, member.id],
  });
  await page.goto(`/app/g/${group.id}`);
  await expect(page.getByRole("combobox", { name: "Message Release team" })).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("gives the pinned task row a full touch target", async ({ page }, testInfo) => {
    const { card } = await openChat(page);
    const row = card.getByRole("button", { name: workingTitle, exact: false });
    expect((await row.boundingBox())!.height).toBe(48);
    await captureScreenshot(page, testInfo, "working-390-coarse");
    await row.tap();
    await expect(card.getByRole("heading", { name: workingTitle })).toBeVisible();
  });
});

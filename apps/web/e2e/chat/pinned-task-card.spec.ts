import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";
import type { HostPluginTaskCard, ThreadSnapshot } from "@rakazo/contracts";
import { pickTaskCards } from "@rakazo/core";
import {
  activeBotId,
  captureScreenshot,
  completeOnboarding,
  refocus,
  rpc,
  signup,
} from "../helpers/helpers";

const password = "password12";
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

function fixtures(now: number) {
  function task(
    id: string,
    title: string,
    status: HostPluginTaskCard["status"],
    started: number,
    ended?: number,
  ): HostPluginTaskCard {
    return {
      id,
      title,
      status,
      startedAt: now - started * 1000,
      endedAt: ended === undefined ? undefined : now - ended * 1000,
      href: `https://example.test/tasks/${id}`,
      box: "Build box",
      model: "Test model",
    };
  }
  return {
    working: { ...task("rollout", "Check the rollout steps", "running", 252), progress: 0.6 },
    waiting: task("owner", "Confirm the release owner", "waiting", 280),
    approval: task("summary", "Review the launch summary", "awaitingApproval", 170),
    staged: task("stage", "Prepare the staged rollout", "staged", 8),
    queue: task("notes", "Prepare the release notes", "starting", 7),
    other: task("policy", "Review the rollback policy", "running", 340),
    latest: task("draft", "Write the launch draft", "done", 510, 20),
    second: task("links", "Check the playbook links", "failed", 460, 40),
    third: task("checklist", "Review the launch checklist", "lost", 600, 60),
    older: task("outline", "Write the early outline", "done", 200, 90),
  };
}

type TaskFeedFixture = { tasks: HostPluginTaskCard[]; dismissed: Set<string> };

async function routeTaskFeed(page: Page, feed: TaskFeedFixture) {
  await page.route("**/rpc/hostPlugins/list", (route) =>
    route.fulfill({
      json: { json: [{ id: "test/tasks", name: "Tasks", enabled: true, chatCards: true }] },
    }),
  );
  await page.route("**/rpc/hostPlugins/chatCards", (route) =>
    route.fulfill({ json: { json: pickTaskCards(feed.tasks, feed.dismissed) } }),
  );
  await page.route("**/rpc/hostPlugins/dismissChatCard", (route) => {
    const { json }: { json: { taskId: string } } = route.request().postDataJSON();
    feed.dismissed.add(json.taskId);
    return route.fulfill({ json: { json: { ok: true } } });
  });
}

async function openChat(page: Page) {
  await page.addInitScript(() => localStorage.setItem("rakazo.uiAppearance", "system"));
  const email = `task-card-${Date.now()}@example.test`;
  await signup(page, email, password, "Fixture");
  await completeOnboarding(page);
  const chatPath = new URL(page.url()).pathname;
  const botId = activeBotId(page);
  const now = Date.now();
  await page.clock.setFixedTime(now);
  const cards = fixtures(now);
  const feed: TaskFeedFixture = { tasks: [], dismissed: new Set() };
  await routeTaskFeed(page, feed);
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
  const initial = page.waitForResponse("**/rpc/hostPlugins/chatCards");
  await page.reload();
  await initial;

  const card = page.locator("[data-pinned-task]");
  const pager = card.getByRole("navigation", { name: "Task pages" });
  return {
    email,
    chatPath,
    botId,
    card,
    pager,
    dots: pager.getByRole("button", { name: /^Task \d+ of \d+:/ }),
    link: card.getByRole("link"),
    previous: pager.getByRole("button", { name: "Previous task" }),
    next: pager.getByRole("button", { name: "Next task" }),
    cards,
    feed,
    async setCards(...tasks: HostPluginTaskCard[]) {
      feed.tasks = tasks;
      const read = page.waitForResponse("**/rpc/hostPlugins/chatCards");
      await refocus(page);
      await read;
    },
  };
}

async function reviewStates(page: Page, testInfo: TestInfo, width: number) {
  const { card, pager, dots, cards, setCards, link, previous, next } = await openChat(page);
  const transcript = page.getByTestId("transcript");
  const latest = transcript.getByText(conversation.at(-1)!, { exact: true });
  const composer = page.getByRole("combobox", { name: "Message Chief" });
  const four = [cards.working, cards.latest, cards.second, cards.third, cards.older];
  const scenarios = [
    { count: 0, tasks: [] },
    { count: 1, tasks: [cards.working] },
    { count: 4, tasks: four },
    { count: 9, tasks: Object.values(cards) },
  ];

  for (const { count, tasks } of scenarios) {
    await setCards(...tasks);
    await expect(card).toHaveCount(count ? 1 : 0);
    await expect(dots).toHaveCount(count > 1 && count <= 7 ? count : 0);
    await expect(pager).toHaveCount(count > 1 ? 1 : 0);
    if (count === 9) {
      await expect(pager.getByText("3 of 9", { exact: true })).toBeVisible();
      await expect(pager.getByRole("button")).toHaveCount(2);
    }
    if (width === 390 && count > 1) {
      for (const control of await pager.getByRole("button").all()) {
        const box = await control.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(48);
        expect(box!.height).toBeGreaterThanOrEqual(48);
      }
    }
    if (count) {
      await expect(link).toHaveCount(1);
      const cardBox = await card.boundingBox();
      const composerBox = await composer.boundingBox();
      expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(composerBox!.y);
    }
    await expect(latest).toBeInViewport();
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      if (count === 4) {
        const selectedDot = pager.locator('button[aria-current="true"] span');
        const colors = await selectedDot.evaluate((dot) => {
          const swatch = document.createElement("span");
          swatch.style.color = "var(--link)";
          dot.appendChild(swatch);
          const expected = getComputedStyle(swatch).color;
          const actual = getComputedStyle(dot).backgroundColor;
          swatch.remove();
          return { actual, expected };
        });
        expect
          .soft(colors.actual, `Selected dot uses the ${theme} link color`)
          .toBe(colors.expected);
      }
      await captureScreenshot(page, testInfo, `tasks-${count}-${width}-${theme}`);
    }
  }

  const fourthPage = pager.getByText("4 of 9", { exact: true });
  if (width === 390) await next.tap();
  else await next.press("ArrowRight");
  await expect(fourthPage).toBeVisible();
  if (width === 390) await previous.tap();
  else await next.press("ArrowLeft");
  await expect(pager.getByText("3 of 9", { exact: true })).toBeVisible();
  await expect(link).toHaveAttribute("href", cards.working.href);

  if (width === 1280) {
    const eight = Object.values(cards).filter(({ id }) => id !== cards.staged.id);
    await setCards(...eight);
    await expect(pager.getByText("3 of 8", { exact: true })).toBeVisible();
    await expect(dots).toHaveCount(0);
    await setCards(...eight.filter(({ id }) => id !== cards.queue.id));
    await expect(dots).toHaveCount(7);
    await expect(dots.nth(2)).toHaveAttribute("aria-current", "true");
    await expect(link).toHaveAttribute("href", cards.working.href);
  }

  await setCards(...four);
  await dots.last().click();
  await expect(link).toHaveAttribute("href", cards.third.href);
  const surface = await card.locator('[data-slot="card"]').boundingBox();
  const dismiss = await card.getByRole("button", { name: "Dismiss task" }).boundingBox();
  expect(surface!.height).toBeGreaterThan(dismiss!.height);
  expect(dismiss!.y).toBeCloseTo(surface!.y, 0);
  await setCards(
    ...four.map<HostPluginTaskCard>((task) =>
      task.id === cards.third.id
        ? {
            ...task,
            status: "awaitingApproval",
          }
        : task,
    ),
  );
  await expect(link).toHaveAttribute("href", cards.third.href);
  await expect(link).toContainText("Awaiting approval");
  await expect(dots.first()).toHaveAttribute("aria-current", "true");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await captureScreenshot(page, testInfo, `status-change-${width}-${theme}`);
  }
  return { card, pager, dots, link };
}

test("pages one card at a time with bounded buttons and keyboard navigation", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { card, pager, dots, link } = await reviewStates(page, testInfo, 1280);
  const previous = pager.getByRole("button", { name: "Previous task" });
  const next = pager.getByRole("button", { name: "Next task" });
  await expect(previous).toBeDisabled();
  await previous.press("ArrowLeft");
  await expect(dots.first()).toHaveAttribute("aria-current", "true");
  await previous.press("ArrowRight");
  await expect(previous).toBeFocused();
  await expect(dots.nth(1)).toHaveAttribute("aria-current", "true");
  const surface = card.locator('[data-slot="card"]');
  await expect(surface).not.toHaveCSS("animation-name", "none");
  await next.click();
  await expect(dots.nth(2)).toHaveAttribute("aria-current", "true");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await dots.last().click();
  await expect(surface).toHaveCSS("animation-name", "none");
  await expect(next).toBeDisabled();
  await next.press("ArrowRight");
  await expect(dots.last()).toHaveAttribute("aria-current", "true");
  await link.click();
  const confirm = page.getByRole("alertdialog", { name: "Leave Rakazo?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(link).toBeFocused();
});

test("keeps a dismissal hidden when the chat reopens, changes or signs in again", async ({
  page,
  browser,
  baseURL,
}) => {
  const { botId, email, chatPath, card, dots, cards, setCards, link, feed } = await openChat(page);
  const initial = [cards.working, cards.latest, cards.second, cards.third, cards.older];
  await setCards(...initial);
  await expect(dots).toHaveCount(4);
  await dots.nth(2).click();
  await expect(link).toHaveAttribute("href", cards.second.href);
  const written = page.waitForResponse("**/rpc/hostPlugins/dismissChatCard");
  await card.getByRole("button", { name: "Dismiss task" }).click();
  expect((await written).ok()).toBe(true);
  await expect(dots).toHaveCount(3);
  await expect(link).toHaveAttribute("href", cards.third.href);
  await expect(dots.last()).toBeFocused();
  await expect(card.getByRole("button", { name: /Write the early outline/ })).toHaveCount(0);

  await setCards(...[...initial].reverse());
  await expect(dots).toHaveCount(3);
  const reopen = page.waitForResponse("**/rpc/hostPlugins/chatCards");
  await page.reload();
  await reopen;
  await expect(dots).toHaveCount(3);
  await expect(card.getByRole("button", { name: /Check the playbook links/ })).toHaveCount(0);

  const member = await rpc<{ id: string }>(page, "bots/create", {
    name: "Researcher",
    description: "",
    notifyOnFinish: true,
    computerMode: "team",
  });
  await page.reload();
  const chat = (id: string) => page.locator(`[data-roster-bot-id="${id}"]`);
  await chat(member.id).click();
  await expect(page.getByRole("combobox", { name: "Message Researcher" })).toBeVisible();
  await expect(dots).toHaveCount(3);
  await setCards(
    ...initial.map<HostPluginTaskCard>((task) =>
      task.id === cards.second.id
        ? {
            ...task,
            status: "running",
          }
        : task,
    ),
  );
  await expect(dots).toHaveCount(4);
  await expect(card.getByRole("button", { name: /Check the playbook links/ })).toHaveCount(0);
  await chat(botId).click();
  await expect(page.getByRole("combobox", { name: "Message Chief" })).toBeVisible();
  await expect(dots).toHaveCount(4);
  await expect(card.getByRole("button", { name: /Check the playbook links/ })).toHaveCount(0);
  await chat(member.id).click();
  await expect(page.getByRole("combobox", { name: "Message Researcher" })).toBeVisible();
  await expect(dots).toHaveCount(4);

  const otherSession = await browser.newContext({ baseURL });
  try {
    const secondPage = await otherSession.newPage();
    await routeTaskFeed(secondPage, feed);
    const signIn = await secondPage.request.post("/api/auth/sign-in/email", {
      data: { email, password },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(signIn.ok()).toBe(true);
    await secondPage.goto(chatPath);
    const secondCard = secondPage.locator("[data-pinned-task]");
    await expect(secondCard.getByRole("button", { name: /^Task \d+ of \d+:/ })).toHaveCount(4);
    await expect(secondCard.getByRole("button", { name: /Check the playbook links/ })).toHaveCount(
      0,
    );
  } finally {
    await otherSession.close();
  }

  await setCards(cards.latest);
  await expect(dots).toHaveCount(0);
  await expect(link).toHaveAttribute("href", cards.latest.href);
  await card.getByRole("button", { name: "Dismiss task" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Message Researcher" })).toBeFocused();
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("keeps each page control tappable at 390 pixels", async ({ page }, testInfo) => {
    const { pager, dots, link } = await reviewStates(page, testInfo, 390);
    await dots.nth(1).tap();
    await expect(dots.nth(1)).toHaveAttribute("aria-current", "true");
    await expect(link).toHaveAttribute("href", /\/rollout$/);
    await pager.getByRole("button", { name: "Previous task" }).tap();
    await expect(dots.first()).toHaveAttribute("aria-current", "true");
  });
});

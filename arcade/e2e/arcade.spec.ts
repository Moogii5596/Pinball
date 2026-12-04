import { expect, test, type Page } from "@playwright/test";

const pipsOn = (page: Page) => page.locator(".pips i.on");

test("lobby shows the playable game, the upcoming ones and the break reminder setting", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Гялбаа" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Неон унагаах/ })).toHaveAttribute("href", "/play/neon-drop/");
  await expect(page.getByText("Удахгүй")).toHaveCount(3);
  await expect(page.getByText("Худалдан авалт, зар сурталчилгаа, бүртгэл байхгүй")).toBeVisible();

  const reminder = page.getByLabel("Амрах сануулга");
  await expect(reminder).toHaveValue("30");
  await reminder.selectOption("60");
  await page.reload();
  await expect(page.getByLabel("Амрах сануулга")).toHaveValue("60");
});

test("a full arcade round: ten balls, every one lands, the score and best are kept", async ({ page }) => {
  await page.goto("/play/neon-drop/");
  await expect(page.locator("canvas.board")).toBeVisible();
  await expect(pipsOn(page)).toHaveCount(10);

  const drop = page.getByRole("button", { name: "Унагаах" });
  for (let i = 0; i < 80 && (await pipsOn(page).count()) > 0; i++) {
    await drop.click();
    await page.waitForTimeout(250);
  }
  await expect(pipsOn(page)).toHaveCount(0);

  const dialog = page.getByRole("dialog", { name: "Тойрог дууслаа" });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const score = Number((await page.getByTestId("score").innerText()).replace(/,/g, ""));
  expect(score).toBeGreaterThan(0);
  await expect(dialog).toContainText(score.toLocaleString("en-US"));
  await expect(dialog).toContainText("Шинэ дээд амжилт!");
  await expect(drop).toBeDisabled();

  await dialog.getByRole("button", { name: "Дахин тоглох" }).click();
  await expect(dialog).toBeHidden();
  await expect(pipsOn(page)).toHaveCount(10);
  await expect(page.getByTestId("score")).toHaveText("0");
  await expect(page.locator(".hud-best strong")).toHaveText(score.toLocaleString("en-US"));
});

test("aim and drop with the keyboard, and by dragging on the board", async ({ page }) => {
  await page.goto("/play/neon-drop/");
  const board = page.locator("canvas.board");
  await board.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await expect(pipsOn(page)).toHaveCount(9);

  const box = (await board.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.8, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(pipsOn(page)).toHaveCount(8);
  await expect.poll(async () => Number((await page.getByTestId("score").innerText()).replace(/,/g, "")), { timeout: 10_000 }).toBeGreaterThan(0);
});

test("calm mode: endless balls and rain that drops them by itself", async ({ page }) => {
  await page.goto("/play/neon-drop/");
  await page.getByRole("button", { name: "Амрах" }).click();
  await expect(page.getByText("Амрах горим · бөмбөг дуусахгүй")).toBeVisible();
  await expect(page.locator(".pips")).toHaveCount(0);
  await page.getByRole("button", { name: "Бороо: унтраалттай" }).click();
  await expect(page.getByRole("button", { name: "Бороо: асаалттай" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => Number((await page.getByTestId("score").innerText()).replace(/,/g, "")), { timeout: 15_000 }).toBeGreaterThan(0);
});

test("the sound toggle is remembered", async ({ page }) => {
  await page.goto("/play/neon-drop/");
  await page.getByRole("button", { name: "Дуу унтраах" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Дуу асаах" })).toHaveAttribute("aria-pressed", "false");
});

test("a gentle break reminder after the chosen time", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByLabel("Амрах сануулга").selectOption("15");
  await page.goto("/play/neon-drop/");
  await expect(page.locator("canvas.board")).toBeVisible();
  for (let i = 0; i < 4; i++) await page.clock.fastForward("04:00");
  const reminder = page.getByRole("dialog", { name: "Амрах сануулга" });
  await expect(reminder).toContainText("15 минут өнгөрлөө");
  await reminder.getByRole("button", { name: "Үргэлжлүүлэх" }).click();
  await expect(reminder).toBeHidden();
});

test("opens and plays with no network (PWA)", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.waitForTimeout(1500);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Гялбаа" })).toBeVisible();
  await page.getByRole("link", { name: /Неон унагаах/ }).click();
  await expect(page.locator("canvas.board")).toBeVisible();
  await page.getByRole("button", { name: "Унагаах" }).click();
  await expect(pipsOn(page)).toHaveCount(9);
});

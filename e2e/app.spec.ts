import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { header, hole, landBoard, litBoard, login, playRound, startSession } from "./helpers";

test("shows only the login screen until signed in", async ({ page }) => {
  await page.goto("/report/");
  await expect(page.getByRole("button", { name: "Нэвтрэх" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByText("Бүртгүүлэх")).toHaveCount(0);
});

test("records rounds, advises the minimum bet without data, and settles the session", async ({ page }) => {
  await login(page);
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [80, 12000] });
  await expect(header(page)).toContainText("Гарт80");
  await expect(header(page)).toContainText("12,000 ₮");

  // Spec example: 80 marbles, no data, ×2 with 8 lit holes → 5.
  await page.getByRole("button", { name: "×2", exact: true }).click();
  for (let h = 1; h <= 8; h++) await litBoard(page).getByRole("button", { name: hole(h) }).click();
  await expect(page.getByText("5 шаариг (5 дээр нэмэхгүй)")).toBeVisible();
  await expect(page.getByText("ойролцоогоор 750 ₮")).toBeVisible();
  await expect(page.getByText("Давуу тал батлагдаагүй")).toBeVisible();
  await landBoard(page).getByRole("button", { name: hole(3) }).click();
  await expect(page.getByText("оносон +5")).toBeVisible();
  await expect(header(page)).toContainText("Гарт85");

  // The lit pattern is remembered for the next ×2.
  await page.getByRole("button", { name: "×2", exact: true }).click();
  await expect(page.getByText("8 / 8 ассан")).toBeVisible();
  await landBoard(page).getByRole("button", { name: hole(12) }).click();
  await expect(page.getByText("алдсан −5")).toBeVisible();
  await expect(header(page)).toContainText("Гарт80");

  // Undo removes the last round.
  await page.getByRole("button", { name: "Буцаах" }).click();
  await expect(header(page)).toContainText("Гарт85");
  await expect(header(page)).toContainText("1 цохилт");

  // A bet above the marbles in hand is refused.
  await page.getByRole("button", { name: "×10", exact: true }).click();
  await litBoard(page).getByRole("button", { name: hole(1) }).click();
  await page.getByLabel("Тавьсан шаариг").fill("500");
  await expect(page.getByText("Гарт 85 шаариг л байна.")).toBeVisible();
  await expect(landBoard(page).getByRole("button", { name: hole(2) })).toBeDisabled();

  // End: 85 marbles must be fully allocated.
  await page.getByRole("button", { name: "Тоглолт дуусгах" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Зарцуулсан").fill("25");
  await expect(dialog.getByLabel("Хадгалуулах")).toHaveValue("60");
  await dialog.getByRole("button", { name: "Дуусгах" }).click();
  await expect(page.getByText("Хадгалуулсан үлдэгдэл: 60 шаариг")).toBeVisible();
});

test("stores at one centre, withdraws at another, and never overdraws", async ({ page }) => {
  await login(page);
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [100, 15000] });
  await page.getByRole("button", { name: "Тоглолт дуусгах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Дуусгах" }).click();
  await expect(page.getByText("Хадгалуулсан үлдэгдэл: 100 шаариг")).toBeVisible();

  await startSession(page, { center: "Зайсан", machine: "№1", withdraw: 101 });
  await expect(page.getByText("илүүг авах боломжгүй")).toBeVisible();
  await page.getByLabel("Хадгалуулснаасаа авах").fill("40");
  await page.getByRole("button", { name: "Эхлүүлэх" }).click();
  await expect(header(page)).toContainText("Зайсан");
  await expect(header(page)).toContainText("Гарт40");
  await expect(header(page)).toContainText("Хадгалуулсан60");
});

test("warns at the stop limit and when marbles run out", async ({ page }) => {
  await login(page);
  await page.getByLabel("Алдагдал хүрвэл зогсох").fill("10");
  await startSession(page, { center: "Төв", machine: "A", buy: [12, 1200] });
  await playRound(page, 10, [1], 2, 10);
  await expect(page.getByText("Зогсох хязгаартаа хүрлээ")).toBeVisible();
  await expect(page.getByText("Шаариг дууслаа")).toBeVisible();
  await expect(page.getByRole("button", { name: "×2", exact: true })).toBeDisabled();
});

test("machine layout: asked on creation, learned from rounds, editable, used by the report", async ({ page }) => {
  await login(page);
  // A 10-hole machine where only ×4 is known up front; ×2 is left blank.
  await page.getByLabel("Нийт нүхний тоо").fill("10");
  await page.getByLabel("×4 дээр асах нүхний тоо").fill("3");
  await startSession(page, { center: "Төв салбар", machine: "Арван нүхт", buy: [100, 15000] });

  await page.getByRole("button", { name: "×2", exact: true }).click();
  await expect(litBoard(page).getByRole("button")).toHaveCount(10);
  await expect(page.getByText("0 ассан")).toBeVisible();
  for (const h of [1, 2, 3, 4]) await litBoard(page).getByRole("button", { name: hole(h) }).click();
  await landBoard(page).getByRole("button", { name: hole(1) }).click();

  // Learned from the first round: ×2 lights 4 holes. Marking 3 only warns, it does not block.
  await page.getByRole("button", { name: "×2", exact: true }).click();
  await expect(page.getByText("4 / 4 ассан")).toBeVisible();
  await litBoard(page).getByRole("button", { name: hole(4) }).click();
  await expect(page.getByText("×2 дээр ихэвчлэн 4 нүх асдаг, та 3-г тэмдэглэлээ")).toBeVisible();
  await landBoard(page).getByRole("button", { name: hole(9) }).click();
  await expect(page.getByText("алдсан −5")).toBeVisible();

  // The report's equal-odds column uses this machine: ×2 → 4/10, ×4 → 3/10.
  await page.getByRole("link", { name: "Тайлан" }).click();
  const table = page.locator("section", { hasText: "Үржвэр бүрээр" });
  await expect(table.getByRole("row", { name: /^×2/ })).toContainText("40.0%");
  await expect(table.getByRole("row", { name: /^×4/ })).toContainText("30.0%");

  // The layout can be corrected at any time.
  await page.getByRole("link", { name: "Дата" }).click();
  await expect(page.getByText("10 нүх · ×2: 4, ×4: 3")).toBeVisible();
  await page.getByRole("button", { name: "Тохиргоо", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("×4 дээр асах нүхний тоо").fill("12");
  await dialog.getByRole("button", { name: "Хадгалах" }).click();
  await expect(dialog.getByText("×4 дээр асах нүхний тоо 1-ээс 9-ийн хооронд байна.")).toBeVisible();
  await dialog.getByLabel("×4 дээр асах нүхний тоо").fill("5");
  await dialog.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("10 нүх · ×2: 4, ×4: 5")).toBeVisible();
});

test("card goal: stake per multiplier, card hunting mode, card counted from a single hit", async ({ page }) => {
  await login(page);
  await page.getByLabel("×2 дээр асах нүхний тоо").fill("8");
  await page.getByLabel("×10 дээр асах нүхний тоо").fill("1");
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [100, 15000] });

  // Protect mode still shows what it takes to reach a card: 50 / multiplier, rounded up.
  const stakes = page.getByRole("list", { name: "Картад хүрэхэд тавих шаариг" }).getByRole("listitem");
  await expect(stakes).toHaveText(["×225", "×413", "×69", "×87", "×105"]);

  // The card's prize value decides whether hunting pays.
  await page.getByRole("link", { name: "Дата" }).click();
  await page.getByLabel("Картын үнэ цэнэ ₮").fill("3000");
  await page.getByLabel("Картын үнэ цэнэ ₮").blur();
  await page.getByRole("link", { name: "Тоглох" }).click();

  await page.getByRole("button", { name: "Карт агнах" }).click();
  const plan = page.locator("section", { hasText: "Карт: нэг цохилтоор 50+" });
  // ×10, 1 lit hole of 12, no data yet: 12 rounds × 5 = 60 staked − 50 back = 10 marbles ≈ 1,500 ₮.
  const x10 = plan.getByRole("row", { name: /^×10/ });
  await expect(x10).toContainText("8.3%");
  await expect(x10).toContainText("1,500 ₮");
  await expect(x10).toContainText("ашигтай");
  await expect(plan.getByRole("row", { name: /^×2 ★/ })).toContainText("+13 (ашиг)");
  await expect(plan.getByRole("row", { name: /^×4/ })).toContainText("–");

  // Hunting advice for the multiplier that came up.
  await page.getByRole("button", { name: "×2", exact: true }).click();
  for (let h = 1; h <= 8; h++) await litBoard(page).getByRole("button", { name: hole(h) }).click();
  await expect(page.getByText("оновол 50 буцаж, карт авна")).toBeVisible();
  await expect(page.getByLabel("Тавьсан шаариг")).toHaveValue("25");
  // Live outcome line under the stake: updates with the stake and the multiplier.
  const stake = page.locator("section", { hasText: "Тавьсан шаариг" }).last();
  await expect(stake).toContainText("Оновол: 50 шаариг (+25)КАРТ!");
  await expect(stake).toContainText("Алдвал: −25 шаариг");
  await page.getByLabel("Тавьсан шаариг").fill("24");
  await expect(stake).toContainText("Оновол: 48 шаариг (+24)");
  await expect(stake.getByText("КАРТ!")).toHaveCount(0);
  await page.getByRole("button", { name: "×4", exact: true }).click();
  await page.getByLabel("Тавьсан шаариг").fill("13");
  await expect(stake).toContainText("Оновол: 52 шаариг (+39)КАРТ!");
  await page.getByRole("button", { name: "×2", exact: true }).click();
  for (let h = 1; h <= 8; h++) await litBoard(page).getByRole("button", { name: hole(h) }).click();
  await expect(stake).toContainText("Оновол: 50 шаариг (+25)КАРТ!");
  await landBoard(page).getByRole("button", { name: hole(2) }).click();
  await expect(page.getByText("КАРТ!")).toBeVisible();
  await expect(header(page)).toContainText("Гарт125");

  // A hit below the threshold is not a card.
  await playRound(page, 2, null, 3, 24);
  await expect(page.getByText("КАРТ!")).toHaveCount(0);

  await page.getByRole("link", { name: "Тайлан" }).click();
  const cards = page.locator("section", { hasText: "Нийт авсан карт" });
  await expect(cards).toContainText("Нийт авсан карт1");
  await expect(cards).toContainText("үнэ цэнэ 3,000 ₮");
  await expect(cards).toContainText("Нэг цохилтын хамгийн өндөр дүн50 шаариг");
  await expect(cards).toContainText("Нэг картад зарцуулсан0 шаариг");
});

test("report shows marbles and money, simulation, monthly summary and CSV export", async ({ page }) => {
  await login(page);
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [100, 15000] });
  await playRound(page, 2, [1, 2, 3, 4, 5, 6, 7, 8], 1);
  await playRound(page, 2, null, 12);
  await page.getByRole("link", { name: "Тайлан" }).click();

  await expect(page.getByText("Дата дутуу байна")).toBeVisible();
  await expect(page.getByText("Энэ апп хожих баталгаа өгөхгүй")).toBeVisible();
  const play = page.locator("section", { hasText: "Тоглолтын үзүүлэлт" });
  await expect(play).toContainText("10 шаариг");
  await expect(play).toContainText("1,500 ₮");
  await expect(page.locator("section", { hasText: "Мөнгө (бүх салбар" })).toContainText("150.0 ₮ / шаариг");
  await expect(page.getByText("60-аас цөөн цохилттой тул шалгаагүй")).toBeVisible();

  const drift = page.locator("section", { hasText: "Тоглолтын явц дахь хандлага" });
  await expect(drift).toContainText("Одоохондоо батлах боломжгүй");
  await expect(drift.getByRole("row", { name: /^×2/ })).toContainText("дата дутуу");

  const month = new Date().toISOString().slice(0, 7);
  await expect(page.locator("section", { hasText: "Сар бүрийн нэгтгэл" })).toContainText(month);

  await page.getByRole("button", { name: "Төсөөлөх" }).click();
  const sim = page.locator("section", { hasText: "Монте-Карло" });
  await expect(sim.getByRole("row", { name: /Зөвлөмжөөр/ })).toBeVisible({ timeout: 20_000 });
  await expect(sim.getByRole("row", { name: /Тогтмол 5/ })).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Цохилтууд (CSV)" }).click()]);
  const bytes = await readFile(await download.path());
  expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.toString("utf8").split("\r\n").filter(Boolean);
  expect(lines).toHaveLength(3);
  // Each round carries its position within the session.
  expect(lines.slice(1).map((l) => l.split(",")[4])).toEqual(["1", "2"]);
});

test("packages show a per-marble price; backup, clear and restore round-trip", async ({ page }) => {
  await login(page);
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [100, 15000] });
  await playRound(page, 4, [1, 2, 3, 4, 5, 6], 2);
  await page.getByRole("link", { name: "Дата" }).click();

  await page.getByRole("button", { name: "+ Нэмэх" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Нэр").fill("Жижиг");
  await dialog.getByLabel("Шааригийн тоо").fill("100");
  await dialog.getByLabel("Үнэ ₮").fill("15000");
  await dialog.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("нэг шаариг 150.0 ₮")).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "JSON нөөц файл татах" }).click()]);
  const backupPath = await download.path();

  page.on("dialog", (d) => void d.accept(d.type() === "prompt" ? "УСТГА" : undefined));
  await page.getByRole("button", { name: "Бүх датаг арилгах" }).click();
  await expect(page.getByText("Тоглолтууд (0)")).toBeVisible();

  await page.getByLabel("Нөөц файл сонгох").setInputFiles(backupPath);
  await expect(page.getByText("Нөөцөөс сэргээлээ.")).toBeVisible();
  await expect(page.getByText("Тоглолтууд (1)")).toBeVisible();

  // A broken file is rejected before anything is written.
  await page.getByLabel("Нөөц файл сонгох").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"app":"x"}') });
  await expect(page.getByText("Нөөц файлын бүтэц буруу")).toBeVisible();

  await page.getByRole("link", { name: "Тоглох" }).click();
  await expect(header(page)).toContainText("Гарт115");
});

test("opens and keeps recording with no network (PWA)", async ({ page, context }) => {
  await login(page);
  await startSession(page, { center: "Төв салбар", machine: "№3", buy: [50, 5000] });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(header(page)).toContainText("Гарт50");
  await playRound(page, 2, [1, 2, 3, 4, 5, 6, 7, 8], 1);
  await expect(header(page)).toContainText("Гарт55");
  await page.getByRole("link", { name: "Тайлан" }).click();
  await expect(page.getByText("Тоглолтын үзүүлэлт")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Тоглолтын үзүүлэлт")).toBeVisible();
  // Lazily loaded code (the simulation worker) must be available offline too.
  await page.getByRole("button", { name: "Төсөөлөх" }).click();
  await expect(page.getByRole("row", { name: /Зөвлөмжөөр/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Дата" }).click();
  await expect(page.getByRole("heading", { name: "Тохиргоо" })).toBeVisible();
});

/** Holds the plunger long enough for a full-power shot. */
async function shoot(page: import("@playwright/test").Page) {
  await expect(page.getByRole("button", { name: /^Цохих/ })).toBeEnabled({ timeout: 10_000 });
  await page.keyboard.down("Space");
  await page.waitForTimeout(1_200);
  await page.keyboard.up("Space");
}

test("plays space pinball: free shots cost nothing, added гантиг multiply or are lost", async ({ page }) => {
  test.setTimeout(150_000);
  await login(page);
  await page.getByRole("link", { name: "Тоглоом" }).click();
  const balance = page.locator("main section").first();
  const status = page.getByRole("status");
  await expect(balance).toContainText("Гантиг (оноо)0");

  // Once launched, the plunger button turns into the two flipper buttons.
  await shoot(page);
  await expect(page.getByRole("button", { name: "◀ Зүүн" })).toBeVisible();
  await expect(status).toContainText(/Оносон! \+[2-5] гантиг|Шаариг үнэгүй/, { timeout: 70_000 });
  await expect(balance).toContainText("1 цохилт");

  await expect(page.getByRole("button", { name: /^Цохих/ })).toBeEnabled({ timeout: 10_000 });
  await page.getByRole("button", { name: "Гантиг нэмэх" }).click();
  const had = Number((await balance.innerText()).match(/\(оноо\)\s*(\d+)/)?.[1]);
  await page.getByLabel("Нэмэх гантиг").fill("999");
  await expect(page.getByText(/гантиг л байна|Гантиг алга/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Цохих/ })).toBeDisabled();

  await page.getByRole("button", { name: "Гантиг авах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "50 гантиг" }).click();
  await page.getByLabel("Нэмэх гантиг").fill("10");
  await page.getByRole("button", { name: "×4", exact: true }).click();
  await expect(page.getByText("Онвол +30 гантиг · алдвал −10 гантиг")).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await shoot(page);
  await expect(status).toContainText(/\+30 гантиг|−10 гантиг/, { timeout: 70_000 });
  const won = (await status.innerText()).includes("+30");
  const expected = `Гантиг (оноо)${had + 50 + (won ? 30 : -10)}`;
  await expect(balance).toContainText(expected);

  // The score survives a reload.
  await page.reload();
  await expect(balance).toContainText(expected);
});

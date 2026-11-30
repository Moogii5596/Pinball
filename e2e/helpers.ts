import { expect, type Page } from "@playwright/test";

export async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Имэйл").fill("test@example.mn");
  await page.getByLabel("Нууц үг").fill("secret");
  await page.getByRole("button", { name: "Нэвтрэх" }).click();
  await expect(page.getByRole("heading", { name: "Тоглолт эхлүүлэх" })).toBeVisible();
}

export async function startSession(page: Page, opts: { center: string; machine: string; buy?: [number, number]; withdraw?: number }) {
  const centers = page.getByLabel("Салбар", { exact: true });
  if ((await centers.locator("option").count()) > 1) await centers.selectOption({ label: "+ Шинэ салбар" });
  await page.getByLabel("Шинэ салбарын нэр").fill(opts.center);
  await page.getByLabel("Шинэ машины нэр").fill(opts.machine);
  if (opts.buy) {
    await page.getByLabel("Авах шаариг").fill(String(opts.buy[0]));
    await page.getByLabel("Төлсөн ₮").fill(String(opts.buy[1]));
  }
  if (opts.withdraw) await page.getByLabel("Хадгалуулснаасаа авах").fill(String(opts.withdraw));
  await page.getByRole("button", { name: "Эхлүүлэх" }).click();
}

export const litBoard = (page: Page) => page.getByRole("group", { name: "Ассан нүхнүүдийг тэмдэглэх" });
export const landBoard = (page: Page) => page.getByRole("group", { name: "Бөмбөлөг унасан нүхийг бүртгэх" });
export const hole = (n: number) => new RegExp(`^${n}-р нүх`);

/** Plays one round: pick the multiplier, light holes if given, tap the landing hole. */
export async function playRound(page: Page, multiplier: number, lit: number[] | null, landed: number, bet?: number) {
  await page.getByRole("button", { name: `×${multiplier}`, exact: true }).click();
  for (const h of lit ?? []) await litBoard(page).getByRole("button", { name: hole(h) }).click();
  if (bet !== undefined) await page.getByLabel("Тавьсан шаариг").fill(String(bet));
  await landBoard(page).getByRole("button", { name: hole(landed) }).click();
}

export const header = (page: Page) => page.locator("main section").first();

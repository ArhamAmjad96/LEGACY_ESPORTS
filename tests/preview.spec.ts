import { test, expect } from "@playwright/test";
test("MLBB preview", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  for (const width of [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320]) {
    await page.setViewportSize({ width, height: width > 800 ? 980 : 844 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(180);
    if ([1440, 390, 320, 768].includes(width))
      await page.screenshot({ path: "docs/screens/" + width + ".png" });
    expect
      .soft(
        await page.evaluate(() => document.documentElement.scrollWidth),
        "" + width,
      )
      .toBe(width);
  }
  await expect(page.locator(".marquee")).toBeVisible();
  await expect(page.locator(".strip")).toHaveCount(0);
  await page.getByLabel("Toggle navigation").click();
  await page.locator("nav").getByText("Tournaments", { exact: true }).click();
  // The homepage has the same filters, so wait until it is gone.
  await expect(page).toHaveURL(/\/tournaments$/);
  await page.getByRole("button", { name: "Registration Open" }).click();
  await expect(page.locator(".event")).toHaveCount(3);
  await page.locator(".event").first().click();
  await page.getByText("Register squad").click();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByText("Review lineup").click();
  await expect(
    page.getByText("No registration has been submitted."),
  ).toBeVisible();
  for (const route of [
    "",
    "squads",
    "squads/abyss",
    "players",
    "players/zain",
    "rankings",
    "hall-of-fame",
    "achievements",
    "live",
    "news",
    "merchandise",
    "contact",
    "login",
    "register",
    "host",
    "organizations",
    "games",
    "tournaments/doom-ascension-s1/brackets",
  ]) {
    await page.goto("/" + route);
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      await Promise.all(
        [...document.images].map((img) => {
          img.loading = "eager";
          return img.decode();
        }),
      );
    });
    expect
      .soft(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route,
      )
      .toBe(320);
  }
  expect(errors).toEqual([]);
});
test("Header search", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const input = page.getByRole("searchbox", { name: "Search teams" });
  await input.fill("r");
  await expect(page.locator(".search-group b")).toHaveText([
    "Teams",
    "Clubs",
    "Players",
  ]);
  await input.fill("lahore");
  await expect(page.locator(".search-results section")).toHaveCount(1);
  await input.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/organizations\/lahore-arena$/);
  await input.fill("abyss");
  await input.press("Escape");
  await expect(page.locator(".search-results")).not.toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/\/squads\/abyss$/);
  const menu = page.locator("header > nav");
  await expect(menu.getByText("Players", { exact: true })).toHaveCount(0);
  await expect(menu.getByText("Rankings", { exact: true })).toHaveCount(0);
  await expect(
    menu.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    menu.getByRole("link", { name: "Sign up", exact: true }),
  ).toHaveCount(0);
  await input.fill("");
  await expect(page.locator(".search-row")).toHaveText([
    "Browse all teams",
    "Browse all clubs",
    "Browse all players",
    "View rankings",
  ]);
  await input.fill("rankings");
  await expect(page.locator(".search-row")).toHaveText(["View rankings"]);
  await input.press("Enter");
  await expect(page).toHaveURL(/\/rankings$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Search teams" }).click();
  await input.fill("zain");
  await page.locator(".search-row").first().click();
  await expect(page).toHaveURL(/\/players\/zain$/);
});
test("Single sign-in, Player sign-up and protected dashboards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.locator(".login-role")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Sign up", exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible();
  await expect(page.locator(".signup-roles button")).toHaveCount(3);
  for (const pathLabel of ["Organization", "Player / Squad", "Referee"]) {
    await expect(
      page
        .locator(".signup-roles")
        .getByRole("button", { name: new RegExp(`^${pathLabel}\\b`) }),
    ).toBeVisible();
  }
  await expect(page.getByLabel("Display name")).toBeVisible();
  await expect(page.locator("form select")).toHaveCount(0);
  await expect(page.locator("input[name=role]")).toHaveCount(0);
  for (const route of [
    "/dashboard",
    "/super-admin",
    "/admin",
    "/org-admin",
    "/tournament-admin",
    "/referee",
    "/squad",
    "/player",
  ]) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: "Private workspace" }),
      route,
    ).toBeVisible();
  }
  for (const route of ["/organizer", "/owner", "/org-owner"]) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: "Page unavailable" }),
      route,
    ).toBeVisible();
  }
});

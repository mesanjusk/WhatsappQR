import { expect, test } from "@playwright/test";
import { OWNER_A, STAFF_A, apiAs, json } from "./helpers";

type Ordering = { whatsappEnabled: boolean };
const ON = { whatsappEnabled: true, dineIn: true, takeaway: true, delivery: true, whatsappNumber: "", minOrderAmount: 0, deliveryCharge: 30, note: "Delivery within 3 km", acceptWhenClosed: true };

test("WhatsApp ordering: off by default, owner switches it on, guest orders from a phone", async ({ page }) => {
  const owner = await apiAs(OWNER_A.phone, OWNER_A.password);
  expect((await json<{ ordering: Ordering }>(await owner.get("/api/dashboard/ordering"))).ordering.whatsappEnabled).toBe(false);

  // Off → view-only menu
  await page.goto("/vanasthali-nagpur?t=table1");
  await expect(page.getByText("Paneer Tikka").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add Paneer Tikka/ })).toHaveCount(0);

  // Staff without profile permission cannot change it
  const staff = await apiAs(STAFF_A.phone, STAFF_A.password);
  expect((await staff.put("/api/dashboard/ordering", { data: ON })).status()).toBe(403);
  await json(await owner.put("/api/dashboard/ordering", { data: ON }));

  // Capture the WhatsApp link instead of leaving the page.
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((url: string) => {
      (window as unknown as { __opened: string[] }).__opened.push(url);
      return null;
    }) as typeof window.open;
  });
  await page.goto("/vanasthali-nagpur?t=table1");

  // Simple dish: add, then +1
  await page.getByRole("button", { name: "Add Paneer Tikka" }).click();
  await page.getByRole("button", { name: "Add one Paneer Tikka" }).click();
  await expect(page.getByRole("button", { name: "Remove one Paneer Tikka" })).toBeVisible();

  // Dish with Half/Full: choose in the item sheet
  await page.getByRole("button", { name: "Add Dal Tadka" }).click();
  const sheet = page.getByRole("dialog", { name: "Dal Tadka" });
  await sheet.getByRole("button", { name: "Add Dal Tadka Full" }).click();
  await sheet.getByRole("button", { name: /Done · 1 in order/ }).click();

  // Floating order bar
  const bar = page.getByRole("button", { name: /View order/ });
  await expect(bar).toContainText("3 items");
  await expect(bar).toContainText("₹758");

  // Cart persists across a reload (same tab)
  await page.reload();
  await expect(page.getByRole("button", { name: /View order/ })).toContainText("₹758");
  await page.getByRole("button", { name: /View order/ }).click();

  const cart = page.getByRole("dialog", { name: "Your order" });
  await expect(cart.getByLabel("Table number *")).toHaveValue("Table 1");
  await expect(cart.getByRole("button", { name: "Dine-in" })).toHaveAttribute("aria-pressed", "true");
  await expect(cart.getByText("Delivery within 3 km")).toBeVisible();

  // Name is required
  await cart.getByRole("button", { name: /Send order on WhatsApp/ }).click();
  await expect(cart.getByRole("alert")).toHaveText("Please enter your name.");

  // Delivery needs an address and adds the delivery charge
  await cart.getByRole("button", { name: "Delivery" }).click();
  await cart.getByLabel("Your name *").fill("Ravi");
  await cart.getByRole("button", { name: /Send order on WhatsApp/ }).click();
  await expect(cart.getByRole("alert")).toHaveText("Please enter your full delivery address.");
  await expect(cart.getByRole("button", { name: /Send order on WhatsApp/ })).toContainText("₹788");

  // Back to dine-in and send
  await cart.getByRole("button", { name: "Dine-in" }).click();
  await cart.getByLabel("Note for the restaurant (optional)").fill("Less spicy");
  await cart.getByRole("button", { name: /Send order on WhatsApp/ }).click();
  await expect(cart.getByText(/WhatsApp opened with your order/)).toBeVisible();

  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  const url = new URL(opened[0]);
  expect(url.origin + url.pathname).toBe("https://wa.me/919876543210");
  const text = url.searchParams.get("text")!;
  expect(text).toContain("*New order – Vanasthali Family Restaurant*");
  expect(text).toContain("Type: Dine-in");
  expect(text).toContain("Table: Table 1");
  expect(text).toContain("Name: Ravi");
  expect(text).toContain("Paneer Tikka × 2 = ₹598");
  expect(text).toContain("Dal Tadka (Full) × 1 = ₹160");
  expect(text).toContain("*Total: ₹758*");
  expect(text).toContain("Note: Less spicy");

  await cart.getByRole("button", { name: "Clear order" }).click();
  await expect(page.getByRole("button", { name: /View order/ })).toHaveCount(0);

  // Order taps are counted in analytics
  await expect.poll(async () => (await json<{ totals: { whatsappOrders: number } }>(await owner.get("/api/dashboard/analytics?range=7d"))).totals.whatsappOrders).toBeGreaterThanOrEqual(1);

  // Owner switches it off → view-only again
  await json(await owner.put("/api/dashboard/ordering", { data: { ...ON, whatsappEnabled: false } }));
  await page.reload();
  await expect(page.getByText("Paneer Tikka").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add Paneer Tikka/ })).toHaveCount(0);
});

test("ordering cannot be switched on without a WhatsApp number", async () => {
  const owner = await apiAs(OWNER_A.phone, OWNER_A.password);
  const { restaurant } = await json<{ restaurant: Record<string, unknown> }>(await owner.get("/api/dashboard/profile"));
  expect(restaurant.whatsapp).toBeTruthy();
  const res = await owner.put("/api/dashboard/ordering", { data: { ...ON, whatsappNumber: "123" } });
  expect(res.status()).toBe(400);
});

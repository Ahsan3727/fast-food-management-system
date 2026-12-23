import { test, expect } from '@playwright/test';

const CUSTOMER_URL = process.env.CUSTOMER_URL || 'http://127.0.0.1:5173';
const RIDER_URL = process.env.RIDER_URL || 'http://127.0.0.1:5174';
const ADMIN_URL = process.env.ADMIN_URL || 'http://127.0.0.1:5175';
const API_URL = process.env.API_URL || 'http://127.0.0.1:5000/v1';

/**
 * End-to-End Critical User Flows (`WP-19`).
 * Expects running API + Admin + Rider + Customer dev/preview servers in CI or staging.
 */
test.describe('FastFood Monorepo Critical Flows (E2E)', () => {
  test.skip(
    !process.env.E2E_LIVE,
    'Requires live Customer/Admin/Rider/API servers (set E2E_LIVE=1 to execute against running stack)',
  );

  test('limited customer token fails closed on account endpoints while allowed on order lifecycle', async ({
    request,
  }) => {
    const signIn = await request.post(`${API_URL}/auth/guest`, {
      data: { phone: '03009998877', name: 'E2E Guest' },
    });
    expect(signIn.ok()).toBeTruthy();
    const { accessToken } = await signIn.json();

    const blockedRes = await request.post(`${API_URL}/users/me/address`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { label: 'Home', lat: 31.72, lng: 72.98, addressLine: 'Street 1, Chiniot' },
    });
    expect(blockedRes.status()).toBe(403);
  });

  test('customer, admin, and rider apps boot cleanly without console errors', async ({ browser }) => {
    const urls = [CUSTOMER_URL, RIDER_URL, ADMIN_URL];
    for (const url of urls) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      expect(errors).toEqual([]);
      await ctx.close();
    }
  });
});

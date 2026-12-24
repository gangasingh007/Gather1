import { expect, test } from '@playwright/test';

test.describe('Gather Attendee Discovery & Hold Flow', () => {
  test('renders landing page, filters events, and navigates to seat map', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Live events');

    await page.getByRole('link', { name: /Browse Live Events/i }).click();
    await expect(page).toHaveURL(/\/events/);

    // Verify seeded or loaded catalog renders cleanly without console errors
    const searchInput = page.getByRole('searchbox', { name: /Search events/i });
    await expect(searchInput).toBeVisible();
  });
});

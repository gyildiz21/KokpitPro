import { expect, test } from '@playwright/test';

test('portfolio opens one real overview and its measured source', async ({ page }) => {
    let requests = 0;
    page.on('request', request => {
        if (request.url().endsWith('/workspace')) requests++;
    });
    await page.goto('/arayuz-onizleme.html');
    await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true', { timeout: 60000 });
    await page.locator('[data-section="compare"]').click();
    const card = page.locator('[data-brief-card]').filter({ hasText: 'KokpitPro' });
    await card.locator('[data-open-view="overview"]').click();
    const overview = page.locator('#overviewContent');
    await expect(overview).toBeVisible();
    const file = overview.locator('[data-overview-file]').first();
    await expect(file).toBeVisible({ timeout: 60000 });
    const path = await file.getAttribute('data-overview-file');
    expect(path).toBeTruthy();
    await file.click();
    const inspector = page.locator('#inspectorBody');
    await expect(inspector).toContainText(path!);
    await inspector.locator('[data-overview-source]').click();
    await expect(page.locator('#sourceDocTitle')).toHaveText(path!);
    await expect(page.locator('#sourceDocBody .source-line').first()).toBeVisible();
    expect(requests).toBe(1);
});

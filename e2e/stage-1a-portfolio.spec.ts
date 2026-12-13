import { expect, test } from '@playwright/test';

test('portfolio opens and refreshes the selected source without starting a map scan', async ({ page }) => {
    const scans: string[] = [];
    page.on('request', request => {
        if (/\/(diagram|remap)$/.test(request.url())) scans.push(request.url());
    });
    await page.goto('/arayuz-onizleme.html?section=projects&view=map');
    await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
    await page.locator('[data-section="compare"]').click();
    const card = page.locator('[data-brief-card]').first();
    await expect(card).toBeVisible();
    const source = card.locator('[data-brief-source]');
    const line = await source.getAttribute('data-brief-line');
    await source.click();
    await expect(page.locator('#sourceDocDialog .is-target')).toHaveAttribute('data-source-line', line!);
    await page.locator('#sourceDocClose').click();
    const ids = await page.locator('[data-compare-project][aria-pressed=true]').evaluateAll(
        nodes => nodes.map(node => node.getAttribute('data-compare-project')),
    );
    const response = page.waitForResponse('**/api/portfolio/refresh');
    await page.locator('#refreshBriefs').click();
    const result = await response;
    expect(result.request().postDataJSON()).toEqual({ projectIds: ids });
    expect((await result.json()).errors).toEqual([]);
    await expect(card).toBeVisible();
    expect(scans).toEqual([]);
    await page.locator('#compareModeTable').click();
    await expect(page.locator('#compareTablePanel')).toBeVisible();
    const diagram = page.waitForRequest('**/diagram');
    await page.locator('[data-section="workspace"]').click();
    await diagram;
    await expect(page.locator('#workspaceScreen')).toBeVisible();
});

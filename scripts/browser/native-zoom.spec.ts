/// <reference lib="dom" />
import { chromium, expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { portalTestUrls } from './test-origins';
import { resolve } from 'node:path';

test('both entry screens reflow at native Chromium 200 percent zoom', async () => {
  // Native tab zoom is available to a local extension in a disposable profile.
  const directory = resolve('.cache/phase11/zoom-extension');
  await mkdir(directory, { recursive: true });
  await writeFile(
    resolve(directory, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'HostelFit local zoom test',
      version: '1.0',
      background: { service_worker: 'worker.js' },
    }),
  );
  await writeFile(
    resolve(directory, 'worker.js'),
    'globalThis.chrome.runtime.onInstalled.addListener(() => {});',
  );
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-extensions'],
    viewport: null,
    args: [
      '--window-size=1000,800',
      '--disable-extensions-except=' + directory,
      '--load-extension=' + directory,
    ],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'));
    const page = context.pages()[0] ?? (await context.newPage());
    const zoom = (factor: number) =>
      worker.evaluate(async (amount) => {
        const { tabs } = (
          globalThis as unknown as {
            chrome: {
              tabs: {
                query(q: { active: boolean }): Promise<{ id: number }[]>;
                setZoom(id: number, factor: number): Promise<void>;
                getZoom(id: number): Promise<number>;
              };
            };
          }
        ).chrome;
        const [tab] = await tabs.query({ active: true });
        if (!tab) throw Error('Test tab missing');
        await tabs.setZoom(tab.id, amount);
        return tabs.getZoom(tab.id);
      }, factor);
    for (const [name, url] of [
      ['student', portalTestUrls.web],
      ['admin', portalTestUrls.admin],
    ] as const) {
      await page.goto(url);
      await page.bringToFront();
      await zoom(1);
      const before = await page.evaluate(() => innerWidth);
      expect(await zoom(2)).toBe(2);
      await expect
        .poll(() => page.evaluate(() => innerWidth))
        .toBeLessThanOrEqual(Math.ceil(before / 2) + 1);
      await expect(
        page.getByRole('button', { name: 'Sign in', exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole('button', { name: 'Sign in', exact: true })
        .scrollIntoViewIfNeeded();
      const cdp = await context.newCDPSession(page);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(
        resolve('.cache/phase11', name + '-native-zoom.png'),
        Buffer.from(shot.data, 'base64'),
      );
      await cdp.detach();
    }
  } finally {
    await context.close();
  }
});

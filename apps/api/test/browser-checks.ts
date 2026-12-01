import { chromium, firefox, webkit, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { expect } from 'vitest';

export function journeyBrowser() {
  const name = process.env.HOSTELFIT_TEST_BROWSER ?? 'chromium';
  if (name === 'chromium') return chromium;
  if (name === 'firefox') return firefox;
  if (name === 'webkit') return webkit;
  throw Error('Unsupported journey browser');
}

export async function checkAccessibility(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  // Report only rule identifiers and selectors; private text never enters the log.
  expect(
    violations.map((v) => ({
      rule: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
    screen,
  ).toEqual([]);
}

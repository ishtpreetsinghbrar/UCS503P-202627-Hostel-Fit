import { portalTestUrls } from './test-origins';
export default async function verifyPortals() {
  for (const [url, title] of [
    [portalTestUrls.admin, 'HostelFit | Administration'],
    [portalTestUrls.web, 'HostelFit | Student Portal'],
  ] as const) {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (
      !response.ok ||
      !(await response.text()).includes('<title>' + title + '</title>')
    )
      throw Error(
        'Playwright startup refused: expected ' + title + ' at ' + url,
      );
  }
}

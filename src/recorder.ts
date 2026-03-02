import { chromium, Page, Request, Response } from 'playwright';
import { authenticate } from './auth';
import {
  RecordedRequest,
  RecordingArgs,
  RecordingResult,
  RecorderConfig,
  SENSITIVE_HEADERS,
  STATIC_ASSET_TYPES,
} from './types';

function shouldIgnoreUrl(url: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    try {
      return new RegExp(pattern).test(url);
    } catch {
      return url.includes(pattern);
    }
  });
}

function filterHeaders(
  headers: Record<string, string>,
  strip: boolean
): Record<string, string> {
  if (!strip) {
    return headers;
  }
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_HEADERS.includes(key.toLowerCase())) {
      filtered[key] = value;
    }
  }
  return filtered;
}

function parseBody(body: string | null, contentType: string | null): unknown {
  if (!body) {
    return null;
  }
  if (contentType && contentType.includes('application/json')) {
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }
  return body;
}

export async function record(
  args: RecordingArgs,
  config: RecorderConfig,
  progress: (msg: string) => void
): Promise<RecordingResult> {
  const collectedRequests: RecordedRequest[] = [];
  const pendingResponses = new Map<string, Request>();

  progress('Launching browser...');

  const browser = await chromium.launch({
    headless: config.headless,
  });

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    bypassCSP: true,
  });

  // Disable cache
  const page: Page = await context.newPage();
  await page.route('**/*', (route) => {
    route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } });
  });

  // Authenticate if credentials are provided
  if (args.username && args.password) {
    const loginUrl = args.loginUrl || new URL('/login', args.url).href;
    await authenticate(page, loginUrl, args.username, args.password, progress);
  }

  // Attach network listeners before navigating to target
  progress('Attaching network listeners...');

  page.on('request', (request: Request) => {
    const resourceType = request.resourceType();

    // Skip static assets unless configured to capture them
    if (!config.captureStaticAssets && STATIC_ASSET_TYPES.includes(resourceType)) {
      return;
    }

    // Only capture XHR/Fetch by default
    if (!config.captureStaticAssets && resourceType !== 'xhr' && resourceType !== 'fetch') {
      return;
    }

    const url = request.url();

    // Skip ignored URL patterns
    if (shouldIgnoreUrl(url, config.ignoredUrlPatterns)) {
      return;
    }

    // Skip browser extension and data URLs
    if (url.startsWith('chrome-extension://') || url.startsWith('data:')) {
      return;
    }

    pendingResponses.set(`${request.method()}:${url}`, request);
  });

  page.on('response', async (response: Response) => {
    const request = response.request();
    const key = `${request.method()}:${request.url()}`;

    if (!pendingResponses.has(key)) {
      return;
    }

    pendingResponses.delete(key);

    try {
      const responseHeaders = response.headers();
      const contentType = responseHeaders['content-type'] || null;

      let responseBodyText: string | null = null;
      try {
        responseBodyText = await response.text();
      } catch {
        responseBodyText = null;
      }

      let requestBody: unknown = null;
      try {
        const postData = request.postData();
        const requestContentType = request.headers()['content-type'] || null;
        requestBody = parseBody(postData, requestContentType);
      } catch {
        requestBody = null;
      }

      collectedRequests.push({
        url: request.url(),
        method: request.method(),
        requestHeaders: filterHeaders(request.headers(), config.stripSensitiveHeaders),
        requestBody,
        responseStatus: response.status(),
        responseHeaders: filterHeaders(responseHeaders, config.stripSensitiveHeaders),
        responseBody: parseBody(responseBodyText, contentType),
      });
    } catch {
      // Skip requests that fail to capture
    }
  });

  // Navigate to target URL
  progress(`Navigating to ${args.url}...`);
  await page.goto(args.url, { waitUntil: 'networkidle', timeout: 60000 });

  // Additional dwell time to catch late network calls
  progress('Waiting for remaining network activity...');
  await page.waitForTimeout(config.networkIdleTimeout);

  progress(`Captured ${collectedRequests.length} requests. Closing browser...`);
  await browser.close();

  return {
    recordedAt: new Date().toISOString(),
    targetUrl: args.url,
    requests: collectedRequests,
  };
}

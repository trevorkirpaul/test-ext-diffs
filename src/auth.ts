import { Page } from 'playwright';

const USERNAME_SELECTORS = [
  'input[type="email"]',
  'input[name="username"]',
  'input[name="email"]',
  'input[id="username"]',
  'input[id="email"]',
  'input[autocomplete="username"]',
  'input[autocomplete="email"]',
];

const SUBMIT_SELECTORS = [
  'button[type="submit"]',
  'input[type="submit"]',
  'button:has-text("Log in")',
  'button:has-text("Sign in")',
  'button:has-text("Login")',
  'button:has-text("Submit")',
];

export async function authenticate(
  page: Page,
  loginUrl: string,
  username: string,
  password: string,
  progress: (msg: string) => void
): Promise<void> {
  progress('Navigating to login page...');
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

  progress('Waiting for login form...');
  const passwordField = await page.waitForSelector('input[type="password"]', { timeout: 15000 });
  if (!passwordField) {
    throw new Error('Could not find password field on login page');
  }

  // Find username field
  let usernameField = null;
  for (const selector of USERNAME_SELECTORS) {
    usernameField = await page.$(selector);
    if (usernameField) {
      break;
    }
  }

  if (!usernameField) {
    // Fallback: find the first visible text/email input before the password field
    usernameField = await page.$('input[type="text"]');
  }

  if (!usernameField) {
    throw new Error('Could not find username/email field on login page');
  }

  progress('Filling in credentials...');
  await usernameField.fill(username);
  await passwordField.fill(password);

  // Try clicking a submit button; fall back to pressing Enter
  let submitted = false;
  for (const selector of SUBMIT_SELECTORS) {
    const btn = await page.$(selector);
    if (btn) {
      await btn.click();
      submitted = true;
      break;
    }
  }

  if (!submitted) {
    await page.keyboard.press('Enter');
  }

  progress('Waiting for authentication to complete...');

  // Wait for navigation away from the login page
  const loginUrlOriginPath = new URL(loginUrl).pathname;
  try {
    await page.waitForURL(
      (url) => url.pathname !== loginUrlOriginPath,
      { timeout: 15000 }
    );
  } catch {
    // Check if we're still on the login page (possible redirect loop)
    const currentUrl = page.url();
    if (new URL(currentUrl).pathname === loginUrlOriginPath) {
      throw new Error(
        'Authentication may have failed — still on login page after submission. Check your credentials.'
      );
    }
  }

  progress('Authentication successful.');
}

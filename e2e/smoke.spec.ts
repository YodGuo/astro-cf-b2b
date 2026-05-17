import { test, expect } from '@playwright/test';

test('homepage loads and has title', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/B2B/);
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
});

test('homepage has OG meta tags', async ({ page }) => {
  await page.goto('/');
  const ogTitle = page.locator('meta[property="og:title"]');
  await expect(ogTitle).toHaveAttribute('content');
  const ogImage = page.locator('meta[property="og:image"]');
  await expect(ogImage).toHaveAttribute('content');
});

test('products page loads', async ({ page }) => {
  await page.goto('/products');
  await expect(page.locator('h1')).toBeVisible();
});

test('product detail page loads', async ({ page }) => {
  await page.goto('/products/pump-x100');
  await expect(page.locator('h1')).toBeVisible();
});

test('news page loads', async ({ page }) => {
  await page.goto('/news');
  await expect(page.locator('h1')).toBeVisible();
});

test('news detail page loads', async ({ page }) => {
  await page.goto('/news/iso-2026');
  await expect(page.locator('h1')).toBeVisible();
});

test('faq page loads', async ({ page }) => {
  await page.goto('/faq');
  await expect(page.locator('h1')).toBeVisible();
});

test('about page loads', async ({ page }) => {
  await page.goto('/about');
  await expect(page.locator('h1')).toBeVisible();
});

test('inquiry page loads', async ({ page }) => {
  await page.goto('/inquiry');
  await expect(page.locator('h1')).toBeVisible();
});

test('search page loads', async ({ page }) => {
  await page.goto('/search');
  await expect(page.locator('h1')).toBeVisible();
});

test('account login page loads', async ({ page }) => {
  await page.goto('/account/login');
  await expect(page.locator('h1')).toBeVisible();
});

test('admin login page loads', async ({ page }) => {
  await page.goto('/admin/login');
  await expect(page.locator('h1')).toBeVisible();
});

test('robots.txt is generated', async ({ page }) => {
  const response = await page.goto('/robots.txt');
  expect(response?.status()).toBe(200);
  const text = await response?.text();
  expect(text).toContain('User-agent');
  expect(text).toContain('Disallow: /admin/');
});

test('sitemap is generated', async ({ page }) => {
  const response = await page.goto('/sitemap-index.xml');
  expect(response?.status()).toBe(200);
});
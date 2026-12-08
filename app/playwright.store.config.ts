import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The store screenshots (e2e/store-shots.ts): `npm run store-shots`.
export default defineConfig({
  ...base,
  testMatch: 'store-shots.ts',
  workers: 1,
  timeout: 15 * 60_000,
  use: { ...base.use, trace: 'off', actionTimeout: 20_000 },
});

import { defineConfig, devices } from '@playwright/test'

const windows = process.platform === 'win32'

/**
 * End-to-end tests run against the real stack: Postgres (docker compose), the Spring Boot backend and the Vite dev
 * server. Servers that are already running are reused; otherwise Playwright starts the backend and the frontend.
 * Postgres is not started here: run `docker compose up -d postgres` first.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    // The app always renders English with a 24-hour clock, whatever the browser's language.
    locale: 'en-GB',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${windows ? '.\\mvnw.cmd' : './mvnw'} spring-boot:run`,
      cwd: '../backend',
      url: 'http://localhost:8080/actuator/health',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
})

import { defineConfig } from "@playwright/test";
const baseURL=process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
export default defineConfig({testDir:"./tests/e2e",workers:1,timeout:60000,use:{baseURL,actionTimeout:15000,navigationTimeout:30000,channel:process.env.BROWSER_CHANNEL || undefined,screenshot:"only-on-failure"},webServer:process.env.E2E_BASE_URL?undefined:{command:"pnpm start --hostname 127.0.0.1",url:baseURL,reuseExistingServer:!process.env.CI,timeout:90000}});

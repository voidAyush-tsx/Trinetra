import { loadEnvConfig } from "@next/env";
import { chromium } from "@playwright/test";

async function launch() {
  loadEnvConfig(process.cwd(),true);
  const url=new URL(process.env.APP_ORIGIN ?? "http://127.0.0.1:3000");
  if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname) || !["http:","https:"].includes(url.protocol))
    throw Error("Local demo only");
  const browser=await chromium.launch({headless:false});
  try {
    async function open(name:string,path:string,heading:string) {
      const context=await browser.newContext();
      const page=await context.newPage();
      await page.goto(url.origin+"/demo");
      await page.getByRole("button",{name}).click({timeout:10000});
      await page.waitForURL(url.origin+path);
      await page.getByRole("heading",{name:heading}).waitFor();
      page.on("close",()=>{ if (!browser.contexts().some(c=>c.pages().length)) void browser.close(); });
      return context;
    }
    const [learner,staff]=await Promise.all([
      open("Start new learner run","/learn","Lesson 1 is locked"),
      open("operator-A","/ops","School cases"),
    ]);
    if ((await learner.request.get(url.origin+"/api/ops/queue")).status()!==403 ||
        (await staff.request.get(url.origin+"/api/inbox")).status()!==403) throw Error("Unexpected access");
    console.log("Learner and operator views opened in separate contexts.");
    if (process.argv.includes("--check")) await browser.close();
  } catch (error) {
    await browser.close();
    throw error;
  }
}
launch().catch(()=>{
  console.error("Cannot open demo windows. Check the local fixture server, desktop and Playwright Chromium.");
  process.exitCode=1;
});

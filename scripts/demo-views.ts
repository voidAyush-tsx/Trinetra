import { loadEnvConfig } from "@next/env";
import { chromium } from "@playwright/test";

async function launch() {
  loadEnvConfig(process.cwd(),true);
  const url=new URL(process.env.APP_ORIGIN ?? "http://127.0.0.1:3000");
  if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname) || !["http:","https:"].includes(url.protocol))
    throw Error("Local demo only");
  const browser=await chromium.launch({headless:false});
  try {
    const learner=await browser.newContext();
    const staff=await browser.newContext();
    await Promise.all([[learner,"Start new learner run","/learn"],[staff,"operator-A","/ops"]].map(async pair=>{
      const [context,name,path]=pair as [typeof learner,string,string];
      const page=await context.newPage();
      await page.goto(url.origin+"/demo");
      await page.getByRole("button",{name}).click({timeout:8000});
      await page.waitForURL(url.origin+path);
      page.on("close",()=>{ if (!browser.contexts().some(c=>c.pages().length)) void browser.close(); });
    }));
  } catch (error) {
    await browser.close();
    throw error;
  }
}
launch().catch(()=>{
  console.error("Cannot open demo windows. Check the local fixture server, desktop and Playwright Chromium.");
  process.exitCode=1;
});

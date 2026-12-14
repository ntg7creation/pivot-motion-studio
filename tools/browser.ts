import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
export async function browser() {
  const executablePath =
    process.env.CHROME_PATH ||
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
    ].find(existsSync)
  return chromium.launch({ headless: true, executablePath, args: ['--enable-unsafe-swiftshader'] })
}

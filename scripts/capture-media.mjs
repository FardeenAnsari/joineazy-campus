/**
 * One-command Round 2 verification, CLS audit, screenshot, and GIF recorder.
 * Captures committed README screenshots in docs/media/ and a short optimized GIF
 * (round2-demo.gif, < 6 MB), while checking zero console errors, wrong-role redirects,
 * 360px overflow, and Layout Instability CLS.
 *
 * Usage:
 *   BASE_URL=http://localhost:5174 node scripts/capture-media.mjs
 *   (Requires backend + frontend running and seeded data.)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:5174').replace(/\/$/, '');
const OUT_DIR = path.resolve('docs/media');
const RAW_DIR = path.resolve('docs/media/raw-round2');
const EVIDENCE_DIR = path.resolve('docs/round2/evidence');

const PROF_EMAIL = process.env.DEMO_ADMIN_EMAIL || 'prof.mehta@joineazy.edu';
const PROF_PASS = process.env.DEMO_ADMIN_PASS || 'CampusAdmin!26';
const STUDENT_EMAIL = process.env.DEMO_STUDENT_EMAIL || 'aarav.sharma@joineazy.edu';
const STUDENT_PASS = process.env.DEMO_STUDENT_PASS || 'StudentPass!26';

// Deterministic seeded IDs matching backend/src/db/seed.ts
const CS401 = '40000000-0000-4000-8000-000000000001';
const ASGN_SYSTEM = '30000000-0000-4000-8000-000000000001'; // Individual (acknowledged by Aarav)
const ASGN_USABILITY = '30000000-0000-4000-8000-000000000015'; // Group (Canvas Crew, Aarav waiting for Priya!)
const ASGN_TX = '30000000-0000-4000-8000-000000000013'; // CS408 group (Query Craft, acknowledged by Aarav!)

async function installClsObserver(page) {
  await page.addInitScript(() => {
    window.__cls = 0;
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (!e.hadRecentInput) window.__cls += e.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Ignore unsupported browsers.
    }
  });
}

async function waitSettle(page, ms = 650) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

async function loginViaUi(page, email, password) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');
  await waitSettle(page, 900);
  // Let or dismiss the transient welcome toast so clean card screenshots aren't covered.
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    document.querySelectorAll('[data-sonner-toast]').forEach((el) => el.remove());
  });
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(RAW_DIR, { recursive: true });
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const checks = {};

  try {
    // --- Desktop verification + screenshots + short GIF recording ---
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    await installClsObserver(page);

    // 1. Login screen + inline validation check
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
    await waitSettle(page, 900);
    await page.screenshot({ path: path.join(OUT_DIR, 'login.png') });
    checks.loginCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    // Verify inline validation on blur
    await page.fill('#email', 'not-an-email');
    await page.locator('#email').blur();
    await page.waitForTimeout(150);
    checks.inlineEmailError = await page.getByText('Enter a valid email address.').isVisible();

    // 2. Sign in as student (Aarav)
    await loginViaUi(page, STUDENT_EMAIL, STUDENT_PASS);
    checks.studentRedirect = new URL(page.url()).pathname;
    await page.screenshot({ path: path.join(OUT_DIR, 'student-dashboard.png') });
    checks.studentDashboardCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    // Wrong-role route guard check: student visiting /professor -> /student
    await page.goto(`${BASE_URL}/professor`, { waitUntil: 'load' });
    await waitSettle(page, 600);
    checks.studentWrongRoleRedirect = new URL(page.url()).pathname;

    // 3. Individual assignment page (CS401)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_SYSTEM}`, { waitUntil: 'load' });
    await waitSettle(page, 700);
    await page.screenshot({ path: path.join(OUT_DIR, 'assignment-individual.png') });

    // 4. Group assignment waiting state (CS412 Canvas Crew: Priya is leader, Aarav waits!)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_USABILITY}`, { waitUntil: 'load' });
    await waitSettle(page, 700);
    await page.screenshot({ path: path.join(OUT_DIR, 'assignment-group-waiting.png') });
    checks.waitingStateVisible = await page.getByText(/Waiting for Priya Nair to acknowledge/i).isVisible();

    // 5. Group assignment acknowledged relay view (CS408 Query Craft: Aarav acknowledged!)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_TX}`, { waitUntil: 'load' });
    await waitSettle(page, 850);
    await page.screenshot({ path: path.join(OUT_DIR, 'assignment-group-relay.png') });
    checks.groupAckVisible = await page.getByText(/Group submission acknowledged/i).isVisible();

    // 6. Course detail with inline group roster
    await page.goto(`${BASE_URL}/student/courses/${CS401}`, { waitUntil: 'load' });
    await waitSettle(page, 700);
    await page.screenshot({ path: path.join(OUT_DIR, 'student-course.png') });

    // Sign out & sign in as professor
    await page.evaluate(() => localStorage.clear());
    await loginViaUi(page, PROF_EMAIL, PROF_PASS);
    checks.professorRedirect = new URL(page.url()).pathname;
    await page.screenshot({ path: path.join(OUT_DIR, 'professor-dashboard.png') });

    // Wrong-role route guard check: professor visiting /student -> /professor
    await page.goto(`${BASE_URL}/student`, { waitUntil: 'load' });
    await waitSettle(page, 600);
    checks.professorWrongRoleRedirect = new URL(page.url()).pathname;

    // 7. Professor course tracking with status filter chips
    await page.goto(`${BASE_URL}/professor/courses/${CS401}?tab=tracking`, { waitUntil: 'load' });
    await waitSettle(page, 800);
    await page.screenshot({ path: path.join(OUT_DIR, 'professor-tracking.png') });
    checks.professorTrackingCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    const videoPath = await page.video()?.path();
    await context.close();

    // Convert recorded walkthrough to a short compact GIF (< 6 MB) using ffmpeg palettegen.
    if (videoPath) {
      const palette = path.join(RAW_DIR, 'palette.png');
      const gifPath = path.join(OUT_DIR, 'round2-demo.gif');
      execFileSync('ffmpeg', [
        '-y', '-t', '14', '-i', videoPath,
        '-vf', 'fps=7,scale=840:-1:flags=lanczos,palettegen=max_colors=96',
        palette,
      ], { stdio: 'ignore' });
      execFileSync('ffmpeg', [
        '-y', '-t', '14', '-i', videoPath, '-i', palette,
        '-lavfi', 'fps=7,scale=840:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4',
        gifPath,
      ], { stdio: 'ignore' });
      const stat = await fs.stat(gifPath);
      checks.gifBytes = stat.size;
    }

    // --- Mobile 360px overflow + layout check ---
    const mobileCtx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      isMobile: true,
      hasTouch: true,
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    await installClsObserver(mPage);

    await loginViaUi(mPage, STUDENT_EMAIL, STUDENT_PASS);
    await mPage.screenshot({ path: path.join(OUT_DIR, 'student-dashboard-mobile.png') });
    checks.mobile360Overflow = await mPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    checks.mobile360Cls = await mPage.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    await mPage.goto(`${BASE_URL}/student/assignments/${ASGN_USABILITY}`, { waitUntil: 'load' });
    await waitSettle(mPage, 600);
    checks.mobileAssignmentOverflow = await mPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    await mobileCtx.close();

    // --- Reduced-motion sanity check ---
    const rmCtx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      reducedMotion: 'reduce',
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
    await waitSettle(rmPage, 400);
    checks.reducedMotionActive = await rmPage.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    await rmCtx.close();
  } finally {
    await browser.close();
  }

  const report = {
    baseUrl: BASE_URL,
    timestamp: new Date().toISOString(),
    checks,
    consoleErrorCount: consoleErrors.length,
    consoleErrors,
  };
  await fs.writeFile(path.join(EVIDENCE_DIR, 'browser-audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  if (consoleErrors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

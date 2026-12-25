/**
 * One-command Round 2 verification, CLS audit, screenshot, GIF, and demo MP4 recorder.
 * Captures README screenshots and round2-demo.gif in assets/screenshots/ (NOT docs/),
 * writes diagnostic reports/raw videos to gitignored docs/, and checks zero console errors,
 * wrong-role redirects, 360px overflow, DiceBear avatar loading, and Layout Instability CLS.
 *
 * Usage:
 *   BASE_URL=http://localhost:5174 node scripts/capture-media.mjs
 *   BASE_URL=http://localhost:5174 node scripts/capture-media.mjs --record-demos
 *   (Requires backend + frontend running and seeded data.)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:5174').replace(/\/$/, '');
const OUT_DIR = path.resolve(process.env.OUT_DIR || 'assets/screenshots');
const DEMO_DIR = path.resolve('frontend/public/demo');
const RAW_DIR = path.resolve('docs/media/raw-round2');
const EVIDENCE_DIR = path.resolve('docs/round2/evidence');
const RECORD_DEMOS =
  process.argv.includes('--record-demos') || process.env.RECORD_DEMOS === 'true';

const PROF_EMAIL = process.env.DEMO_ADMIN_EMAIL || 'prof.mehta@joineazy.edu';
const PROF_PASS = process.env.DEMO_ADMIN_PASS || 'CampusAdmin!26';
const STUDENT_EMAIL = process.env.DEMO_STUDENT_EMAIL || 'aarav.sharma@joineazy.edu';
const STUDENT_PASS = process.env.DEMO_STUDENT_PASS || 'StudentPass!26';

// Deterministic seeded IDs matching backend/src/db/seed.ts
const CS401 = '40000000-0000-4000-8000-000000000001';
const ASGN_SYSTEM = '30000000-0000-4000-8000-000000000001'; // Individual (acknowledged by Aarav)
const ASGN_USABILITY = '30000000-0000-4000-8000-000000000015'; // Group (Canvas Crew, Aarav waiting for Priya)
const ASGN_TX = '30000000-0000-4000-8000-000000000013'; // CS408 group (Query Craft, acknowledged by Aarav)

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

async function waitForDiceBear(page, timeoutMs = 4000) {
  await page
    .waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll('img[src*="api.dicebear.com"]')).filter(
          (img) => img.offsetParent !== null
        );
        if (imgs.length === 0) return true;
        return imgs.every((img) => img.complete && img.naturalWidth > 0);
      },
      null,
      { timeout: timeoutMs }
    )
    .catch(() => {});
}

async function waitSettle(page, ms = 650) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await waitForDiceBear(page);
  await page.waitForTimeout(ms);
}

async function dismissToasts(page) {
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    document.querySelectorAll('[data-sonner-toast]').forEach((el) => el.remove());
  });
}

async function loginViaUi(page, email, password, keepToasts = false) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10000 }).catch(() => {});
  await waitSettle(page, 700);
  if (!keepToasts) await dismissToasts(page);
}

async function countLoadedAvatars(page) {
  return page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img[src*="api.dicebear.com"]'));
    return {
      total: imgs.length,
      loaded: imgs.filter((img) => img.complete && img.naturalWidth > 0).length,
    };
  });
}

async function encodeGif(videoPath, gifPath, startSec = 0) {
  const palette = path.join(RAW_DIR, 'palette.png');
  const trimArgs = startSec > 0 ? ['-ss', startSec.toFixed(2)] : [];
  // Speed up slightly so login -> student -> group -> professor fits inside ~12s cleanly.
  const vf = 'setpts=0.58*PTS,fps=7,scale=800:-1:flags=lanczos';
  execFileSync(
    'ffmpeg',
    ['-y', ...trimArgs, '-i', videoPath, '-vf', `${vf},palettegen=max_colors=80`, palette],
    { stdio: 'ignore' }
  );
  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...trimArgs,
      '-i',
      videoPath,
      '-i',
      palette,
      '-lavfi',
      `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4`,
      gifPath,
    ],
    { stdio: 'ignore' }
  );
  return (await fs.stat(gifPath)).size;
}

async function encodeMp4(videoPath, mp4Path, { startSec = 0, crf = 28 } = {}) {
  const trimArgs = startSec > 0 ? ['-ss', startSec.toFixed(2)] : [];
  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...trimArgs,
      '-i',
      videoPath,
      '-c:v',
      'libx264',
      '-crf',
      String(crf),
      '-preset',
      'medium',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-an',
      mp4Path,
    ],
    { stdio: 'ignore' }
  );
  return (await fs.stat(mp4Path)).size;
}

async function recordCleanDesktopDemo(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
  });
  const startedAt = Date.now();
  const page = await context.newPage();

  // First rendered frame on /login becomes our clean start offset.
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
  await waitSettle(page, 600);
  const startSec = Math.max(0, (Date.now() - startedAt - 500) / 1000);
  await page.waitForTimeout(1100);

  // Student flow
  await page.fill('#email', STUDENT_EMAIL);
  await page.fill('#password', STUDENT_PASS);
  await page.waitForTimeout(300);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/student', { timeout: 10000 });
  await waitSettle(page, 1200);
  await dismissToasts(page);
  await page.evaluate(() => window.scrollTo({ top: 320, behavior: 'smooth' }));
  await page.waitForTimeout(1000);

  // Course detail + group constellation
  await page.goto(`${BASE_URL}/student/courses/${CS401}`, { waitUntil: 'load' });
  await waitSettle(page, 1100);
  await page.evaluate(() => window.scrollTo({ top: 360, behavior: 'smooth' }));
  await page.waitForTimeout(900);

  // Individual assignment
  await page.goto(`${BASE_URL}/student/assignments/${ASGN_SYSTEM}`, { waitUntil: 'load' });
  await waitSettle(page, 1100);

  // Group assignment waiting for leader (Canvas Crew -> Priya)
  await page.goto(`${BASE_URL}/student/assignments/${ASGN_USABILITY}`, { waitUntil: 'load' });
  await waitSettle(page, 1300);

  // Group assignment acknowledged relay (Query Craft -> Aarav)
  await page.goto(`${BASE_URL}/student/assignments/${ASGN_TX}`, { waitUntil: 'load' });
  await waitSettle(page, 1500);

  // Professor dashboard + tracking filter + overview chart
  await page.evaluate(() => localStorage.clear());
  await loginViaUi(page, PROF_EMAIL, PROF_PASS);
  await waitSettle(page, 1200);

  await page.goto(`${BASE_URL}/professor/courses/${CS401}?tab=tracking`, { waitUntil: 'load' });
  await waitSettle(page, 1200);
  const ackChip = page.getByRole('button', { name: /acknowledged/i }).first();
  if (await ackChip.isVisible().catch(() => false)) {
    await ackChip.click();
    await page.waitForTimeout(950);
  }

  await page.goto(`${BASE_URL}/professor/overview`, { waitUntil: 'load' });
  await waitSettle(page, 1500);

  const videoPath = await page.video()?.path();
  await context.close();
  return { videoPath, startSec };
}

async function recordCleanMobileDemo(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir: RAW_DIR, size: { width: 390, height: 844 } },
  });
  const startedAt = Date.now();
  const page = await context.newPage();

  await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
  await waitSettle(page, 600);
  const startSec = Math.max(0, (Date.now() - startedAt - 500) / 1000);
  await page.waitForTimeout(1000);

  await page.fill('#email', STUDENT_EMAIL);
  await page.fill('#password', STUDENT_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/student', { timeout: 10000 });
  await waitSettle(page, 1100);
  await dismissToasts(page);
  await page.evaluate(() => window.scrollTo({ top: 380, behavior: 'smooth' }));
  await page.waitForTimeout(1100);

  await page.goto(`${BASE_URL}/student/courses/${CS401}`, { waitUntil: 'load' });
  await waitSettle(page, 1000);
  await page.evaluate(() => window.scrollTo({ top: 420, behavior: 'smooth' }));
  await page.waitForTimeout(1000);

  await page.goto(`${BASE_URL}/student/assignments/${ASGN_TX}`, { waitUntil: 'load' });
  await waitSettle(page, 1200);
  await page.evaluate(() => window.scrollTo({ top: 280, behavior: 'smooth' }));
  await page.waitForTimeout(1100);

  const videoPath = await page.video()?.path();
  await context.close();
  return { videoPath, startSec };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(RAW_DIR, { recursive: true });
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  if (RECORD_DEMOS) await fs.mkdir(DEMO_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const checks = {};

  try {
    // --- Desktop verification + screenshots ---
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      ...(RECORD_DEMOS ? {} : { recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } } }),
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    await installClsObserver(page);

    // 1. Login screen + inline validation check
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'load' });
    await waitSettle(page, 850);
    await page.screenshot({ path: path.join(OUT_DIR, 'login.png') });
    checks.loginCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    await page.fill('#email', 'not-an-email');
    await page.locator('#email').blur();
    await page.waitForTimeout(150);
    checks.inlineEmailError = await page.getByText('Enter a valid email address.').isVisible();

    // 2. Sign in as student (Aarav)
    await loginViaUi(page, STUDENT_EMAIL, STUDENT_PASS);
    checks.studentRedirect = new URL(page.url()).pathname;
    checks.studentAvatars = await countLoadedAvatars(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'student-dashboard.png') });
    checks.studentDashboardCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    // Wrong-role route guard check: student visiting /professor -> /student
    await page.goto(`${BASE_URL}/professor`, { waitUntil: 'load' });
    await waitSettle(page, 500);
    checks.studentWrongRoleRedirect = new URL(page.url()).pathname;

    // 3. Individual assignment page (CS401)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_SYSTEM}`, { waitUntil: 'load' });
    await waitSettle(page, 650);
    await page.screenshot({ path: path.join(OUT_DIR, 'assignment-individual.png') });

    // 4. Group assignment waiting state (CS412 Canvas Crew: Priya is leader, Aarav waits)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_USABILITY}`, { waitUntil: 'load' });
    await waitSettle(page, 700);
    checks.waitingAvatars = await countLoadedAvatars(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'assignment-group-waiting.png') });
    checks.waitingStateVisible = await page.getByText(/Waiting for Priya Nair to acknowledge/i).isVisible();

    // 5. Group assignment acknowledged relay view (CS408 Query Craft: Aarav acknowledged)
    await page.goto(`${BASE_URL}/student/assignments/${ASGN_TX}`, { waitUntil: 'load' });
    await waitSettle(page, 850);
    checks.relayAvatars = await countLoadedAvatars(page);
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
    checks.professorAvatars = await countLoadedAvatars(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'professor-dashboard.png') });

    // Wrong-role route guard check: professor visiting /student -> /professor
    await page.goto(`${BASE_URL}/student`, { waitUntil: 'load' });
    await waitSettle(page, 500);
    checks.professorWrongRoleRedirect = new URL(page.url()).pathname;

    // 7. Professor course tracking with status filter chips
    await page.goto(`${BASE_URL}/professor/courses/${CS401}?tab=tracking`, { waitUntil: 'load' });
    await waitSettle(page, 800);
    await page.screenshot({ path: path.join(OUT_DIR, 'professor-tracking.png') });
    checks.professorTrackingCls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));

    const quickVideoPath = RECORD_DEMOS ? null : await page.video()?.path();
    await context.close();

    // --- Record clean paced MP4 demos + README GIF ---
    if (RECORD_DEMOS) {
      const desktop = await recordCleanDesktopDemo(browser);
      if (desktop.videoPath) {
        checks.desktopMp4Bytes = await encodeMp4(
          desktop.videoPath,
          path.join(DEMO_DIR, 'demo.mp4'),
          { startSec: desktop.startSec, crf: 28 }
        );
        checks.gifBytes = await encodeGif(
          desktop.videoPath,
          path.join(OUT_DIR, 'round2-demo.gif'),
          desktop.startSec
        );
      }

      const mobile = await recordCleanMobileDemo(browser);
      if (mobile.videoPath) {
        checks.mobileMp4Bytes = await encodeMp4(
          mobile.videoPath,
          path.join(DEMO_DIR, 'demo-mobile.mp4'),
          { startSec: mobile.startSec, crf: 29 }
        );
      }
    } else if (quickVideoPath) {
      checks.gifBytes = await encodeGif(quickVideoPath, path.join(OUT_DIR, 'round2-demo.gif'));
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
    outDir: OUT_DIR,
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

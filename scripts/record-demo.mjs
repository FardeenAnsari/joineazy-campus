/**
 * Scripted Playwright demo recorder for Joineazy Campus.
 *
 * Flows:
 *   1. Desktop (1280x720) -> docs/media/demo.mp4 & docs/media/demo.gif (< 10 MB)
 *      Student logs in, completes two-step verification, views updated progress,
 *      then professor logs in, opens submissions tracking, overview chart, and popup.
 *   2. Mobile (390x844) -> docs/media/demo-mobile.mp4
 *      Student completes the same two-step submission flow on a mobile viewport.
 *
 * Raw .webm captures are stored in docs/media/raw/ (gitignored).
 * Requires the local frontend (http://localhost:5174) and backend API to be running,
 * plus ffmpeg on PATH and Google Chrome (or Playwright Chromium).
 *
 * Optional env overrides:
 *   DEMO_BASE_URL, DEMO_STUDENT_EMAIL, DEMO_STUDENT_PASS,
 *   DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASS, DEMO_USE_BUNDLED_CHROMIUM=1
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MEDIA_DIR = path.join(ROOT, 'docs', 'media');
const RAW_DIR = path.join(MEDIA_DIR, 'raw');

const BASE_URL = (process.env.DEMO_BASE_URL || 'http://localhost:5174').replace(/\/$/, '');
const STUDENT_EMAIL = process.env.DEMO_STUDENT_EMAIL || 'kabir.das@joineazy.edu';
const STUDENT_PASS = process.env.DEMO_STUDENT_PASS || 'StudentPass!26';
const ADMIN_EMAIL = process.env.DEMO_ADMIN_EMAIL || 'prof.mehta@joineazy.edu';
const ADMIN_PASS = process.env.DEMO_ADMIN_PASS || 'CampusAdmin!26';

// Injected once per context so the pointer and amber click ripple stay visible across routes.
function installCursorOverlay() {
  const STYLE_ID = '__demo_cursor_style__';
  const CURSOR_ID = '__demo_cursor__';

  function ensureElements() {
    if (!document.head || !document.body) return null;

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = `
        #${CURSOR_ID} {
          position: fixed;
          top: 0;
          left: 0;
          width: 24px;
          height: 24px;
          pointer-events: none;
          z-index: 2147483647;
          transform: translate3d(-100px, -100px, 0);
          transition: transform 40ms linear;
          filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
        }
        .__demo_ripple__ {
          position: fixed;
          width: 34px;
          height: 34px;
          border-radius: 9999px;
          border: 2.5px solid #E58A3C;
          background: rgba(229, 138, 60, 0.22);
          pointer-events: none;
          z-index: 2147483646;
          transform: translate(-50%, -50%) scale(0.35);
          opacity: 0.95;
          animation: __demo_ripple_anim__ 520ms cubic-bezier(0.23, 1, 0.32, 1) forwards;
        }
        @keyframes __demo_ripple_anim__ {
          to {
            transform: translate(-50%, -50%) scale(1.65);
            opacity: 0;
          }
        }
      `;
      document.head.appendChild(style);
    }

    let cursor = document.getElementById(CURSOR_ID);
    if (!cursor) {
      cursor = document.createElement('div');
      cursor.id = CURSOR_ID;
      cursor.innerHTML =
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none">' +
        '<path d="M5 3L19 12L12.5 13.5L9.5 20L5 3Z" fill="#0C1110" stroke="#F3F5F2" stroke-width="1.6" stroke-linejoin="round"/>' +
        '</svg>';
      document.body.appendChild(cursor);
    }
    return cursor;
  }

  function moveCursor(x, y) {
    const cursor = ensureElements();
    if (cursor) {
      cursor.style.transform = `translate3d(${x - 4}px, ${y - 3}px, 0)`;
    }
  }

  function spawnRipple(x, y) {
    ensureElements();
    const ring = document.createElement('div');
    ring.className = '__demo_ripple__';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    document.body.appendChild(ring);
    window.setTimeout(() => ring.remove(), 560);
  }

  document.addEventListener('pointermove', (e) => moveCursor(e.clientX, e.clientY), true);
  document.addEventListener('pointerdown', (e) => {
    moveCursor(e.clientX, e.clientY);
    spawnRipple(e.clientX, e.clientY);
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ensureElements());
  } else {
    ensureElements();
  }
}

const pause = (page, ms) => page.waitForTimeout(ms);

/** Smoothly move the visible pointer to an element's center and click it. */
async function glideClick(page, locator, { steps = 14, dwellBefore = 110, dwellAfter = 280 } = {}) {
  await locator.waitFor({ state: 'visible', timeout: 10_000 });
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element has no bounding box to click.');
  const tx = box.x + box.width / 2;
  const ty = box.y + box.height / 2;
  await page.mouse.move(tx, ty, { steps });
  await pause(page, dwellBefore);
  await page.mouse.click(tx, ty);
  await pause(page, dwellAfter);
}

/** Smoothly click an input and type text at human reading speed. */
async function glideType(page, locator, text, { delay = 28 } = {}) {
  await glideClick(page, locator, { dwellBefore: 80, dwellAfter: 120 });
  await locator.fill('');
  await locator.pressSequentially(text, { delay });
  await pause(page, 180);
}

/** Return the first assignment card with a pending submit button (prefers preferredTitle). */
async function findPendingSubmitButton(page, preferredTitle) {
  if (preferredTitle) {
    const preferredCard = page.locator('article').filter({ hasText: preferredTitle }).first();
    if ((await preferredCard.count()) > 0) {
      const btn = preferredCard.getByRole('button', { name: /Submit check|Complete Step 2/i }).first();
      if ((await btn.count()) > 0) return { title: preferredTitle, button: btn };
    }
  }

  const anyBtn = page.getByRole('button', { name: /Submit check|Complete Step 2/i }).first();
  if ((await anyBtn.count()) === 0) {
    throw new Error(
      `No pending assignment found for ${STUDENT_EMAIL}. Override DEMO_STUDENT_EMAIL or reset a submission row before recording.`
    );
  }
  const article = page.locator('article').filter({ has: anyBtn }).first();
  const heading = (await article.locator('h2').first().innerText()).trim();
  return { title: heading, button: anyBtn };
}

/** Shared student flow: log in, open pending assignment, complete two-step verification. */
async function runStudentSubmissionFlow(page, { preferredTitle, noteText, isMobile }) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await pause(page, isMobile ? 1000 : 1200);

  await glideType(page, page.locator('#email'), STUDENT_EMAIL, { delay: 22 });
  await glideType(page, page.locator('#password'), STUDENT_PASS, { delay: 22 });
  await glideClick(page, page.getByRole('button', { name: 'Sign in' }), { dwellAfter: 700 });

  await page.waitForURL('**/assignments', { timeout: 10_000 });
  await page.locator('article').first().waitFor({ state: 'visible', timeout: 10_000 });
  await pause(page, isMobile ? 1200 : 1000);

  const { title, button } = await findPendingSubmitButton(page, preferredTitle);
  const label = (await button.innerText()).trim();
  await glideClick(page, button, { dwellAfter: 750 });

  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible', timeout: 10_000 });

  // Step 1 ("Yes, I have submitted") when starting from a pending assignment.
  if (/Submit check/i.test(label)) {
    await pause(page, isMobile ? 1100 : 900);
    await glideClick(page, dialog.getByRole('button', { name: /Yes, I have submitted/i }), {
      dwellAfter: 850,
    });
  }

  // Step 2: optional note + explicit confirmation checkbox + final confirm.
  await glideType(page, dialog.locator('#submission-note'), noteText, { delay: 20 });
  await glideClick(page, dialog.locator('input[type="checkbox"]'), { dwellAfter: 350 });
  await glideClick(page, dialog.getByRole('button', { name: /Confirm submission/i }), {
    dwellAfter: 1100,
  });

  await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
  // Scroll back up to show the updated dark spruce progress summary & toast.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await pause(page, isMobile ? 2200 : 1400);
  return title;
}

async function launchBrowser() {
  const useBundled = process.env.DEMO_USE_BUNDLED_CHROMIUM === '1';
  if (!useBundled) {
    try {
      return await chromium.launch({ channel: 'chrome', headless: true });
    } catch {
      console.log('[demo] System Chrome unavailable; falling back to bundled Chromium.');
    }
  }
  return chromium.launch({ headless: true });
}

async function recordDesktopFlow(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
  });
  await context.addInitScript(installCursorOverlay);
  const page = await context.newPage();

  console.log('[demo] Recording Flow 1 (desktop 1280x720)...');
  const confirmedTitle = await runStudentSubmissionFlow(page, {
    preferredTitle: 'Mid-Term Prototype Peer Critique',
    noteText: 'Uploaded annotated walkthrough deck to OneDrive.',
    isMobile: false,
  });
  console.log(`[demo]   Student confirmed: ${confirmedTitle}`);

  // Sign out and switch to professor account.
  await glideClick(page, page.getByRole('button', { name: 'Sign out' }), { dwellAfter: 650 });
  await page.waitForURL('**/login', { timeout: 10_000 });

  await glideClick(page, page.getByRole('button', { name: /Professor/i }), { dwellAfter: 350 });
  await glideClick(page, page.getByRole('button', { name: 'Sign in' }), { dwellAfter: 1000 });
  await page.waitForURL('**/admin', { timeout: 10_000 });

  // Pause on overview chart so viewers can read the KPI panel and stacked bars.
  await page.locator('h1', { hasText: 'Faculty overview' }).waitFor({ state: 'visible' });
  await pause(page, 1800);

  // Visit submissions tracking table.
  await glideClick(page, page.getByRole('link', { name: 'Submissions' }), { dwellAfter: 1200 });
  await page.locator('table').waitFor({ state: 'visible', timeout: 10_000 });
  await pause(page, 1500);

  // Return to overview chart briefly so the video ends on the visual dashboard summary.
  await glideClick(page, page.getByRole('link', { name: 'Overview' }), { dwellAfter: 1200 });
  await page.locator('.recharts-wrapper').first().waitFor({ state: 'visible', timeout: 10_000 });
  await pause(page, 1800);

  const video = page.video();
  await context.close();
  const rawPath = await video.path();
  const targetRaw = path.join(RAW_DIR, 'desktop.webm');
  await fs.rename(rawPath, targetRaw);
  return targetRaw;
}

async function recordMobileFlow(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir: RAW_DIR, size: { width: 390, height: 844 } },
  });
  await context.addInitScript(installCursorOverlay);
  const page = await context.newPage();

  console.log('[demo] Recording Flow 2 (mobile 390x844)...');
  const confirmedTitle = await runStudentSubmissionFlow(page, {
    preferredTitle: 'Distributed Systems Architecture Dossier',
    noteText: 'Final architecture PDF uploaded via OneDrive.',
    isMobile: true,
  });
  console.log(`[demo]   Mobile student confirmed: ${confirmedTitle}`);

  const video = page.video();
  await context.close();
  const rawPath = await video.path();
  const targetRaw = path.join(RAW_DIR, 'mobile.webm');
  await fs.rename(rawPath, targetRaw);
  return targetRaw;
}

async function runFfmpeg(args) {
  await execFileAsync('ffmpeg', ['-y', ...args], { maxBuffer: 10 * 1024 * 1024 });
}

async function convertMedia(desktopWebm, mobileWebm) {
  const demoMp4 = path.join(MEDIA_DIR, 'demo.mp4');
  const demoGif = path.join(MEDIA_DIR, 'demo.gif');
  const mobileMp4 = path.join(MEDIA_DIR, 'demo-mobile.mp4');
  const palettePath = path.join(RAW_DIR, 'palette.png');

  console.log('[demo] Converting desktop.webm -> docs/media/demo.mp4...');
  await runFfmpeg([
    '-i', desktopWebm,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '22',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-an',
    demoMp4,
  ]);

  console.log('[demo] Converting desktop.webm -> docs/media/demo.gif (< 10 MB)...');
  await runFfmpeg([
    '-i', desktopWebm,
    '-vf', 'fps=10,scale=900:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff',
    palettePath,
  ]);
  await runFfmpeg([
    '-i', desktopWebm,
    '-i', palettePath,
    '-lavfi', 'fps=10,scale=900:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3',
    demoGif,
  ]);

  // If the GIF ever exceeds 9.5 MB, re-encode at lower fps/width automatically.
  const gifStat = await fs.stat(demoGif);
  if (gifStat.size > 9.5 * 1024 * 1024) {
    console.log('[demo] GIF exceeded 9.5 MB; re-encoding compact variant...');
    await runFfmpeg([
      '-i', desktopWebm,
      '-vf', 'fps=8,scale=720:-1:flags=lanczos,palettegen=max_colors=96:stats_mode=diff',
      palettePath,
    ]);
    await runFfmpeg([
      '-i', desktopWebm,
      '-i', palettePath,
      '-lavfi', 'fps=8,scale=720:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4',
      demoGif,
    ]);
  }

  console.log('[demo] Converting mobile.webm -> docs/media/demo-mobile.mp4...');
  await runFfmpeg([
    '-i', mobileWebm,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '22',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-an',
    mobileMp4,
  ]);

  return { demoMp4, demoGif, mobileMp4 };
}

async function probeFile(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,width,height,duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const stat = await fs.stat(filePath);
  const [codec, width, height, duration] = stdout.trim().split('\n');
  return {
    file: path.relative(ROOT, filePath),
    sizeMB: (stat.size / (1024 * 1024)).toFixed(2),
    codec,
    width,
    height,
    duration: duration ? `${Number(duration).toFixed(1)}s` : 'n/a',
  };
}

async function main() {
  // Fail fast if ffmpeg or the local web app is unavailable.
  await execFileAsync('ffmpeg', ['-version']);
  const res = await fetch(`${BASE_URL}/login`).catch(() => null);
  if (!res || !res.ok) {
    throw new Error(`Frontend is not reachable at ${BASE_URL}/login. Start backend and frontend dev servers first.`);
  }

  await fs.rm(RAW_DIR, { recursive: true, force: true });
  await fs.mkdir(RAW_DIR, { recursive: true });

  const browser = await launchBrowser();
  let desktopWebm = '';
  let mobileWebm = '';
  try {
    desktopWebm = await recordDesktopFlow(browser);
    mobileWebm = await recordMobileFlow(browser);
  } finally {
    await browser.close();
  }

  const outputs = await convertMedia(desktopWebm, mobileWebm);
  const summary = await Promise.all([
    probeFile(outputs.demoMp4),
    probeFile(outputs.demoGif),
    probeFile(outputs.mobileMp4),
  ]);

  console.log('\n[demo] Generated media:');
  for (const item of summary) {
    console.log(`  - ${item.file} | ${item.width}x${item.height} | ${item.duration} | ${item.codec} | ${item.sizeMB} MB`);
  }
}

main().catch((err) => {
  console.error('[demo] Failed:', err.message);
  process.exitCode = 1;
});

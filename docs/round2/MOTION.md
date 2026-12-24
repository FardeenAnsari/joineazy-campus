# Motion System & Opportunities (Round 2)

Built strictly on CSS transitions/keyframes, SVG `stroke-dashoffset`, the View Transitions API, `@property`, and already-installed `motion` (`^14.2.0`). **Zero new animation dependencies.**

## `/find-animation-opportunities` Sweep (Phase 0)

### Stack & motion baseline
- Existing tokens in `frontend/src/styles/tokens.css`: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--dur-press: 110ms`, `--dur-micro: 160ms`, `--dur-short: 220ms`, `--dur-panel: 300ms`.
- Already installed: `motion` (`^14.2.0`), `@number-flow/react` (`^0.5.10`), `@animate-ui/react` (`TopographyBackground`).
- Product personality: restrained architectural campus portal (Deep Spruce + Signal Amber + topographic contours). Daily tool — favor clarity and stillness over spectacle.

### Opportunities Table (6 signature moments — hard cap reached)

| # | Moment | Location | Today | Purpose | Frequency | Recipe (exact values) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Terrain progress on course cards** | `CourseCard.tsx` / `TerrainTile.tsx` | Static flat cards (new page) | State indication | Occasional / browsing | Deterministic contour SVG from `course.id` hash; rings draw via `stroke-dashoffset` (`transition: stroke-dashoffset 480ms var(--ease-out)`), summit marker fades in at `100%` (`opacity` + `scale(0.85 → 1)`). Hover/focus (gated by `@media (hover: hover) and (pointer: fine)`) slowly translates one `<g>` (`transform: translate3d(4px, -3px, 0)`, `transition: transform 900ms var(--ease-out)`), paused offscreen. |
| 2 | **Card-to-page unfold** | `CourseCard.tsx`, `StudentCoursePage.tsx`, `StudentAssignmentPage.tsx` | Hard route swaps | Spatial consistency | Occasional | View Transitions API helper `navigateWithTransition` with per-item `view-transition-name: course-${id}` / `asgn-${id}` on card header → page header. CSS `::view-transition-old/new` duration `240ms`, `cubic-bezier(0.23, 1, 0.32, 1)`. Fallback when unsupported or reduced-motion: `opacity` + `translateY(8px → 0)`, `180ms`. |
| 3 | **Relay ripple for group acknowledgement** | `GroupAckRelay.tsx` | Static member row | State indication + Feedback | Rare / high-emotion | On leader ack (or member's 10 s visibility-aware ETag poll receiving the update): ring pulses from leader avatar (`scale(0.8 → 1.6)`, `opacity: 0.9 → 0`, `420ms var(--ease-out)`), staggered `70ms` per member check along the row (`opacity` + `scale(0.7 → 1)`), then bar fills in one `scaleX` transition (`320ms var(--ease-out)`). Announces via `aria-live="polite"`. |
| 4 | **Ink-stamp completion** | `InkStamp.tsx` | Instant badge swap | Delight + Feedback (Rare) | Rare | SVG check path `stroke-dashoffset` `1 → 0` over `280ms var(--ease-out)`, followed by single ring overshoot `scale(0.9 → 1.04 → 1)` over `240ms`. Guarded `navigator.vibrate?.(12)`. Success toast fires *after* stamp settles (~`320ms`). |
| 5 | **Deadline horizon** | `DeadlineHorizon.tsx` | Plain text badge | State indication | Occasional | Thin track with `scaleX` elapsed fill and positioned now-marker (`transform: translateX(...)`). Text + icon always communicate status. Only when `0 < remaining <= 24h`, adds a slow opacity breath (`2.4s ease-in-out infinite`, `opacity: 0.55 → 1 → 0.55`). Relative label refreshes once per minute (no per-second timer). |
| 6 | **Living auth screen** | `AuthPage.tsx` | Static speed on `TopographyBackground` | Feedback + State indication | Rare (login) | Pending request speeds up contour drift (`speed: 0.2 → 0.72`) as the loader; valid field draws a `scaleX(0 → 1)` emerald underline (`180ms var(--ease-out)`); invalid submit triggers one short interruptible horizontal nudge (`translateX(-5px, 4px, -2px, 0)`, `260ms`, no loop). |

### Supporting lightweight details
- CSS `@property --count` integer count-up for professor analytics KPI cards (static fallback where unsupported).
- Optional scroll-driven reveal (`animation-timeline: view()`) behind `@supports`, static fallback otherwise.

### Rejected candidates (discipline gate)
1. **Sidebar nav tab transition / command focus jump** — *Rejected: 100+/day navigation / keyboard action. Instant switch feels fastest.*
2. **Table row enter stagger in professor tracking matrix** — *Rejected: functional data table; staggering delays scanning and hurts 200-row lists.*
3. **Animated Recharts bars on every filter change** — *Rejected: data the professor is reading; re-animating bars on every toggle hinders comparison.*
4. **Per-second countdown ticking on deadlines** — *Rejected: battery drain and constant visual distraction inside a study workspace.*
5. **Continuous shake loop on invalid login form** — *Rejected: harsh and non-interruptible; replaced with a single short nudge (`260ms`).*

### Verdict
This campus portal earns restrained, informative motion: crisp instant swaps for everyday navigation, and 6 purposeful moments anchored in its contour/topography identity. Highest leverage moment: **#3 Relay ripple**, because it makes "one leader acknowledgement reflected across every member" unmistakable in both live use and the demo GIF.

---

## Measured Costs & Audit (Phase 5 verified)
| Moment | Properties | Duration | Reduced-Motion Behavior | Measured JS Cost / FPS Notes |
| --- | --- | --- | --- | --- |
| 1. Terrain progress | `stroke-dashoffset`, `opacity`, `transform` | 480ms / 900ms hover | Final ring elevation shown immediately; no hover drift | `TerrainTile`: **2.25 kB (1.27 kB gzip)**; **61 FPS @ 4× CPU** |
| 2. Card-to-page unfold | View Transition (`transform`, `opacity`) | 240ms | Instant swap | `viewTransition`: **0.43 kB (0.29 kB gzip)** |
| 3. Relay ripple | `transform`, `opacity`, `scaleX` | 420ms + 70ms stagger | Immediate checks + instant `aria-live` announcement | Inline in `StudentAssignmentPage` chunk (~1.2 kB gzip) |
| 4. Ink-stamp completion | `stroke-dashoffset`, `transform` | 280ms + 240ms | Static checkmark + ring + immediate toast | Inline in `StudentAssignmentPage` chunk (~0.5 kB gzip) |
| 5. Deadline horizon | `transform`, `opacity` (≤24h only) | 2.4s breath | Static marker and solid badge | `DeadlineHorizon`: **2.19 kB (1.05 kB gzip)** |
| 6. Living auth screen | `speed` prop, `transform` | 180ms / 260ms nudge | `TopographyBackground` frozen; solid underline; subtle border | `AuthTopographyCanvas`: lazy **19.25 kB (7.91 kB gzip)**, auth-only |

### `/review-animations` & `/remove-animations` audit
- **Removed/disabled:** `isAnimationActive={false}` on Recharts `<Bar>` series in `AdminOverviewPage.tsx` (functional data chart — re-animating on refresh hindered scanning).
- **Verified absent:** `transition: all`, `scale(0)`, `ease-in` on UI controls, `console.log`, `: any`.
- **Bundle budget:** Main entry chunk shrunk from **789.9 kB (250.2 kB gzip)** to **58.2 kB (18.2 kB gzip)** (**-92.6%**). Total new Round 2 motion JS ≈ **4.3 kB gzip** (well under the 15 kB gzip budget).
- **CLS measured via Playwright `PerformanceObserver`:** `0` on `/login`, `/student`, `/student` (360px), and `/professor/courses/:id?tab=tracking`.

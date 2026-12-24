/**
 * Contour Stack: five rounded topographic terrace plates rising toward a summit
 * beacon. Moving the pointer horizontally scrubs the focused elevation band,
 * lifting it cleanly off its neighbors (staggered by distance) while transferring
 * the single bright highlight. At rest the ridge steps asymmetrically toward
 * the peak terrace. Slider controls the stagger step in ms.
 *
 * Metaphor: course progress raising elevation across stacked contour layers.
 */
const {
  Cam, clamp, facing, fit, prism, proj, rings, unproj,
  tween, tset, tval, tdone, flatDot, mk, place, pointer, put, register, disposer, solid,
} = HL;

const BANDS = 5;
const REST_GAPS = [0, 8, 17, 27, 39];
const LIFT_BONUS = 14;
const THICK = 4.2;

// Asymmetric rounded footprints getting smaller as elevation rises.
const SPECS = [
  [-56, -42, 56, 42, 16, 2.0],
  [-46, -34, 46, 34, 14, 1.8],
  [-35, -26, 35, 26, 12, 1.6],
  [-24, -18, 24, 18, 10, 1.4],
  [-13, -10, 13, 10, 6.5, 1.2],
];

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 2.22);
  fit(
    C,
    [
      [-58, -44, 0],
      [58, 44, 0],
      [58, -44, 0],
      [-58, 44, 0],
      [-13, -10, REST_GAPS[4] + LIFT_BONUS + THICK + 6],
    ],
    200,
    172
  );
  const P = proj(C), front = facing(C);
  let stagger = value;
  let active = -1;

  const root = mk("g", {}, svg);
  const bands = SPECS.map(([x0, y0, x1, y1, r, b], i) => {
    const [ring, inner] = rings(x0, y0, x1, y1, r, b);
    return {
      i,
      ring,
      inner,
      baseZ: REST_GAPS[i],
      tw: tween(REST_GAPS[i], 700),
      el: solid(root),
      drawn: NaN,
    };
  });

  // Summit beacon dot pair on the highest terrace lid (transfers highlight when pointer focuses another band).
  const beaconG = mk("g", {}, root);
  const beaconOuter = flatDot(beaconG, C, 2.4, "dot m");
  const beaconCore = flatDot(beaconG, C, 1.0, "dot");

  // Guide ticks showing elevation steps beside the stack.
  const tickG = mk("g", {}, root);
  bands[0].el.g.before(tickG);

  function drawBand(b, now) {
    const z = tval(b.tw, now);
    const hot = active === -1 ? b.i === BANDS - 1 : b.i === active;
    if (z === b.drawn && b.hot === hot) return;
    b.drawn = z;
    b.hot = hot;
    put(b.el, prism(P, front, b.ring, b.inner, z, z + THICK));
    b.el.sil.classList.toggle("hi", hot);
    if (b.i === BANDS - 1) {
      const top = P(0, 0, z + THICK);
      place(beaconOuter, top);
      place(beaconCore, top);
      beaconCore.setAttribute("class", hot ? "dot" : "dot off");
      beaconOuter.setAttribute("class", hot ? "dot m" : "dot off");
    }
  }

  function retarget(now) {
    for (const b of bands) {
      if (active === -1) {
        tset(b.tw, b.baseZ, now, 0);
      } else {
        const dist = Math.abs(b.i - active);
        const shift = b.i < active ? -2.2 : b.i === active ? LIFT_BONUS * 0.65 : LIFT_BONUS;
        const target = Math.max(0, b.baseZ + shift);
        tset(b.tw, target, now, dist * stagger);
      }
    }
    read.textContent =
      active === -1 ? "rest" : active === BANDS - 1 ? "summit" : `tier ${active + 1}`;
  }

  // Test pointer against each band's resting top plane (rule 01: hit areas don't move).
  function pick(sx, sy) {
    let best = -1;
    let bestScore = Infinity;
    for (let i = BANDS - 1; i >= 0; i--) {
      const [x0, y0, x1, y1] = SPECS[i];
      const w = unproj(C, sx, sy, bands[i].baseZ + THICK);
      const inside = w[0] >= x0 - 4 && w[0] <= x1 + 4 && w[1] >= y0 - 4 && w[1] <= y1 + 4;
      if (inside) return i;
      const dist = Math.hypot(w[0], w[1]);
      if (dist < 64 && dist < bestScore) {
        bestScore = dist;
        best = i;
      }
    }
    return best;
  }

  const B = register(stage, (_dt, now) => {
    let moving = false;
    for (const b of bands) {
      drawBand(b, now);
      if (!tdone(b.tw, now)) moving = true;
    }
    return moving;
  });
  bag.add(B.unregister);

  // Paint initial rest pose synchronously.
  const t0 = performance.now();
  bands.forEach((b) => drawBand(b, t0));
  read.textContent = "rest";

  bag.add(
    pointer(stage, {
      move: (p) => {
        const next = clamp(pick(p[0], p[1]), -1, BANDS - 1);
        if (next !== active) {
          active = next;
          retarget(performance.now());
          B.wake();
        }
      },
      leave: () => {
        if (active !== -1) {
          active = -1;
          retarget(performance.now());
          B.wake();
        }
      },
    })
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      stagger = v;
      if (active !== -1) {
        retarget(performance.now());
        B.wake();
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "cairn",
  means: "Five contour terraces step up to a summit; hovering lifts the focused tier and staggers its neighbors.",
  rules: [1, 2, 4, 5, 6, 8, 9],
  range: [20, 45, 75],
  tour: [[200, 128], [220, 168], [250, 206], null],
  mount,
});

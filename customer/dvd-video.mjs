const COLORS = ['#ffffff', '#00ffff', '#ff4081', '#ffdb00', '#00ef74', '#a878ff', '#ff791a'];
// Exact even-odd DVD FLLC outline from the archived Commons SVG (see DVD_VIDEO.md).
const OUTLINE = 'M469.9 212.1h-14.7l-.4 2.2h6.2l-2.2 17.3h2.6l2.3-17.3h5.7zM480.1 224.9l-3.1-12.8h-1.8l-6.7 19.5h2.2l5.4-15.1 3.1 15.1 8-15.1v15.1h2.6v-19.5h-2.6zM76.2 282.1 59 249.7H44.3l27.1 49.7h8.4l27.5-49.7H92.2zM141 275.4v24h13.3v-49.7H141zM285 299.4h36.8V291h-23v-13.3h21.7v-8.5h-21.7v-11h23v-8.5H285zM472 188.1c0-18.6-105.6-33.7-236-33.7S0 169.5 0 188.1s105.7 33.7 236 33.7 236-15 236-33.7zm-298.7.5c0-6.2 24.2-11.1 54.1-11.1s54 5 54 11-24.1 11.1-54 11.1-54-5-54-11zM392.3 249.5c-19.3 0-35 11.1-35 24.8s15.7 24.8 35 24.8 35-11 35-24.8c0-13.7-15.7-24.8-35-24.8zm0 40.6c-11.5 0-20.8-7-20.8-15.8 0-8.7 9.3-15.7 20.8-15.7s20.8 7 20.8 15.7-9.3 15.8-20.8 15.8zM214.8 249.7h-21v49.7h21s33.4 0 33.4-24.6-33.4-25-33.4-25zm-7 41.2v-32.7s26.2-1.7 26.2 16.5c0 18.1-26.1 16.2-26.1 16.2zM192 54.3a78 78 0 0 0-4-26.2h1.7L234.5 154 344.5 28h59.3S450 26.8 450 56.5s-38.4 41.2-63 41.2h-10.6l13.8-59.4h-48.3l-20.4 86.4h65.8c63 0 112.8-34.6 112.8-70.4C500 1.3 418.9.6 418.9.6h-102l-64.7 81.6L227 .6H43l-6.7 27.5h61.5c8.7.2 44 2.4 44 28.4 0 29.7-38.4 41.2-62.9 41.2H68.3L82 38.3H33.7l-20.4 86.4h65.8c63 0 112.8-34.6 112.8-70.4z';

// Sweep to each wall in travel order. A simultaneous pair of contacts is one bounce.
export function advanceDVD(state, distance) {
  while (distance > 0) {
    const dx = state.right ? state.maxX - state.x : state.x;
    const dy = state.down ? state.maxY - state.y : state.y;
    const contact = Math.min(dx, dy);
    const step = Math.min(contact, distance);
    state.x += state.right ? step : -step;
    state.y += state.down ? step : -step;
    distance -= step;
    if (step < contact) break;
    // A few floating-point ulps absorb accumulated arithmetic error at an exact corner.
    const epsilon = 16 * Number.EPSILON * Math.max(1, state.maxX, state.maxY);
    const hitX = dx - contact <= epsilon;
    const hitY = dy - contact <= epsilon;
    if (hitX) {
      state.x = state.right ? state.maxX : 0;
      state.right = !state.right;
    }
    if (hitY) {
      state.y = state.down ? state.maxY : 0;
      state.down = !state.down;
    }
    state.color = (state.color + 1) % COLORS.length;
    if (hitX && hitY) state.corners++;
  }
}

export function createDVDRenderer(canvas, ctx) {
  const path = new Path2D(OUTLINE);
  const state = {right: true, down: true, color: 0, corners: 0};
  let width, height, speed, frames = 0, stopped = false;
  function resize() {
    // Whole 5:3 units keep both bounds on the same pixel grid on ordinary monitors.
    const units = Math.min(Math.round(canvas.width * .23 / 5), Math.floor(canvas.height * .4 / 5));
    width = units > 0 ? units * 5 : Math.min(canvas.width, canvas.height) * .4;
    height = width * .6;
    const maxX = canvas.width - width, maxY = canvas.height - height;
    state.x = state.maxX ? state.x / state.maxX * maxX : Math.floor(Math.random() * maxX);
    state.y = state.maxY ? state.y / state.maxY * maxY : Math.floor(Math.random() * maxY);
    state.maxX = maxX;
    state.maxY = maxY;
    speed = Math.min(canvas.width, canvas.height) * .23;
  }
  resize();
  return {
    resize,
    draw(elapsed = 0) {
      if (stopped) return;
      advanceDVD(state, speed * elapsed / 1000);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(state.x, state.y);
      ctx.scale(width / 500, height / 300);
      ctx.fillStyle = COLORS[state.color];
      ctx.fill(path, 'evenodd');
      ctx.restore();
      frames++;
    },
    destroy() { stopped = true; },
    getState: () => ({...state, mode: 'dvd-video', frames, stopped}),
  };
}


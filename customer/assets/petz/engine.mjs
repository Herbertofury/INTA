// SPDX-License-Identifier: GPL-3.0-or-later
// GameSync Petz runtime, adapted for use as the INTA on-page pet.
// INTA changes December 1, 2026: isolated module, original assets only, no network or
// extension messaging, scoped input, viewport limits, cancellable toy and animation.
// See NOTICE.txt for exact source revision and redistribution terms.
  const s = (v) => (v == null ? "" : String(v));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 2 — Constants & Defaults
   * ═══════════════════════════════════════════════════════════════ */

  /** Default physics constants */
  const PHYSICS = {
    gravity: 900,        // px/s²
    terminalVelocity: 800,
    groundFriction: 0.85,
    throwMultiplier: 1.6,
    bounceCoeff: 0.3,
    dragDamping: 0.15
  };

  /** Action weights — higher = more likely when motive conditions match */
  const ACTION_WEIGHTS = {
    idle:    { base: 20, motiveMod: "none" },
    walk:    { base: 25, motiveMod: "energy" },
    sit:     { base: 15, motiveMod: "none" },
    sleep:   { base: 10, motiveMod: "fatigue" },
    eat:     { base: 8,  motiveMod: "hunger" },
    play:    { base: 12, motiveMod: "fun" },
    groom:   { base: 6,  motiveMod: "hygiene" },
    meow:    { base: 5,  motiveMod: "none" },
    bark:    { base: 5,  motiveMod: "none" },
    purr:    { base: 4,  motiveMod: "none" },
    scratch: { base: 4,  motiveMod: "none" },
    run:     { base: 8,  motiveMod: "energy" },
    jump:    { base: 6,  motiveMod: "energy" },
    roll:    { base: 4,  motiveMod: "fun" },
    beg:     { base: 3,  motiveMod: "hunger" },
    headtilt:{ base: 3,  motiveMod: "none" },
    stretch: { base: 5,  motiveMod: "fatigue" },
    yawn:    { base: 5,  motiveMod: "fatigue" },
    sniff:   { base: 4,  motiveMod: "none" },
    chase:   { base: 6,  motiveMod: "fun" },
    pounce:  { base: 5,  motiveMod: "fun" },
    wag:     { base: 4,  motiveMod: "none" },
    lick:    { base: 3,  motiveMod: "none" },
    hiss:    { base: 2,  motiveMod: "none" },
    scared:  { base: 2,  motiveMod: "none" }
  };

  /** Motive decay rates per second (0–100 scale, higher = more need) */
  const MOTIVE_DECAY = {
    hunger:  0.08,
    energy:  0.05,
    fun:     0.07,
    hygiene: 0.03,
    social:  0.06,
    fatigue: 0.04
  };

  /** Action → motive satisfaction mapping */
  const ACTION_SATISFIES = {
    eat:    { hunger: -15 },
    sleep:  { fatigue: -20, energy: -8 },
    play:   { fun: -12, energy: 5 },
    groom:  { hygiene: -10 },
    purr:   { social: -5 },
    walk:   { energy: 2, fun: -2 },
    run:    { energy: 4, fun: -4 },
    chase:  { fun: -8, energy: 6 },
    roll:   { fun: -6 }
  };

  /** Action durations in ms (min, max) */
  const ACTION_DURATION = {
    idle:     [2000, 5000],
    walk:     [3000, 8000],
    sit:      [2000, 6000],
    sleep:    [5000, 15000],
    eat:      [2000, 4000],
    play:     [3000, 6000],
    groom:    [2000, 4000],
    meow:     [500,  1500],
    bark:     [500,  1500],
    purr:     [2000, 5000],
    scratch:  [1000, 3000],
    run:      [2000, 5000],
    jump:     [800,  1200],
    roll:     [1000, 2000],
    beg:      [1500, 3000],
    headtilt: [800,  2000],
    stretch:  [1000, 2000],
    yawn:     [800,  1500],
    sniff:    [1000, 3000],
    chase:    [2000, 5000],
    pounce:   [600,  1000],
    wag:      [1000, 3000],
    lick:     [1000, 2000],
    hiss:     [500,  1000],
    scared:   [1000, 2000]
  };

  /** Default motives (0 = fully satisfied, 100 = desperate need) */
  function defaultMotives() {
    return { hunger: 20, energy: 10, fun: 25, hygiene: 10, social: 30, fatigue: 15 };
  }

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 2B — Breed Geometry Lookup (pack breedId → geometry slug)
   * ═══════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 3 — Sprite Config Builder
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Build a spriteConfig from a Petz pack definition.
   * Pack format:
   *   { breed: "orange-shorthair", species: "cat"|"dog"|"oddball",
   *     sprites: { idle: [...urls], walk: [...], sit: [...], ... },
   *     sounds: { meow: url, purr: url, bark: url, ... },
   *     scale: 1, fps: 8 }
   *
   * Packs with `ballzOnly: true` (e.g. Oddballz) have no sprites — they
   * are rendered exclusively via the ballz renderer and breed geometry data.
   */
  function buildSpriteConfig(pack) {
    if (!pack) return null;

    const fps = pack.fps || 8;
    const interval = Math.round(1000 / fps);

    const config = {
      _petzPack: pack,
      _species: pack.species || "cat",
      _breed: pack.breed || "unknown",
      _sounds: pack.sounds || {},
      _fps: fps,
      _interval: interval,
      _scale: pack.scale || 1,
      _ballzOnly: !!pack.ballzOnly,
      ORIGINAL_ACTIONS: []
    };

    // Map each sprite set into an action entry (if sprites exist)
    if (pack.sprites) {
      for (const [action, frames] of Object.entries(pack.sprites)) {
        if (!frames || !frames.length) continue;
        config[action] = {
          frames: Array.isArray(frames) ? frames : [frames],
          interval,
          loop: !["jump", "pounce", "hiss", "scared"].includes(action)
        };
        config.ORIGINAL_ACTIONS.push(action);
      }
    }

    return config;
  }

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 4 — PetzCreature Class
   * ═══════════════════════════════════════════════════════════════ */

  let _nextId = 1;
  const _creatures = new Map();

  class PetzCreature {
    constructor(containerId, spriteConfig, config) {
      this.id = _nextId++;
      this.containerId = containerId;
      this.config = spriteConfig;
      this.floorInset = config.floorInset || (() => 20);
      this.reduced = Boolean(config.reducedMotion);
      this._throwTarget = null;
      this.onPetActivity = config.onPetActivity || (() => {});
      this.species = spriteConfig._species || "cat";
      this.breed = spriteConfig._breed || "unknown";

      // DOM
      this.container = document.createElement("div");
      this.container.className = "gs-petz-container";
      this.container.id = containerId;

      // GIF-mode img element (default)
      this.img = document.createElement("img");
      this.img.draggable = false;
      this.img.alt = '';
      this.container.setAttribute('aria-hidden', 'true');
      this.container.appendChild(this.img);

      config.layer.appendChild(this.container);

      // Motive bars (tiny colored pips under the pet)
      this._motiveBar = document.createElement("div");
      this._motiveBar.className = "petz-motive-bar";
      const motiveColors = { hunger: "#e74c3c", energy: "#f1c40f", fun: "#2ecc71", hygiene: "#3498db", social: "#e91e63", fatigue: "#9b59b6" };
      this._motivePips = {};
      for (const [key, color] of Object.entries(motiveColors)) {
        const pip = document.createElement("div");
        pip.className = "motive-pip";
        pip.style.backgroundColor = color;
        this._motiveBar.appendChild(pip);
        this._motivePips[key] = pip;
      }
      this.container.appendChild(this._motiveBar);

      // Size
      const scale = spriteConfig._scale || 1;
      this.width = Math.round(100 * scale);
      this.height = Math.round(100 * scale);
      this.container.style.width = `${this.width}px`;
      this.container.style.height = `${this.height}px`;

      // Position & physics
      this.x = Math.random() * (window.innerWidth - this.width);
      this.y = this._floor();
      this.vx = 0;
      this.vy = 0;
      this.onGround = true;
      this.facing = Math.random() < 0.5 ? "left" : "right";

      // State
      this.currentAction = "idle";
      this.actionTimer = 0;
      this.actionDuration = 0;
      this.motives = defaultMotives();
      this.personality = this._randomPersonality();

      // Animation
      this.frameIndex = 0;
      this.frameAccum = 0;
      this.currentFrames = [];

      // Drag state
      this.isDragging = false;
      this._gesture = null;

      // Petting
      this.isPetting = false;
      this.petTimer = 0;

      // Paused
      this._paused = false;
      this._destroyed = false;

      // rAF loop
      this._lastTime = null;
      this._rafId = null;

      // Bind events
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onContextMenu = event => { if (!this.reduced) event.preventDefault(); };

      this.container.addEventListener("pointerdown", this._onPointerDown);
      this.container.addEventListener("pointermove", this._onPointerMove);
      this.container.addEventListener("pointerup", this._onPointerUp);
      this.container.addEventListener("pointercancel", this._onPointerUp);
      this.container.addEventListener("lostpointercapture", this._onPointerUp);
      this.container.addEventListener("contextmenu", this._onContextMenu);

      // Start
      this._applyPosition();
      this._startAction("idle");
      if (!this.reduced) this._rafId = requestAnimationFrame(this._tick.bind(this));
    }

    /* ── Personality ── */
    _randomPersonality() {
      return {
        playfulness: 0.3 + Math.random() * 0.7,
        energy: 0.3 + Math.random() * 0.7,
        friendliness: 0.3 + Math.random() * 0.7,
        independence: 0.2 + Math.random() * 0.6,
        curiosity: 0.3 + Math.random() * 0.7
      };
    }
    /* ── Main tick (rAF-driven, dt-based) ── */
    _floor() { return Math.max(0, window.innerHeight - this.height - this.floorInset()); }

    _tick(timestamp) {
      if (this._destroyed) return;
      if (this._paused) {
        this._lastTime = null;
        this._rafId = null;
        return;
      }

      if (this._lastTime === null) {
        this._lastTime = timestamp;
        this._rafId = requestAnimationFrame(this._tick.bind(this));
        return;
      }

      const dt = Math.min((timestamp - this._lastTime) / 1000, 0.05); // cap at 50ms
      this._lastTime = timestamp;

      if (!this._gesture) {
        this._tickMotives(dt);
        if (this._throwTarget) {
          const { x, caught } = this._throwTarget;
          const distance = x - this.x;
          if (Math.abs(distance) <= 7) {
            this._throwTarget = null;
            this._startAction("play");
            caught();
          } else {
            this.vx = Math.sign(distance) * Math.min(185, Math.abs(distance) / Math.max(dt, .001));
            this.facing = distance < 0 ? "left" : "right";
          }
        } else if (!this.isPetting) this._tickAction(dt);
        this._tickPhysics(dt);
        this._tickAnimation(dt);
      } else {
        this._tickAnimation(dt);
      }

      this._applyPosition();
      this._updateMotivePips();
      this._rafId = requestAnimationFrame(this._tick.bind(this));
    }

    /* ── Motive decay ── */
    _tickMotives(dt) {
      for (const [key, rate] of Object.entries(MOTIVE_DECAY)) {
        this.motives[key] = clamp(this.motives[key] + rate * dt * 100, 0, 100);
      }
      // Personality modulates decay
      if (this.personality.energy > 0.6) {
        this.motives.energy = clamp(this.motives.energy + 0.02 * dt * 100, 0, 100);
      }
      if (this.personality.playfulness > 0.6) {
        this.motives.fun = clamp(this.motives.fun + 0.02 * dt * 100, 0, 100);
      }
    }

    /* ── Action management ── */
    _tickAction(dt) {
      this.actionTimer += dt * 1000;

      // Check if current action is complete
      if (this.actionTimer >= this.actionDuration) {
        // Apply motive satisfaction
        const sat = ACTION_SATISFIES[this.currentAction];
        if (sat) {
          for (const [key, val] of Object.entries(sat)) {
            if (this.motives[key] !== undefined) {
              this.motives[key] = clamp(this.motives[key] + val, 0, 100);
            }
          }
        }
        // Choose next action
        this._chooseNextAction();
      }

      // Movement during walk/run/chase
      if (["walk", "run", "chase"].includes(this.currentAction)) {
        const speed = this.currentAction === "run" ? 120 :
                      this.currentAction === "chase" ? 150 : 60;
        const dir = this.facing === "right" ? 1 : -1;
        this.vx = dir * speed;
      }
    }

    _chooseNextAction() {
      let available = this.config.ORIGINAL_ACTIONS || [];

      // Ballz-only creatures have no sprite-driven actions — use a default set
      if (!available.length && this._renderMode === "ballz") {
        available = ["idle", "walk", "sit", "play", "sleep", "run"];
      }

      if (!available.length) { this._startAction("idle"); return; }

      // Build weighted candidates
      const candidates = [];
      for (const action of available) {
        const w = ACTION_WEIGHTS[action] || { base: 5, motiveMod: "none" };
        let weight = w.base;

        // Increase weight based on motive need
        if (w.motiveMod !== "none" && this.motives[w.motiveMod] !== undefined) {
          weight += this.motives[w.motiveMod] * 0.3;
        }

        // Personality modulation
        if ((action === "play" || action === "chase" || action === "pounce") && this.personality.playfulness > 0.5) {
          weight *= 1 + this.personality.playfulness;
        }
        if ((action === "walk" || action === "run") && this.personality.energy > 0.5) {
          weight *= 1 + this.personality.energy * 0.5;
        }
        if ((action === "sleep" || action === "sit") && this.personality.energy < 0.4) {
          weight *= 1.5;
        }

        // Species-specific boosts
        if (this.species === "cat" && ["scratch", "pounce", "hiss", "purr", "meow"].includes(action)) {
          weight *= 1.3;
        }
        if (this.species === "dog" && ["bark", "wag", "beg", "chase", "lick"].includes(action)) {
          weight *= 1.3;
        }
        if (this.species === "oddball" && ["bounce", "zap", "morph", "vocalize", "play"].includes(action)) {
          weight *= 1.3;
        }

        // Don't repeat same action too often
        if (action === this.currentAction) weight *= 0.4;

        candidates.push({ action, weight: Math.max(1, weight) });
      }

      // Weighted random selection
      const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
      let roll = Math.random() * totalWeight;
      let chosen = candidates[0].action;
      for (const c of candidates) {
        roll -= c.weight;
        if (roll <= 0) { chosen = c.action; break; }
      }

      this._startAction(chosen);
    }

    _startAction(action) {
      this.currentAction = action;
      this.actionTimer = 0;

      const dur = ACTION_DURATION[action] || [2000, 5000];
      this.actionDuration = dur[0] + Math.random() * (dur[1] - dur[0]);

      // Reset velocity for non-movement actions
      if (!["walk", "run", "chase"].includes(action)) {
        this.vx = 0;
      }

      // Pick direction for walk/run
      if (["walk", "run", "chase"].includes(action)) {
        if (Math.random() < 0.3) {
          this.facing = this.facing === "left" ? "right" : "left";
        }
      }

      // Load animation frames (GIF mode)
      const entry = this.config[action];
      if (entry && entry.frames && entry.frames.length) {
        this.currentFrames = entry.frames;
        this.frameIndex = 0;
        this.frameAccum = 0;
        this._setFrame(0);
      }


      // Play sound
      this._tryPlaySound(action);
    }

    /* ── Physics ── */
    _tickPhysics(dt) {
      // Gravity
      if (!this.onGround) {
        this.vy += PHYSICS.gravity * dt;
        this.vy = Math.min(this.vy, PHYSICS.terminalVelocity);
      }

      // Apply velocity
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Ground collision
      const groundY = this._floor();
      if (this.y >= groundY) {
        this.y = groundY;
        if (this.vy > 100) {
          // Bounce
          this.vy = -this.vy * PHYSICS.bounceCoeff;
          if (Math.abs(this.vy) < 30) { this.vy = 0; this.onGround = true; }
        } else {
          this.vy = 0;
          this.onGround = true;
        }
      } else if (this.y < groundY) {
        this.onGround = false;
      }

      // Wall collision — bounce or turn around
      if (this.x <= 0) {
        this.x = 0;
        this.vx = Math.abs(this.vx) * 0.5;
        this.facing = "right";
      } else if (this.x >= window.innerWidth - this.width) {
        this.x = window.innerWidth - this.width;
        this.vx = -Math.abs(this.vx) * 0.5;
        this.facing = "left";
      }


      // Ground friction
      if (this.onGround && !["walk", "run", "chase"].includes(this.currentAction)) {
        this.vx *= Math.pow(PHYSICS.groundFriction, dt * 60);
        if (Math.abs(this.vx) < 1) this.vx = 0;
      }
    }

    /* ── Animation ── */
    _tickAnimation(dt) {
      if (!this.currentFrames.length) return;
      this.frameAccum += dt * 1000;

      const interval = this.config._interval || 125;
      if (this.frameAccum >= interval) {
        this.frameAccum -= interval;
        this.frameIndex++;

        const entry = this.config[this.currentAction];
        const shouldLoop = entry ? entry.loop !== false : true;

        if (this.frameIndex >= this.currentFrames.length) {
          this.frameIndex = shouldLoop ? 0 : this.currentFrames.length - 1;
        }
        this._setFrame(this.frameIndex);
      }
    }

    _setFrame(index) {
      if (!this.currentFrames.length) return;
      const url = this.currentFrames[clamp(index, 0, this.currentFrames.length - 1)];
      if (url && this.img.src !== url) {
        this.img.src = url;
      }
      // Flip based on facing
      this.img.style.transform = this.facing === "left" ? "scaleX(-1)" : "";
    }

    /* ── DOM ── */
    _applyPosition() {
      this.container.style.left = `${Math.round(this.x)}px`;
      this.container.style.top = `${Math.round(this.y)}px`;
    }

    _updateMotivePips() {
      for (const [key, pip] of Object.entries(this._motivePips)) {
        const val = this.motives[key] || 0;
        pip.style.opacity = String(0.2 + (val / 100) * 0.8);
        pip.style.height = `${Math.round(1 + (val / 100) * 4)}px`;
      }
    }

    /* Direct care and carry. Only an intentional pointer on the pet is captured. */
    _handlePointerDown(e) {
      const carry = e.pointerType === 'mouse' && e.button === 2;
      if (this._destroyed || this._paused || this._gesture || !e.isPrimary || (!carry && e.button !== 0) || (carry && this.reduced)) return;
      e.preventDefault();
      const rect = this.container.getBoundingClientRect();
      const gesture = this._gesture = {
        id:e.pointerId, mode:'stroke', x:e.clientX, y:e.clientY,
        dx:e.clientX-rect.left, dy:e.clientY-rect.top, stroked:false, hold:null,
      };
      this.container.setPointerCapture(e.pointerId);
      if (carry) this._pickUp(gesture);
      else if (e.pointerType !== 'mouse' && !this.reduced) {
        gesture.hold=setTimeout(() => { if (this._gesture === gesture) this._pickUp(gesture); },320);
      }
    }

    _pickUp(gesture) {
      if (this._gesture !== gesture) return;
      gesture.mode = 'carry';
      this._throwTarget = null;
      clearTimeout(this._petTimeout); this.isPetting = false;
      this.isDragging = true; this.vx = this.vy = 0;
      this.container.classList.add('dragging');
      this._startAction(this.config.drag?'drag':'idle');
      this.onPetActivity('lift');
    }

    _handlePointerMove(e) {
      const gesture = this._gesture;
      if (!gesture || gesture.id !== e.pointerId) return;
      if (gesture.mode === 'carry') {
        this.x = clamp(e.clientX-gesture.dx,0,Math.max(0,window.innerWidth-this.width));
        this.y = clamp(e.clientY-gesture.dy,0,this._floor());
        this._applyPosition();
      } else if (!gesture.stroked && Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>=6) {
        clearTimeout(gesture.hold); gesture.stroked = true;
        this.startPetting();
      }
    }

    _handlePointerUp(e) {
      if (this._gesture?.id === e.pointerId) this._releaseGesture(e.type!=='pointerup');
    }

    _releaseGesture(cancelled=true) {
      const gesture = this._gesture;
      if (!gesture) return;
      this._gesture = null;
      clearTimeout(gesture.hold);
      if (this.container.hasPointerCapture(gesture.id)) this.container.releasePointerCapture(gesture.id);
      if (gesture.mode === 'carry') {
        this.isDragging = false;
        this.container.classList.remove('dragging');
        this.vx = this.vy = 0;
        if (cancelled) { this.y = this._floor(); this._applyPosition(); }
        this.onGround = this.y >= this._floor();
        this._startAction('idle');
        if (!cancelled) this.onPetActivity('drop');
      } else if (!cancelled && !gesture.stroked) this.startPetting();
    }

    /* ── Petting ── */
    startPetting() {
      if (this.isPetting) return;
      this.isPetting = true;
      this.petTimer = 0;
      this.vx = 0;
      this._throwTarget = null;
      this.onPetActivity('stroke');

      // Play purr/happy sound
      if (this.species === "cat") {
        this._tryPlaySound("purr");
      } else if (this.species === "oddball") {
        this._tryPlaySound("vocalize");
      } else {
        this._tryPlaySound("wag");
      }

      // Show petting animation (ballz-only creatures skip frame switching)
      const petAction = this.species === "cat" ? "purr" : this.species === "oddball" ? "play" : "wag";
      if (this.config[petAction]) {
        this.currentFrames = this.config[petAction].frames || [];
        this.frameIndex = 0;
        this._setFrame(0);
      }

      // Satisfy social motive
      this.motives.social = clamp(this.motives.social - 15, 0, 100);
      this.motives.fun = clamp(this.motives.fun - 5, 0, 100);

      // Stop petting after 3 seconds
      this._petTimeout = setTimeout(() => {
        this.isPetting = false;
        if (this._destroyed) return;
        if (this.reduced) this._startAction('idle');
        else this._chooseNextAction();
      }, 1800);
    }

    /* ── Sound ── */
    _tryPlaySound(action) {
      const sounds = this.config._sounds || {};
      let url = sounds[action];

      // Fallback mappings
      if (!url) {
        if (action === "walk" || action === "run") url = sounds.step;
        if (action === "meow" && !url) url = sounds.vocalize;
        if (action === "bark" && !url) url = sounds.vocalize;
        if (action === "purr" && !url) url = sounds.happy;
        if (action === "hiss" && !url) url = sounds.angry;
        if (action === "eat" && !url) url = sounds.munch;
      }

      if (!url) return;

      try {
        const audio = new Audio(url);
        audio.volume = 0.3;
        audio.play().catch(() => {}); // ignore autoplay blocks
      } catch (_) {}
    }

    /* ── Lifecycle ── */
    pause() {
      this._paused = true;
      this._releaseGesture();
      if (this._rafId !== null) cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }

    resume() {
      if (this._paused) {
        this._paused = false;
        this._lastTime = null;
        if (!this.reduced && !this._rafId) {
          this._rafId = requestAnimationFrame(this._tick.bind(this));
        }
      }
    }

    destroy() {
      this._destroyed = true;
      clearTimeout(this._petTimeout);
      this._throwTarget = null;
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      this._releaseGesture();
      this.container.removeEventListener("pointerdown", this._onPointerDown);
      this.container.removeEventListener("pointermove", this._onPointerMove);
      this.container.removeEventListener("pointerup", this._onPointerUp);
      this.container.removeEventListener("pointercancel", this._onPointerUp);
      this.container.removeEventListener("lostpointercapture", this._onPointerUp);
      this.container.removeEventListener("contextmenu", this._onContextMenu);
      this.container.remove();
    }

    /* ── Serialization ── */
    serialize() {
      return {
        id: this.containerId,
        breed: this.breed,
        species: this.species,
        x: this.x,
        y: this.y,
        facing: this.facing,
        motives: { ...this.motives },
        personality: { ...this.personality },
        action: this.currentAction
      };
    }

    restore(data) {
      if (!data) return;
      if (data.x != null) this.x = data.x;
      if (data.y != null) this.y = data.y;
      if (data.facing) this.facing = data.facing;
      if (data.motives) Object.assign(this.motives, data.motives);
      if (data.personality) Object.assign(this.personality, data.personality);
      if (data.action) this._startAction(data.action);
      this._applyPosition();
    }
  }

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 5 — PetzAdapter (EngineAdapter contract)
   * ═══════════════════════════════════════════════════════════════ */

  const _PETZ_NATIVE_ACTIONS = new Set([
    "walk", "run", "sit", "idle", "sleep", "eat", "play", "groom",
    "meow", "bark", "purr", "scratch", "jump", "roll", "beg",
    "headtilt", "stretch", "yawn", "sniff", "chase", "pounce",
    "wag", "lick", "hiss", "scared", "drag", "pet", "fall"
  ]);

  class PetzAdapter {
    constructor(creature) {
      this._creature = creature;
      this._id = creature.id;
      this._specId = creature.containerId;
      this.nativeActions = _PETZ_NATIVE_ACTIONS;
    }

    executeNative(actionName, _params) {
      const c = this._creature;
      if (!c || c._destroyed) return false;
      const lower = s(actionName).toLowerCase();

      if (lower === "exit!" || lower === "selfdestruct") {
        c.destroy();
        _creatures.delete(c.containerId);
        return true;
      }
      if (lower === "pet") {
        c.startPetting();
        return true;
      }
      if (lower === "fall") {
        c.onGround = false;
        c.vy = 0;
        return true;
      }

      // Try as a direct action
      if (c.config[lower]) {
        c._startAction(lower);
        return true;
      }

      // Map common aliases
      const aliases = {
        "walkalongfloor": "walk", "runalongfloor": "run",
        "sitdown": "sit", "standup": "idle", "stand": "idle",
        "liedown": "sleep", "lie": "sleep",
        "vocalize": c.species === "cat" ? "meow" : "bark",
        "happy": c.species === "cat" ? "purr" : "wag",
        "gotowall": "walk", "growl": "hiss"
      };
      const mapped = aliases[lower];
      if (mapped && c.config[mapped]) {
        c._startAction(mapped);
        return true;
      }

      return false;
    }

    getPosition() {
      const c = this._creature;
      return { x: c.x || 0, y: c.y || 0 };
    }

    setPosition(x, y) {
      const c = this._creature;
      c.x = x;
      c.y = y;
      c._applyPosition();
    }

    getVelocity() {
      const c = this._creature;
      return { vx: c.vx || 0, vy: c.vy || 0 };
    }

    setVelocity(vx, vy) {
      const c = this._creature;
      c.vx = vx;
      c.vy = vy;
      if (vx !== 0) c.facing = vx > 0 ? "right" : "left";
    }

    playAnimation(name) {
      const c = this._creature;
      if (c.config[name]) c._startAction(name);
    }

    getAnimationList() {
      return this._creature.config.ORIGINAL_ACTIONS || [];
    }

    getAvailableBehaviors() {
      return [...(this._creature.config.ORIGINAL_ACTIONS || [])];
    }

    getElement() { return this._creature.container; }
    chaseToy(x, caught) {
      const c = this._creature;
      clearTimeout(c._petTimeout);
      c.isPetting = false;
      if (c.reduced) {
        c.x = x;
        c._applyPosition();
        c._startAction("play");
        caught();
        return;
      }
      c._throwTarget = { x, caught };
      c._startAction("walk");
    }
    cancelToy() { this._creature._throwTarget = null; }
    positionOnFloor() {
      const c = this._creature;
      c.x = clamp(c.x, 0, Math.max(0, window.innerWidth - c.width));
      c.y = c._floor();
      c.vx = c.vy = 0;
      c.onGround = true;
      c._applyPosition();
    }

    getBounds() { return this._creature.container.getBoundingClientRect(); }

    getCanvasRenderState() {
      const c = this._creature;


      // GIF sprite mode — return image source
      const src = s(c.img && (c.img.currentSrc || c.img.src) || "");
      if (!src) return null;
      return {
        kind: "image",
        src,
        x: c.x || 0,
        y: c.y || 0,
        width: c.width || 100,
        height: c.height || 100,
        flipX: c.facing === "right",
        surface: this.getCurrentSurface()
      };
    }

    getSpecId() { return this._specId; }
    getInstanceId() { return this._id; }
    getEngineId() { return "petz"; }

    getAllInstances() { return [..._creatures.keys()]; }

    getInstancesOfType(specId) {
      return [..._creatures.entries()]
        .filter(([, c]) => c.containerId === specId)
        .map(([id]) => id);
    }

    getCurrentSurface() {
      const c = this._creature;
      if (c.isDragging) return "air";
      if (!c.onGround) return "air";
      return "floor";
    }

    getEnvironmentState() {
      const c = this._creature;
      return {
        surface: this.getCurrentSurface(),
        isDragged: c.isDragging,
        behavior: c.currentAction || "idle",
        isPaused: c._paused,
        motives: { ...c.motives },
        species: c.species,
        breed: c.breed
      };
    }

    getBehaviorGraph() {
      const graph = {};
      for (const action of (this._creature.config.ORIGINAL_ACTIONS || [])) {
        graph[action] = { nextBehaviors: [], hasCondition: false, hidden: false, frequency: 1 };
      }
      return graph;
    }

    setInteract(interact) {
      const c = this._creature;
      if (c.container) c.container.style.pointerEvents = interact ? "auto" : "none";
    }

    destroy() {
      this._creature.destroy();
      _creatures.delete(this._creature.containerId);
    }

    pause() { this._creature.pause(); }

    resume() { this._creature.resume(); }

    get isPaused() { return this._creature._paused; }

    /** Petz-specific: get motive state */
    getMotives() { return { ...this._creature.motives }; }

    /** Petz-specific: set a motive value */
    setMotive(key, value) {
      if (this._creature.motives[key] !== undefined) {
        this._creature.motives[key] = clamp(value, 0, 100);
      }
    }

    /** Petz-specific: get personality traits */
    getPersonality() { return { ...this._creature.personality }; }

    /** Petz-specific: get species/breed */
    getBreedInfo() {
      return { species: this._creature.species, breed: this._creature.breed };
    }

    /** Petz-specific: serialize for persistence */
    serializePet() { return this._creature.serialize(); }

    /** Petz-specific: restore from saved data */
    restorePet(data) { this._creature.restore(data); }
  }

  /* ═══════════════════════════════════════════════════════════════
   * SECTION 6 — Factory & Registration
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * create() — Entry point for engine_router.
   * config.specId — container id
   * config.petzPack — pack definition { breed, species, sprites, sounds, ... }
   * config.spec — or a pre-built spriteConfig
   * config.x / config.y — initial position
   * config.snapshot — for hot-swap restoration
   */
  export function create(config) {
    if (!config) return null;

    const specId = config.specId || `petz-${_nextId}`;

    // Build or use existing spriteConfig
    let spriteConfig = config.spec || null;
    if (!spriteConfig && config.petzPack) {
      spriteConfig = buildSpriteConfig(config.petzPack);
    }
    if (!spriteConfig) {
      console.warn("[EnginePetz] No spriteConfig or petzPack in config");
      return null;
    }

    // Preload images
    const urls = new Set();
    for (const key of Object.keys(spriteConfig)) {
      const val = spriteConfig[key];
      if (val && Array.isArray(val.frames)) {
        for (const f of val.frames) urls.add(f);
      }
    }


    const creature = new PetzCreature(specId, spriteConfig, config);

    // Apply initial position
    if (config.x != null) creature.x = config.x;
    if (config.y != null) creature.y = config.y;
    creature._applyPosition();

    // Apply snapshot for hot-swap
    if (config.snapshot) {
      if (config.snapshot.position) {
        creature.x = config.snapshot.position.x || creature.x;
        creature.y = config.snapshot.position.y || creature.y;
        creature._applyPosition();
      }
      if (config.snapshot.facing) {
        creature.facing = config.snapshot.facing === "left" ? "left" : "right";
      }
      if (config.snapshot.paused) creature.pause();
    }

    _creatures.set(specId, creature);
    return new PetzAdapter(creature);
  }

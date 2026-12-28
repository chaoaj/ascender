/*
 * Ascender: the p5.js sketch.
 *
 * HTML buttons hold every number and control. p5 looks up where those
 * elements are on the page and paints the dice, slot plates and rope behind
 * them. Because CSS decides the layout, the drawing follows it on any screen.
 */

// ---------- Game state ----------

let slots = Ascender.emptySlots();
let dice = null;      // [2, 6] after a roll, null while waiting for one
let numbers = [];     // the numbers that roll can make
let chosen = null;    // which one the player picked
let lastMove = null;  // what Undo puts back; cleared by the next roll
let rolling = false;
let rolls = [];       // every roll placed so far, in order
let finished = null;  // the result of this game once it ends (see results.js)
let highScore = HighScore.load(); // the best result on this device, or null

// ---------- Animation state (times are from millis) ----------

const ROLL_MS = 700;
const ROPE_MS = 350;
let rollStarted = 0;
let rollTimer;
let ropeStarted = -Infinity;
let ropeSlot = -1;        // slot whose ropes are growing in
let finishStarted = -Infinity;
let colors = {};

const byId = (id) => document.getElementById(id);
const stage = byId("stage");
const boardEl = byId("board");
const rollButton = byId("roll-button");
const undoButton = byId("undo-button");
const shareButton = byId("share-button");
const choiceButtons = [...document.querySelectorAll(".choice")];
const dieEls = [...document.querySelectorAll(".die")];
const slotButtons = makeSlotButtons();

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

// ---------- p5 ----------

function setup() {
  createCanvas(stage.clientWidth, stage.clientHeight).parent("canvas-holder");
  readColors();
  noLoop();
  updatePage();

  // Redraw whenever CSS moves things: rotation, zoom, larger text.
  const watcher = new ResizeObserver(fitCanvas);
  [stage, boardEl, byId("tray")].forEach((el) => watcher.observe(el));
  document.fonts.ready.then(fitCanvas);
  darkScheme.addEventListener("change", () => {
    readColors();
    redraw();
  });
}

function fitCanvas() {
  if (width !== stage.clientWidth || height !== stage.clientHeight) {
    resizeCanvas(stage.clientWidth, stage.clientHeight, true);
  }
  redraw();
}

function draw() {
  clear();
  const climb = Ascender.longestClimb(slots);
  drawDice();
  drawRoute(climb);
  drawPlates(climb);
  drawFinish(climb);
  if (!isAnimating()) noLoop();
}

function isAnimating() {
  return rolling
    || millis() - ropeStarted < ROPE_MS
    || millis() - finishStarted < finishLength();
}

function readColors() {
  const css = getComputedStyle(document.documentElement);
  for (const name of ["wall", "plate", "hollow", "ink", "edge", "rope", "best"]) {
    colors[name] = css.getPropertyValue("--" + name).trim();
  }
}

// Where an HTML element sits, in canvas coordinates.
function boxOf(el) {
  const s = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return {
    x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height,
    cx: r.left - s.left + r.width / 2, cy: r.top - s.top + r.height / 2,
  };
}

// ---------- Drawing: dice ----------

const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function drawDice() {
  dieEls.forEach((el, i) => {
    const box = boxOf(el);
    const size = box.w * 0.92;
    let face = dice ? dice[i] : 0;
    let turn = 0;
    let lift = 0;

    if (rolling) {
      const t = constrain((millis() - rollStarted) / ROLL_MS, 0, 1);
      const left = pow(1 - t, 2); // fast at first, then settles
      turn = (i ? -1 : 1) * left * TWO_PI;
      lift = abs(sin(t * PI * 2)) * left * 16;
      if (t < 0.8) face = 1 + ((floor(millis() / 80) + i * 2) % 6);
    }

    push();
    translate(box.cx, box.cy - lift);
    rotate(turn);
    rectMode(CENTER);
    stroke(face ? colors.ink : colors.edge);
    strokeWeight(2);
    fill(face ? colors.plate : colors.hollow);
    rect(0, 0, size, size, size * 0.2);
    noStroke();
    fill(colors.ink);
    for (const [px, py] of PIPS[face] || []) {
      circle(px * size * 0.26, py * size * 0.26, size * 0.17);
    }
    pop();
  });
}

// ---------- Drawing: slots ----------

function drawPlates(climb) {
  slotButtons.forEach((button, i) => {
    const box = boxOf(button);
    const filled = slots[i] != null;
    const best = filled && inClimb(climb, i);
    strokeWeight(filled ? 2.5 : 1.5);
    stroke(best ? colors.best : filled ? colors.ink : colors.edge);
    fill(best ? colors.best : filled ? colors.plate : colors.hollow);
    rect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, 11);
  });
}

function inClimb(climb, i) {
  return i >= climb.start && i < climb.start + climb.length;
}

// ---------- Drawing: rope ----------

function drawRoute(climb) {
  for (let i = 0; i < slots.length - 1; i++) {
    const path = pathAfter(i);
    const link = Ascender.linkAfter(slots, i);

    if (link === "open") {
      drawDots(path);
      continue;
    }

    const growing = i === ropeSlot || i + 1 === ropeSlot;
    const grown = growing ? constrain((millis() - ropeStarted) / ROPE_MS, 0, 1) : 1;

    if (link === "break") {
      drawBreak(path);
    } else {
      const best = inClimb(climb, i) && inClimb(climb, i + 1);
      drawRope(path, grown, best ? colors.best : colors.rope, best ? 9 : 5);
    }
  }
}

// The path from slot i to slot i + 1, as closely spaced points.
// Inside a column it is a short drop. From the foot of one column to the top
// of the next it loops through the gutter between them.
function pathAfter(i) {
  const a = boxOf(slotButtons[i]);
  const b = boxOf(slotButtons[i + 1]);
  const foot = a.y + a.h;
  if ((i + 1) % Ascender.ROWS !== 0) {
    return spacedPoints([[a.cx, foot], [b.cx, b.y]]);
  }
  const gutter = (a.x + a.w + b.x) / 2;
  const loop = 12;
  return spacedPoints(roundCorners([
    [a.cx, foot], [a.cx, foot + loop], [gutter, foot + loop],
    [gutter, b.y - loop], [b.cx, b.y - loop], [b.cx, b.y],
  ], 10));
}

function roundCorners(points, radius) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const before = toward(points[i], points[i - 1], radius);
    const after = toward(points[i], points[i + 1], radius);
    for (let t = 0; t <= 1; t += 0.2) {
      const u = 1 - t;
      out.push([
        u * u * before[0] + 2 * u * t * px + t * t * after[0],
        u * u * before[1] + 2 * u * t * py + t * t * after[1],
      ]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// A point up to `distance` along the way from one point to another,
// never past halfway, so neighbouring corners cannot overlap.
function toward(from, to, distance) {
  const d = dist(from[0], from[1], to[0], to[1]);
  const t = d === 0 ? 0 : min(distance / d, 0.5);
  return [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
}

// Points about 1 pixel apart, so "half the points" is "half the length".
function spacedPoints(corners) {
  const out = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[i + 1];
    const steps = max(1, round(dist(x1, y1, x2, y2)));
    for (let s = 0; s < steps; s++) {
      out.push([lerp(x1, x2, s / steps), lerp(y1, y2, s / steps)]);
    }
  }
  out.push(corners[corners.length - 1]);
  return out;
}

function drawDots(path) {
  noStroke();
  fill(colors.edge);
  for (let p = 5; p < path.length - 2; p += 6) circle(path[p][0], path[p][1], 2.6);
}

function drawRope(path, amount, ropeColor, thickness) {
  const end = floor((path.length - 1) * amount);
  strokePath(path, 0, end, ropeColor, thickness);

  // Slanted strands give it a twist.
  stroke(colors.wall);
  strokeWeight(1.3);
  const half = thickness / 2 - 1;
  for (let p = 3; p < end - 1; p += 6) {
    const [x, y] = path[p];
    const angle = atan2(path[p + 1][1] - y, path[p + 1][0] - x) + PI / 4;
    line(x - cos(angle) * half, y - sin(angle) * half, x + cos(angle) * half, y + sin(angle) * half);
  }
}

function drawBreak(path) {
  const middle = floor(path.length / 2);
  if (path.length > 40) {
    strokePath(path, 0, middle - 13, colors.edge, 3);
    strokePath(path, middle + 13, path.length - 1, colors.edge, 3);
  }
  const [x, y] = path[middle];
  stroke(colors.ink);
  strokeWeight(3);
  line(x - 5, y - 5, x + 5, y + 5);
  line(x + 5, y - 5, x - 5, y + 5);
}

function strokePath(path, from, to, pathColor, thickness) {
  noFill();
  stroke(pathColor);
  strokeWeight(thickness);
  strokeCap(SQUARE);
  beginShape();
  for (let p = from; p <= to; p++) vertex(path[p][0], path[p][1]);
  endShape();
  strokeCap(ROUND);
}

// ---------- Drawing: the finish ----------

const FINISH_STEP_MS = 130;

function finishLength() {
  return Ascender.longestClimb(slots).length * FINISH_STEP_MS + 300;
}

// When the last slot is filled, a ring runs up the longest climb.
function drawFinish(climb) {
  const elapsed = millis() - finishStarted;
  if (elapsed >= finishLength()) return;
  for (let step = 0; step < climb.length; step++) {
    const t = (elapsed - step * FINISH_STEP_MS) / 400;
    if (t < 0 || t > 1) continue;
    const box = boxOf(slotButtons[climb.start + step]);
    const grow = sin(t * PI) * 5;
    noFill();
    stroke(colors.best);
    strokeWeight(3);
    rect(box.x - grow, box.y - grow, box.w + grow * 2, box.h + grow * 2, 11 + grow);
  }
}

// ---------- Playing ----------

rollButton.addEventListener("click", () => {
  if (isFinished()) return startNewGame();
  if (rolling) return;
  if (dice) {
    say(chosen == null ? "Choose a number first." : `Place ${chosen} in an empty slot first.`);
    return;
  }
  dice = [Ascender.rollDie(), Ascender.rollDie()];
  numbers = [];
  chosen = null;
  lastMove = null;
  if (reducedMotion.matches) return finishRoll();
  rolling = true;
  rollStarted = millis();
  updatePage();
  loop();
  rollTimer = setTimeout(finishRoll, ROLL_MS);
});

function finishRoll() {
  rolling = false;
  numbers = Ascender.numbersFrom(...dice);
  if (numbers.length === 1) {
    chosen = numbers[0];
    say(`Double ${dice[0]}. Your number is ${chosen}. Pick an empty slot.`);
  } else {
    say(`You rolled ${dice[0]} and ${dice[1]}. Choose ${numbers[0]} or ${numbers[1]}.`);
  }
  updatePage();
  if (chosen == null) moveFocus(choiceButtons[0]);
  else focusSlot(firstEmptySlot());
}

choiceButtons.forEach((button, i) => {
  button.addEventListener("click", () => {
    chosen = numbers[i];
    say(`Placing ${chosen}. Pick an empty slot.`);
    updatePage();
    focusSlot(firstEmptySlot());
  });
});

byId("choices").addEventListener("keydown", (event) => {
  const step = { ArrowLeft: 0, ArrowUp: 0, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (step === undefined || choiceButtons[step].hidden) return;
  event.preventDefault();
  choiceButtons[step].focus();
});

function placeIn(i) {
  if (isFinished() || rolling) return;
  if (slots[i] != null) return say(`Slot ${i + 1} already holds ${slots[i]}. Pick an empty slot.`);
  if (!dice) return say("Roll the dice first.");
  if (chosen == null) return say(`Choose ${numbers[0]} or ${numbers[1]} first.`);

  lastMove = { slot: i, dice, numbers, chosen, highScore };
  slots[i] = chosen;
  rolls.push(dice);
  dice = null;
  numbers = [];
  chosen = null;

  if (!reducedMotion.matches) {
    ropeSlot = i;
    ropeStarted = millis();
  }

  const climb = Ascender.longestClimb(slots);
  if (isFinished()) {
    finishGame(climb);
  } else {
    say(`${slots[i]} placed in slot ${i + 1}. Longest climb: ${describeClimb(climb)}. Roll again.`);
  }
  moveFocus(rollButton);
  updatePage();
  loop();
}

function finishGame(climb) {
  finished = { date: new Date().toISOString(), slots: [...slots], rolls: [...rolls] };
  const isBest = climb.length > scoreOf(highScore);
  if (isBest) setHighScore(finished);
  if (!reducedMotion.matches) finishStarted = millis();
  const praise = climb.length === Ascender.SLOT_COUNT ? "A perfect climb! " : "";
  say(`${praise}Final score: ${climb.length}. Longest climb: ${describeClimb(climb)}.${isBest ? " That is your new high score." : ""}`);
}

undoButton.addEventListener("click", () => {
  if (!lastMove) return say("Nothing to undo. You can undo a placement until you roll again.");
  slots[lastMove.slot] = null;
  rolls.pop();
  finished = null;
  ({ dice, numbers, chosen } = lastMove);
  if (lastMove.highScore !== highScore) setHighScore(lastMove.highScore);
  finishStarted = -Infinity;
  const slot = lastMove.slot;
  lastMove = null;
  say(`Took ${chosen} back out of slot ${slot + 1}. Pick an empty slot${numbers.length > 1 ? " or change your number" : ""}.`);
  updatePage();
  focusSlot(slot);
});

function startNewGame() {
  clearTimeout(rollTimer);
  rolling = false;
  slots = Ascender.emptySlots();
  rolls = [];
  finished = null;
  dice = null;
  numbers = [];
  chosen = null;
  lastMove = null;
  finishStarted = -Infinity;
  setSlotTabStop(0);
  say("New game. Roll the dice to start.");
  updatePage();
  moveFocus(rollButton);
}

function setHighScore(result) {
  highScore = result;
  HighScore.save(result);
}

function isFinished() {
  return Ascender.filledCount(slots) === Ascender.SLOT_COUNT;
}

function firstEmptySlot() {
  return slots.indexOf(null);
}

function describeClimb(climb) {
  const first = climb.start + 1;
  if (climb.length === 1) return `1 slot (slot ${first})`;
  return `${climb.length} slots (slot ${first} to slot ${climb.start + climb.length})`;
}

// ---------- Keeping the HTML up to date ----------

function makeSlotButtons() {
  return Ascender.emptySlots().map((_, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "slot";
    button.tabIndex = i === 0 ? 0 : -1;
    // The hidden words are for screen readers: "Slot 5, 43, in your longest climb".
    button.innerHTML = `
      <span class="visually-hidden">Slot </span><span class="place">${i + 1}</span><span
      class="visually-hidden">, </span><span class="value"></span><span class="visually-hidden note"></span>`;
    button.addEventListener("click", () => {
      setSlotTabStop(i);
      placeIn(i);
    });
    boardEl.append(button);
    return button;
  });
}

function updatePage() {
  const climb = Ascender.longestClimb(slots);
  const waitingToRoll = !dice && !rolling;

  slotButtons.forEach((button, i) => {
    const filled = slots[i] != null;
    const best = filled && inClimb(climb, i);
    const ready = !filled && chosen != null;
    button.classList.toggle("filled", filled);
    button.classList.toggle("best", best);
    button.classList.toggle("ready", ready);
    button.querySelector(".value").textContent = filled ? slots[i] : "";
    button.setAttribute("aria-disabled", String(!ready));
    button.querySelector(".note").textContent = slotNote(i, best);
  });

  const rolled = dice && !rolling;
  byId("dice").setAttribute("aria-label",
    rolling ? "Dice, rolling" : rolled ? `Dice showing ${dice[0]} and ${dice[1]}` : "Dice, not rolled yet");

  choiceButtons.forEach((button, i) => {
    button.disabled = numbers.length === 0;
    button.hidden = numbers.length === 1 && i === 1;
    button.textContent = numbers[i] ?? "";
    button.setAttribute("aria-pressed", String(chosen != null && numbers[i] === chosen));
    // An empty button still needs a name for screen readers.
    if (numbers.length) button.removeAttribute("aria-label");
    else button.setAttribute("aria-label", `Number choice ${i + 1}, roll first`);
  });

  rollButton.textContent = isFinished() ? "Play again" : "Roll dice";
  rollButton.setAttribute("aria-disabled", String(!waitingToRoll));
  undoButton.setAttribute("aria-disabled", String(!lastMove));
  shareButton.hidden = !finished;

  byId("score-climb").textContent = climb.length;
  byId("score-filled").textContent = `${Ascender.filledCount(slots)} of ${Ascender.SLOT_COUNT}`;
  byId("score-none").hidden = Boolean(highScore);
  byId("high-button").hidden = !highScore;
  if (highScore) {
    byId("high-button").textContent = `${scoreOf(highScore)} on ${formatDate(highScore, { month: "short", day: "numeric" })}`;
  }
  redraw();
}

// Says in words what the rope and colors show.
function slotNote(i, best) {
  if (slots[i] == null) return "empty";
  let note = "";
  if (i > 0 && Ascender.linkAfter(slots, i - 1) === "break") note += `, breaks the climb from slot ${i}`;
  if (best) note += ", in your longest climb";
  return note;
}

// The status line is a live region, so screen readers speak it too.
function say(message) {
  byId("status").textContent = message;
}

// ---------- Keyboard and focus ----------

let usingKeyboard = false;
document.addEventListener("keydown", () => { usingKeyboard = true; }, true);
document.addEventListener("pointerdown", () => { usingKeyboard = false; }, true);

// Focus follows the turn so keyboard players never have to hunt for the next
// step. Touch and mouse players should not see the page jump, so don't scroll.
function moveFocus(el) {
  el.focus({ preventScroll: !usingKeyboard });
}

function focusSlot(i) {
  setSlotTabStop(i);
  moveFocus(slotButtons[i]);
}

// Only one slot is a Tab stop at a time; arrow keys reach the others.
function setSlotTabStop(i) {
  slotButtons.forEach((button, n) => { button.tabIndex = n === i ? 0 : -1; });
}

boardEl.addEventListener("keydown", (event) => {
  const i = slotButtons.indexOf(event.target);
  if (i < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "Escape" && numbers.length > 1) {
    event.preventDefault();
    choiceButtons[numbers.indexOf(chosen) === 1 ? 1 : 0].focus();
    return;
  }
  const last = Ascender.SLOT_COUNT - 1;
  const target = {
    ArrowUp: i - 1, ArrowDown: i + 1,
    ArrowLeft: i - Ascender.ROWS, ArrowRight: i + Ascender.ROWS,
    Home: 0, End: last,
  }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  if (target >= 0 && target <= last) focusSlot(target);
});

// ---------- Sharing and high score ----------

shareButton.addEventListener("click", () => share(finished, byId("status"), "Result"));

byId("high-button").addEventListener("click", () => {
  const rows = resultDetails(highScore).map(([label, value]) => {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    row.append(dt, dd);
    return row;
  });
  byId("high-details").replaceChildren(...rows);
  byId("high-status").textContent = "";
  byId("high-dialog").showModal();
});

byId("high-share-button").addEventListener("click", () => share(highScore, byId("high-status"), "High score"));

// Copies a result, then says so in the given live region. If the browser
// refuses, shows the text so the player can copy it by hand.
async function share(result, statusEl, name) {
  const text = resultText(result);
  statusEl.textContent = ""; // so a second copy is announced again
  if (await copyText(text)) {
    statusEl.textContent = `${name} copied. Paste it into an email.`;
    return;
  }
  const box = byId("copy-text");
  box.value = text;
  byId("copy-dialog").showModal();
  box.focus();
  box.select();
}

// ---------- Dialogs ----------

byId("help-button").addEventListener("click", () => byId("help-dialog").showModal());

byId("new-button").addEventListener("click", () => {
  const underway = !isFinished() && (dice || Ascender.filledCount(slots) > 0);
  if (!underway) return startNewGame();
  byId("restart-dialog").returnValue = "";
  byId("restart-dialog").showModal();
});

byId("restart-dialog").addEventListener("close", () => {
  if (byId("restart-dialog").returnValue === "restart") startNewGame();
});

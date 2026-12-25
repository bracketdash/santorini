const S = window.Santorini;
const STORAGE_KEY = "santorini";
const COLOR_CLASS = { b: "ps-dot--blue", r: "ps-dot--red" };
const LEVEL_NAME = ["ground", "level 1", "level 2", "level 3", "dome"];

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const brushesEl = document.getElementById("brushes");

let brush = "h";     // what a tap changes while the board is being edited: "h" for the towers, "b" or "r" for workers
let lastPut = -1;    // the worker put down last while editing
let scores = null;   // every move with its score, best first, for the position shown
let picked = -1;     // the square of the worker being moved
let stepped = -1;    // where it's going, while the square to build on is being picked
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: { h: minnie.editing.state.h, p: minnie.editing.state.p, w: "", why: "" }, player: minnie.editing.player } : current(minnie));

/** Can the edited board be kept? One that's just as it was always can. */
function canKeep(minnie) {
  const { state } = current(minnie);
  return S.isBoard(minnie.editing.state.h, minnie.editing.state.p) || (minnie.editing.state.h === state.h && minnie.editing.state.p.join() === state.p.join());
}

/* ---------- the keyboard ---------- */

// Arrow keys go to the next place that can be used, and the keyboard keeps its place when one turns off.
const keys = Playset.grid.keys(boardEl, { cells: () => cells, cols: 5 });

/* ---------- drawing ---------- */

function buildBoard() {
  cells = Array.from({ length: S.SIZE }, (_, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain square";
    el.dataset.i = i;
    el.innerHTML = '<span class="tower" aria-hidden="true"><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="cap"></i></span><span class="ps-dot"></span><span class="level" aria-hidden="true"></span>';
    boardEl.appendChild(el);
    return el;
  });
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = S.symbolOf(player);
  const over = !minnie.editing && S.isOver(state);
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const moves = minnie.editing || over || aiTurn ? [] : S.getMoves(state, player);
  const placing = !minnie.editing && !over && S.isPlacing(state);
  const best = !minnie.editing && !over && picked < 0 && scores ? scores[0].move : null;

  // Once a worker's step is picked, it's shown there while you choose where to build.
  const workers = stepped >= 0 ? state.p.map((i) => (i === picked ? stepped : i)) : state.p;
  const movable = new Set(placing ? [] : moves.map((m) => m.from));
  const targets = new Set(placing ? moves.map((m) => m.place)
    : stepped >= 0 ? moves.filter((m) => m.from === picked && m.to === stepped).map((m) => m.build)
    : picked >= 0 ? moves.filter((m) => m.from === picked).map((m) => m.to) : []);

  // The last move, until the next one is being picked.
  const last = (!minnie.editing && picked < 0 && S.lastMove(minnie.history)) || {};

  cells.forEach((el, i) => {
    const height = +state.h[i], who = S.workerAt(workers, i);
    const ghost = !who && best && (i === best.to || i === best.place);
    const buildHere = !!best && best.build === i;
    el.children[1].className = `ps-dot${who ? ` ${COLOR_CLASS[who]}` : ghost ? ` ps-dot--ghost is-suggested ${COLOR_CLASS[s]}` : " none"}${best && i === best.from ? " is-suggested" : ""}`;
    el.children[2].textContent = height && height < S.DOME ? height : "";
    el.dataset.h = height;
    el.classList.toggle("is-picked", i === (stepped >= 0 ? stepped : picked));
    el.classList.toggle("target", targets.has(i) && !placing);
    el.classList.toggle("to-build", stepped >= 0 && targets.has(i));
    el.classList.toggle("best-build", buildHere);
    el.classList.toggle("last", [last.place, last.from, last.to, last.build].includes(i));
    const tappable = !!minnie.editing || targets.has(i) || movable.has(i) || i === stepped;
    el.disabled = !tappable;
    el.tabIndex = tappable ? 0 : -1;
    let label = `${"abcde"[i % 5]}${5 - Math.floor(i / 5)}: ${LEVEL_NAME[height]}${who ? `, ${S.NAMES[who].toLowerCase()} worker` : ""}`;
    if (minnie.editing) label += ", tap to change";
    else if (i === stepped) label += ", tap to take the step back";
    else if (stepped >= 0 && targets.has(i)) label += ", build here";
    else if (picked >= 0 && targets.has(i)) label += ", move here";
    else if (best) {
      if (i === best.place) label += ", best place";
      if (i === best.from) label += ", best move: this worker";
      if (i === best.to) label += ", best move: to here";
      if (buildHere) label += ", best move: then build here";
    }
    if (i === last.place) label += ", placed last";
    if (i === last.from) label += ", last move: from here";
    if (i === last.to) label += ", last move: to here";
    if (i === last.build) label += ", last move: built here";
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);
  brushesEl.hidden = !minnie.editing;
  if (minnie.editing) brushesEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.brush === brush)));

  statusEl.classList.toggle("is-over", over);
  if (over) statusEl.textContent = `${S.NAMES[state.w]} wins!`;
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${S.NAMES[s]} to ${placing ? "place a worker" : stepped >= 0 ? "build" : "move"}`;

  hintEl.textContent = hintText(minnie, state, player, { over, aiTurn, placing });
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = `${S.NAMES[S.symbolOf(S.other(player))]}'s turn instead`;
  // The workers go down in a set order. A side that's stuck might not have been the one to move.
  turnEl.disabled = aiTurn || placing || (over && state.why === "up");
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = minnie.editing ? !canKeep(minnie) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  keys.keep();
}

function hintText(minnie, state, player, { over, aiTurn, placing }) {
  const me = S.NAMES[S.symbolOf(player)], them = S.NAMES[S.symbolOf(S.other(player))];
  if (minnie.editing) {
    if (minnie.editing.state.p.includes(-1)) return "Each side needs two workers. Pick a color above, then tap where its workers are.";
    if (!canKeep(minnie)) return "A worker can't be on level 3 or a dome, as the game would be over.";
    return brush === "h" ? "Tap a square to build it up a level: 1, 2, 3, dome, then back to the ground. Tap Done when it all matches yours."
      : "Tap a square to put a worker there, or tap a worker to take it off. Tap Done when it all matches yours.";
  }
  if (over) {
    const how = state.why === "up" ? `${S.NAMES[state.w]} reached level 3` : `${S.NAMES[S.enemy(state.w)]} can't move`;
    return `${how}. Undo a move, edit the board or start a new game.`;
  }
  if (aiTurn) return `MinnieMax is choosing ${me}'s ${placing ? "place" : "move"}…`;
  if (stepped >= 0) return "Now tap a square to build on, or tap the worker to take the step back.";
  if (picked >= 0) return "Tap where to move it, or tap another worker.";
  const playing = !minnie.shouldShowBestMove();
  if (playing) return placing ? "Tap a square to put a worker there." : "Your move: tap a worker, then where to move it, then where to build.";
  if (!scores) return "Thinking…";
  const { outcome, moves } = MinnieMax.readScore(scores[0], S.WIN);
  const { move, depth } = scores[0];
  if (placing) return `Best place, looking ${depth === 1 ? "1 move" : `${depth} moves`} ahead: the faint worker. Tap any square to put one there.`;
  const mine = Math.ceil(moves / 2);
  const step = "move the ringed worker to the faint one";
  if (move.build < 0) return `${me} wins now: ${step}, up on level 3.`;
  const height = +state.h[move.build];
  const what = `${step}, then ${height === S.TOP ? "put a dome" : `build level ${height + 1}`} on the dashed square`;
  if (outcome === "win") return mine <= 1 ? `${me} wins now: ${what}. ${them} can't move.` : `Best move: ${what}. ${me} can force a win in ${mine} moves.`;
  if (outcome === "lose") return `${them} can force a win from here. Best try: ${what}.`;
  return `Best move, looking ${depth === 1 ? "1 move" : `${depth} moves`} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let played = null; // the move just tapped in, for animate()
let seen = null;   // the last step drawn, so only a new move is animated
let moving = [];   // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the board is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
}

const STEP = 380;

/** Slide a worker from one square to the next, a little bigger on the way if it's climbing or dropping down. */
function step(state, from, to) {
  const x = cells[from].offsetLeft - cells[to].offsetLeft, y = cells[from].offsetTop - cells[to].offsetTop;
  const lift = state.h[from] === state.h[to] ? 1 : 1.25;
  run(cells[to].children[1], [
    { transform: `translate(${x}px, ${y}px)`, zIndex: 3 },
    { transform: `translate(${x / 2}px, ${y / 2}px) scale(${lift})`, zIndex: 3 },
    { transform: "none", zIndex: 3 },
  ], { duration: STEP, easing: "ease-in-out" });
}

/**
 * Show the last move happening: the worker steps, then the new level goes on. The board underneath is
 * already up to date. Only for a new move, not for Undo, editing or a reload.
 */
function animate(minnie) {
  const { history } = minnie;
  const now = history[history.length - 1], before = history[history.length - 2];
  if (now === seen) return; // only a setting changed
  const isNew = !!before && before === seen, mine = played;
  seen = now;
  played = null;
  stopMoving();
  if (!isNew || isCalm()) return;
  const move = mine ? mine.move : S.lastMove(history);
  if (!move) return; // the board was edited, or the turn handed over
  const LAND = 260;
  if (move.place !== undefined) {
    run(cells[move.place].children[1], [{ transform: "scale(1.7)", opacity: 0 }, { transform: "none" }], { duration: LAND, easing: "ease-in" });
    minnie.minMoveTime = (LAND + 300) / rate();
    return;
  }
  const wait = mine && mine.stepped ? 0 : STEP + 80; // your own step was shown when you tapped it
  if (wait) step(before.state, move.from, move.to);
  if (move.build >= 0) {
    const [tower, , level] = cells[move.build].children, height = +now.state.h[move.build];
    run(tower.children[height - 1], [{ transform: "scale(1.6)", opacity: 0 }, { transform: "none" }], { delay: wait, duration: LAND, easing: "ease-in" });
    run(level, [{ opacity: 0 }, { opacity: 0 }], { duration: wait + LAND - 1 }); // the number is the new one, so it waits for the level
  }
  minnie.minMoveTime = (wait + LAND + 300) / rate(); // MinnieMax's next move waits for this one to play out
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  picked = stepped = -1;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  if (minnie.editing || minnie.isAiTurn()) return false;
  const { state, player } = current(minnie);
  if (!S.isLegal(state, player, move)) return false;
  const next = S.getNextState(state, player, move);
  played = { move, stepped: stepped >= 0 && stepped === move.to }; // is the worker there already?
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

/** A tap on the board while playing: place a worker, or pick one, then where it goes, then where it builds. */
function tap(minnie, i) {
  if (minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (S.isPlacing(state)) return play(minnie, { place: i });
  const moves = S.getMoves(state, player);
  if (stepped >= 0) {
    if (i !== stepped) return play(minnie, { from: picked, to: stepped, build: i });
    stepped = -1; // think again about where to go
    stopMoving();
    return render(minnie);
  }
  if (picked >= 0 && i !== picked) {
    const there = moves.filter((m) => m.from === picked && m.to === i);
    if (there.length && there[0].build < 0) return play(minnie, there[0]);
    if (there.length) {
      stepped = i;
      render(minnie);
      stopMoving();
      if (!isCalm()) step(state, picked, i);
      return;
    }
  }
  picked = picked !== i && moves.some((m) => m.from === i) ? i : -1;
  render(minnie);
}

/** A tap on the board while editing: raise a tower, or put down or take off a worker. */
function paint(minnie, i) {
  if (brush === "h") minnie.editing.state.h = minnie.editing.state.h.slice(0, i) + ((+minnie.editing.state.h[i] + 1) % (S.DOME + 1)) + minnie.editing.state.h.slice(i + 1);
  else {
    const was = S.workerAt(minnie.editing.state.p, i);
    const p = minnie.editing.state.p.map((at) => (at === i ? -1 : at));
    if (was !== brush) {
      // A third worker of one color takes the place of the one put down longest ago.
      const slots = brush === "b" ? [0, 1] : [2, 3];
      let slot = slots.find((k) => p[k] < 0);
      if (slot === undefined) slot = slots.includes(lastPut) ? slots.find((k) => k !== lastPut) : slots[0];
      p[slot] = i;
      lastPut = slot;
    }
    minnie.editing.state.p = p;
  }
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (minnie.editing) return minnie.switchTurn();
  const { state, player } = current(minnie);
  minnie.switchTurn(S.stateFor(state.h, state.p, S.other(player)));
}

function startEditing(minnie) {
  brush = "h";
  lastPut = -1;
  minnie.startEditing();
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  if (!canKeep(minnie)) return;
  const { state } = current(minnie);
  const { h } = minnie.editing.state, p = S.tidy(minnie.editing.state.p);
  minnie.editing.state.p = p;
  // While workers are going down, or once one is up on level 3, the board says whose turn it is.
  if (h === state.h && p.join() === state.p.join() && (S.isPlacing(state) || state.why === "up")) minnie.cancelEditing();
  else minnie.stopEditing(S.stateFor(h, p, minnie.editing.player));
}

buildBoard();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This trainer is for finding good moves. It isn't a replacement for Santorini, so the best move always shows. To play without it, get the real game.",
  initialState: S.initialState(),
  getMoves: ({ state, player }) => S.getMoves(state, player),
  getNextState: ({ state, player, move }) => S.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => S.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => S.isOver(state),
  getStateKey: ({ state, player }) => S.keyOf(state, player),
  isValidState: ({ state }) => S.isValid(state),
  onChange: ({ minnie }) => {
    think(minnie);
    animate(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const sq = e.target.closest(".square");
      if (sq) (minnie.editing ? paint : tap)(minnie, Number(sq.dataset.i));
    });
    brushesEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-brush]");
      if (!b || !minnie.editing) return;
      brush = b.dataset.brush;
      render(minnie);
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", stopMoving);
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : startEditing(minnie)));
    window.SantoriniApp = {
      minnie, play, tap,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get picked() { return picked; },
    };
  },
});

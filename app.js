const S = window.Santorini;
const STORAGE_KEY = "santorini";
const COLOR_CLASS = { b: "ps-dot--blue", r: "ps-dot--red" };
const LEVEL_NAME = ["ground", "level 1", "level 2", "level 3", "dome"];

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const brushesEl = document.getElementById("brushes");

let scores = null;   // every move with its score, best first, for the position shown
let editing = null;  // { h, p, player, brush, top, length } while the board is being edited
let picked = -1;     // the square of the worker being moved
let stepped = -1;    // where it's going, while the square to build on is being picked
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (editing ? { state: { h: editing.h, p: editing.p, w: "", why: "" }, player: editing.player } : current(minnie));

/** Can the edited board be kept? One that's just as it was always can. */
function canKeep(minnie) {
  const { state } = current(minnie);
  return S.isBoard(editing.h, editing.p) || (editing.h === state.h && editing.p.join() === state.p.join());
}

/* ---------- the keyboard's place ---------- */

// A square can't hold the keyboard's focus while it's disabled (once played, or on MinnieMax's
// turn), so the last one used with the keyboard is remembered, and gets the focus back.
let keyboardAt = null;
boardEl.addEventListener("keydown", (e) => { keyboardAt = e.target; });
document.addEventListener("focusin", (e) => { if (keyboardAt) keyboardAt = boardEl.contains(e.target) ? e.target : null; });
document.addEventListener("pointerdown", () => { keyboardAt = null; });

/** If the focus was lost from the board, give it to the nearest square that can take it. */
function keepKeyboardPlace(els, cols) {
  const at = els.indexOf(keyboardAt);
  const now = document.activeElement;
  if (at < 0 || (now && now !== document.body && !now.disabled)) return;
  const far = (i) => Math.hypot(Math.floor(i / cols) - Math.floor(at / cols), (i % cols) - (at % cols));
  let to = -1;
  els.forEach((el, i) => { if (!el.disabled && el.tabIndex >= 0 && (to < 0 || far(i) < far(to))) to = i; });
  if (to >= 0) els[to].focus({ preventScroll: true });
}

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

/** What the best move's score means for the player making it, and how soon. */
function verdict(entry) {
  const kind = S.outcome(entry.score);
  const plies = kind === "even" ? 0 : entry.depth - (Math.abs(entry.score) - S.WIN);
  return { kind, plies };
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = S.symbolOf(player);
  const over = !editing && S.isOver(state);
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move
  const moves = editing || over || aiTurn ? [] : S.getMoves(state, player);
  const placing = !editing && !over && S.isPlacing(state);
  const best = !editing && !over && picked < 0 && scores && scores.length ? scores[0].move : null;

  // Once a worker's step is picked, it's shown there while you choose where to build.
  const workers = stepped >= 0 ? state.p.map((i) => (i === picked ? stepped : i)) : state.p;
  const movable = new Set(placing ? [] : moves.map((m) => m.from));
  const targets = new Set(placing ? moves.map((m) => m.place)
    : stepped >= 0 ? moves.filter((m) => m.from === picked && m.to === stepped).map((m) => m.build)
    : picked >= 0 ? moves.filter((m) => m.from === picked).map((m) => m.to) : []);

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
    const tappable = !!editing || targets.has(i) || movable.has(i) || i === stepped;
    el.disabled = !tappable;
    el.tabIndex = tappable ? 0 : -1;
    let label = `${"abcde"[i % 5]}${5 - Math.floor(i / 5)}: ${LEVEL_NAME[height]}${who ? `, ${S.NAMES[who].toLowerCase()} worker` : ""}`;
    if (editing) label += ", tap to change";
    else if (i === stepped) label += ", tap to take the step back";
    else if (stepped >= 0 && targets.has(i)) label += ", build here";
    else if (picked >= 0 && targets.has(i)) label += ", move here";
    else if (best) {
      if (i === best.place) label += ", best place";
      if (i === best.from) label += ", best move: this worker";
      if (i === best.to) label += ", best move: to here";
      if (buildHere) label += ", best move: then build here";
    }
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!editing);
  brushesEl.hidden = !editing;
  if (editing) brushesEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.brush === editing.brush)));

  statusEl.classList.toggle("is-over", over);
  if (over) statusEl.textContent = `${S.NAMES[state.w]} wins!`;
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${S.NAMES[s]} to ${placing ? "place a worker" : stepped >= 0 ? "build" : "move"}`;

  hintEl.textContent = hintText(minnie, state, player, { over, aiTurn, placing });
  turnEl.textContent = `${S.NAMES[S.symbolOf(S.other(player))]}'s turn instead`;
  // The workers go down in a set order. A side that's stuck might not have been the one to move.
  turnEl.disabled = aiTurn || placing || (over && state.why === "up");
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = editing ? !canKeep(minnie) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  keepKeyboardPlace(cells, 5);
}

function hintText(minnie, state, player, { over, aiTurn, placing }) {
  const me = S.NAMES[S.symbolOf(player)], them = S.NAMES[S.symbolOf(S.other(player))];
  if (editing) {
    if (editing.p.includes(-1)) return "Each side needs two workers. Pick a color above, then tap where its workers are.";
    if (!canKeep(minnie)) return "A worker can't be on level 3 or a dome, as the game would be over.";
    return editing.brush === "h" ? "Tap a square to build it up a level: 1, 2, 3, dome, then back to the ground. Tap Done when it all matches yours."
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
  if (!scores.length) return "";
  const { kind, plies } = verdict(scores[0]);
  const { move, depth } = scores[0];
  if (placing) return `Best place, looking ${depth === 1 ? "1 move" : `${depth} moves`} ahead: the faint worker. Tap any square to put one there.`;
  const mine = Math.ceil(plies / 2);
  const step = "move the ringed worker to the faint one";
  if (move.build < 0) return `${me} wins now: ${step}, up on level 3.`;
  const height = +state.h[move.build];
  const what = `${step}, then ${height === S.TOP ? "put a dome" : `build level ${height + 1}`} on the dashed square`;
  if (kind === "win") return mine <= 1 ? `${me} wins now: ${what}. ${them} can't move.` : `Best move: ${what}. ${me} can force a win in ${mine} moves.`;
  if (kind === "lose") return `${them} can force a win from here. Best try: ${what}.`;
  return `Best move, looking ${depth === 1 ? "1 move" : `${depth} moves`} ahead: ${what}.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  picked = stepped = -1;
  render(minnie);
  if (editing || !minnie.shouldShowBestMove()) return;
  const { state, player } = current(minnie);
  if (S.isOver(state)) return;
  minnie.getScoredMoves(state, player).then((scored) => {
    if (!scored || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
    scores = scored;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  if (editing || minnie.isAiTurn()) return false;
  const { state, player } = current(minnie);
  if (!S.isLegal(state, player, move)) return false;
  const next = S.getNextState(state, player, move);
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
    return render(minnie);
  }
  if (picked >= 0 && i !== picked) {
    const there = moves.filter((m) => m.from === picked && m.to === i);
    if (there.length && there[0].build < 0) return play(minnie, there[0]);
    if (there.length) {
      stepped = i;
      return render(minnie);
    }
  }
  picked = picked !== i && moves.some((m) => m.from === i) ? i : -1;
  render(minnie);
}

/** A tap on the board while editing: raise a tower, or put down or take off a worker. */
function paint(minnie, i) {
  const { brush } = editing;
  if (brush === "h") editing.h = editing.h.slice(0, i) + ((+editing.h[i] + 1) % (S.DOME + 1)) + editing.h.slice(i + 1);
  else {
    const was = S.workerAt(editing.p, i);
    const p = editing.p.map((at) => (at === i ? -1 : at));
    if (was !== brush) {
      // A third worker of one color takes the place of the one put down longest ago.
      const slots = brush === "b" ? [0, 1] : [2, 3];
      let slot = slots.find((k) => p[k] < 0);
      if (slot === undefined) slot = slots.includes(editing.last) ? slots.find((k) => k !== editing.last) : slots[0];
      p[slot] = i;
      editing.last = slot;
    }
    editing.p = p;
  }
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (editing) {
    editing.player = S.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  minnie.replaceState(S.stateFor(state.h, state.p, S.other(player)), S.other(player));
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  editing = { h: state.h, p: state.p.slice(), player, brush: "h", last: -1, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  if (!canKeep(minnie)) return;
  const { h, player } = editing, p = S.tidy(editing.p);
  const { state, player: was } = current(minnie);
  editing = null;
  if (h !== state.h || p.join() !== state.p.join()) minnie.pushState(S.stateFor(h, p, player), player);
  else if (player !== was && !S.isPlacing(state) && state.why !== "up") minnie.replaceState(S.stateFor(h, p, player), player);
  else if (minnie.isAiTurn()) minnie.replaceState(state, was); // nothing changed, but MinnieMax was given this side meanwhile
  else think(minnie); // nothing changed: just show the advice again
}

/** Arrow keys move between the squares that can be tapped. */
function moveFocus(e) {
  const i = cells.indexOf(e.target);
  if (i < 0) return;
  const to = Playset.grid.arrow(i, e.key, 5, 5, { skip: (j) => cells[j].disabled });
  if (to < 0) return;
  e.preventDefault();
  if (to !== i) cells[to].focus();
}

buildBoard();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: S.initialState(),
  getMoves: ({ state, player }) => S.getMoves(state, player),
  getNextState: ({ state, player, move }) => S.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => S.getStateScore(state, player, movesRemaining),
  // While the board is being edited the game waits, so MinnieMax doesn't move and drop the edit.
  isGameOver: ({ state }) => !!editing || S.isOver(state),
  getStateKey: ({ state, player }) => S.keyOf(state, player),
  isValidState: ({ state }) => S.isValid(state),
  onChange: ({ minnie }) => {
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const sq = e.target.closest(".square");
      if (sq) (editing ? paint : tap)(minnie, Number(sq.dataset.i));
    });
    boardEl.addEventListener("keydown", moveFocus);
    brushesEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-brush]");
      if (!b || !editing) return;
      editing.brush = b.dataset.brush;
      render(minnie);
    });
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    window.SantoriniApp = {
      minnie, play, tap,
      get scores() { return scores; },
      get editing() { return !!editing; },
      get picked() { return picked; },
    };
  },
});

/* Santorini rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { h, p, w, why }:
 *   h    the height of each of the 25 squares, row by row from the top: "0" is the ground,
 *        "1" to "3" are the levels of a tower, and "4" is a tower with a dome on it
 *   p    where the workers are: blue's two, then red's two, or -1 while one isn't placed
 *   w    the winner, "b" or "r", or "" while nobody has won
 *   why  how they won: "up" by stepping up to level 3, or "stuck" as the other side can't move
 * Player 1 plays blue and goes first; player 2 plays red.
 *
 * The game opens with the placing: blue puts down two workers, then red does. Each worker is
 * a move of its own, { place }. After that a move is { from, to, build }: a worker steps to
 * a square next to it, up one level at most, then builds on a square next to that. Stepping
 * up to level 3 wins at once, so that move has a build of -1.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. A
 * position the search stops short of scores by how high the workers are, and how high they
 * could go next.
 */
(function (root) {
  "use strict";

  const SIDE = 5, SIZE = 25, TOP = 3, DOME = 4;
  const WIN = 100000;
  const NAMES = { b: "Blue", r: "Red" };
  const SYMBOLS = { 1: "b", 2: "r" };
  const START = "0".repeat(SIZE);

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);
  const enemy = (s) => (s === "b" ? "r" : "b");
  const isOver = (state) => !!state.w;
  const isPlacing = (state) => state.p.includes(-1);
  const workersOf = (p, s) => (s === "b" ? [p[0], p[1]] : [p[2], p[3]]);
  /** Whose worker is on a square: "b", "r" or "". */
  const workerAt = (p, i) => { const k = p.indexOf(i); return k < 0 ? "" : k < 2 ? "b" : "r"; };

  // The squares around each square.
  const AROUND = Array.from({ length: SIZE }, (_, i) => {
    const out = [];
    for (let j = 0; j < SIZE; j++) {
      const down = Math.abs(Math.floor(i / SIDE) - Math.floor(j / SIDE)), across = Math.abs((i % SIDE) - (j % SIDE));
      if (Math.max(down, across) === 1) out.push(j);
    }
    return out;
  });

  /** Each side's workers in order, as which is which makes no difference. One not placed yet goes last. */
  const pair = (a, b) => (b < 0 || (a >= 0 && a < b) ? [a, b] : [b, a]);
  const tidy = (p) => [...pair(p[0], p[1]), ...pair(p[2], p[3])];

  const initialState = () => ({ h: START, p: [-1, -1, -1, -1], w: "", why: "" });

  /** Can this worker step from one square to another next to it? */
  const canStep = (h, p, from, to) => h[to] - h[from] <= 1 && +h[to] < DOME && !p.includes(to);

  /** Can a side move at all? If it can move it can build, as the square it left is free. */
  const canMove = (h, p, s) => workersOf(p, s).some((from) => from >= 0 && AROUND[from].some((to) => canStep(h, p, from, to)));

  /** Every move of a side's workers, the most promising first: wins, then steps up. */
  function movesFor(h, p, s) {
    const wins = [], ups = [], rest = [];
    for (const from of workersOf(p, s)) {
      for (const to of AROUND[from]) {
        if (!canStep(h, p, from, to)) continue;
        if (+h[to] === TOP && +h[from] < TOP) {
          wins.push({ from, to, build: -1 });
          continue;
        }
        const list = h[to] > h[from] ? ups : rest;
        for (const build of AROUND[to]) if (+h[build] < DOME && (build === from || !p.includes(build))) list.push({ from, to, build });
      }
    }
    return wins.concat(ups, rest);
  }

  function getMoves(state, player) {
    if (isOver(state)) return [];
    const { h, p } = state;
    if (!isPlacing(state)) return movesFor(h, p, symbolOf(player));
    // The middle is the best place to start from, so it's tried first.
    return MIDDLE_FIRST.filter((i) => +h[i] < TOP && !p.includes(i)).map((place) => ({ place }));
  }

  const sameMove = (a, b) => a.place === b.place && a.from === b.from && a.to === b.to && a.build === b.build;

  /** Is this move one of the player's legal moves? */
  const isLegal = (state, player, move) => !!move && getMoves(state, player).some((m) => sameMove(m, move));

  /** Add a level to a square, or a dome to a tower of three. */
  const raise = (h, i) => h.slice(0, i) + (+h[i] + 1) + h.slice(i + 1);

  function getNextState(state, player, move) {
    if (isOver(state) || !move) return { state, player };
    const s = symbolOf(player), p = state.p.slice();
    if (move.place !== undefined) {
      const first = s === "b" ? 0 : 2, slot = p[first] < 0 ? first : first + 1;
      p[slot] = move.place;
      const next = tidy(p);
      const more = p[first + 1] < 0; // two workers each, one after the other
      return { state: more ? { h: state.h, p: next, w: "", why: "" } : stateFor(state.h, next, other(player)), player: more ? player : other(player) };
    }
    p[p.indexOf(move.from)] = move.to;
    const next = tidy(p);
    if (move.build < 0) return { state: { h: state.h, p: next, w: s, why: "up" }, player: other(player) };
    return { state: stateFor(raise(state.h, move.build), next, other(player)), player: other(player) };
  }

  /** The state for a board, with `player` to move: a side that can't move has lost. */
  function stateFor(h, p, player) {
    const s = symbolOf(player), stuck = !p.includes(-1) && !canMove(h, p, s);
    return { h, p: tidy(p), w: stuck ? enemy(s) : "", why: stuck ? "stuck" : "" };
  }

  /** Can a game go on from this board: two workers each, none on level 3 or a dome? */
  const isBoard = (h, p) => !p.includes(-1) && p.every((i) => +h[i] < TOP);

  /** Does a saved state make sense? */
  function isValid(state) {
    if (!state || typeof state !== "object") return false;
    const { h, p, w, why } = state;
    if (typeof h !== "string" || !/^[0-4]{25}$/.test(h)) return false;
    if (!Array.isArray(p) || p.length !== 4 || !p.every((i) => Number.isInteger(i) && i >= -1 && i < SIZE)) return false;
    const placed = p.filter((i) => i >= 0);
    if (new Set(placed).size !== placed.length || placed.some((i) => +h[i] === DOME) || tidy(p).join() !== p.join()) return false;
    if (p[1] < 0 && p[2] >= 0) return false; // blue places first
    return ["", "b", "r"].includes(w) && ["", "up", "stuck"].includes(why) && !!w === !!why;
  }

  // How near the middle each square is, from 0 in the corners to 4.
  const MIDDLE = Array.from({ length: SIZE }, (_, i) => 4 - Math.abs(Math.floor(i / SIDE) - 2) - Math.abs((i % SIDE) - 2));
  const MIDDLE_FIRST = MIDDLE.map((_, i) => i).sort((a, b) => MIDDLE[b] - MIDDLE[a] || a - b);

  const HEIGHT = [0, 40, 100, 100]; // what a worker's own level is worth
  const REACH = [2, 8, 22, 60];     // and each square it could step to, by its level

  /** How good the board looks for one side. */
  function promise(h, p, s) {
    let score = 0;
    for (const from of workersOf(p, s)) {
      if (from < 0) continue;
      score += HEIGHT[h[from]] + MIDDLE[from] * 3;
      for (const to of AROUND[from]) if (canStep(h, p, from, to)) score += REACH[h[to]];
    }
    return score;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    return promise(state.h, state.p, s);
  }

  /** What a score from MinnieMax means for the player it was asked for. */
  const outcome = (score) => (score >= WIN / 2 ? "win" : score <= -WIN / 2 ? "lose" : "even");

  const keyOf = (state, player) => state.h + state.p.join() + player;

  /**
   * The move that led to the last step of a game, to mark it on the board. null when there isn't one
   * to show: a new game, or a board that was edited.
   */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return null;
    return getMoves(before.state, before.player).find((m) => {
      const { state } = getNextState(before.state, before.player, m);
      return state.h === now.state.h && state.p.join() === now.state.p.join();
    }) || null;
  }

  const api = {
    SIDE, SIZE, TOP, DOME, WIN, NAMES, START, AROUND, symbolOf, other, enemy, isOver, isPlacing, workersOf, workerAt, tidy, initialState,
    canStep, canMove, movesFor, getMoves, isLegal, raise, getNextState, stateFor, isBoard, isValid, promise, getStateScore, outcome, keyOf, lastMove,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Santorini = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

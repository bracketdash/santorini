// Run with: npm test, or node tests/santorini.test.js   (FUZZ=n for more random games)
"use strict";
const S = require("../santorini.js");
const { seeded } = require("playset/utils").random;
const { check, eq, section, done } = require("./check.js").suite();

const sq = (r, c) => r * 5 + c;
/** Heights from five rows of digits. */
const H = (...rows) => rows.join("");
const flat = S.START;
const at = (h, p, player) => S.stateFor(h, S.tidy(p), player);
const names = (moves) => moves.map((m) => `${m.from}-${m.to}+${m.build}`).sort();

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const search = (state, player, movesAhead) =>
  new MinnieMax({
    getMoves: (a) => S.getMoves(a.state, a.player),
    getNextState: (a) => S.getNextState(a.state, a.player, a.move),
    getStateScore: (a) => S.getStateScore(a.state, a.player, a.movesRemaining),
    isGameOver: (a) => S.isOver(a.state),
    getStateKey: (a) => S.keyOf(a.state, a.player),
    maxMovesAhead: movesAhead, efforts: { medium: Infinity },
  }).getScoredMoves(state, player);

/** Plain search with no pruning: 1 if the player to move can force a win within `depth` moves, -1 if they lose, 0 neither. */
function forced(state, player, depth) {
  if (state.w) return state.w === S.symbolOf(player) ? 1 : -1;
  if (!depth) return 0;
  let best = -1;
  for (const m of S.getMoves(state, player)) {
    const next = S.getNextState(state, player, m);
    best = Math.max(best, -forced(next.state, next.player, depth - 1));
    if (best === 1) break;
  }
  return best;
}

(async () => {
  section("Placing", () => {
    let state = S.initialState(), player = 1;
    const order = [];
    for (const place of [12, 6, 18, 0]) {
      order.push(player);
      check(`${place} is a legal place`, S.isLegal(state, player, { place }));
      ({ state, player } = S.getNextState(state, player, { place }));
    }
    eq("blue places both, then red does", order, [1, 1, 2, 2]);
    eq("and blue moves first", [player, state.p, S.isPlacing(state)], [1, [6, 12, 0, 18], false]);
    const one = S.getNextState(S.initialState(), 1, { place: 7 }).state;
    check("two workers can't share a square", !S.isLegal(one, 1, { place: 7 }) && S.getMoves(one, 1).length === 24);
  });

  section("Moving and building", () => {
    const state = at(flat, [0, 24, 4, 20], 1);
    const moves = S.getMoves(state, 1);
    eq("a corner worker has three steps", new Set(moves.filter((m) => m.from === 0).map((m) => m.to)).size, 3);
    check("it can build where it just was", moves.some((m) => m.from === 0 && m.to === 1 && m.build === 0));
    check("but not where it now stands", moves.every((m) => m.build !== m.to));
    const next = S.getNextState(state, 1, { from: 0, to: 6, build: 0 });
    eq("the worker moves, the tower grows, and it's red's turn", [next.state.p, next.state.h[0], next.player], [[6, 24, 4, 20], "1", 2]);

    const step = at(H("01200", "00000", "00000", "00000", "00000"), [0, 24, 4, 20], 1);
    check("up one level is fine", S.canStep(step.h, step.p, 0, 1));
    const two = at(H("02000", "00000", "00000", "00000", "00000"), [0, 24, 4, 20], 1);
    check("up two isn't", !S.canStep(two.h, two.p, 0, 1));
    const down = at(H("20000", "00000", "00000", "00000", "00000"), [0, 24, 4, 20], 1);
    check("down any number is", S.canStep(down.h, down.p, 0, 1));
    const dome = at(H("34000", "00000", "00000", "00000", "00000"), [6, 24, 4, 20], 1);
    check("nobody goes on a dome, or builds on one", S.getMoves(dome, 1).every((m) => m.to !== 1 && m.build !== 1));
    const near = at(flat, [0, 24, 1, 20], 1);
    check("nobody goes or builds where a worker is", S.getMoves(near, 1).every((m) => m.to !== 1 && m.build !== 1));
    eq("a fourth level is a dome", S.raise("3" + "0".repeat(24), 0)[0], "4");
  });

  section("Winning", () => {
    const up = at(H("23000", "00000", "00000", "00000", "00000"), [0, 24, 4, 20], 1);
    eq("stepping up to level 3 comes first, with no build", S.getMoves(up, 1)[0], { from: 0, to: 1, build: -1 });
    const won = S.getNextState(up, 1, { from: 0, to: 1, build: -1 });
    eq("and wins", [won.state.w, won.state.why, S.getMoves(won.state, 2)], ["b", "up", []]);
    // Red's workers are walled into two corners, but for one gap that blue fills.
    const gap = at(H("02000", "22022", "00000", "00000", "00100"), [22, 12, 0, 4], 2);
    eq("red can only move at 3", names(S.getMoves(gap, 2)).every((m) => m.startsWith("4-3")), true);
    const shut = at(H("02020", "22022", "00000", "00000", "00000"), [7, 20, 0, 4], 2);
    eq("a side that can't move has lost", [shut.w, shut.why], ["b", "stuck"]);
    const close = at(H("02010", "22022", "00000", "00000", "00000"), [7, 20, 0, 4], 1);
    const last = S.getNextState(close, 1, { from: 7, to: 2, build: 3 });
    eq("so building the last wall wins", [last.state.w, last.state.why], ["b", "stuck"]);
    check("a side that can move can always build", S.getMoves(close, 2).length > 0);
  });

  section("Scoring and saves", () => {
    const even = at(flat, [6, 18, 8, 16], 1);
    eq("matching places make an even start", S.getStateScore(even, 1, 0), S.getStateScore(even, 2, 0));
    const high = H("00000", "01000", "00000", "00000", "00000");
    check("a level up is worth having", S.promise(high, even.p, "b") > S.promise(high, even.p, "r") + 20);
    eq("a sooner win scores higher", S.getStateScore({ ...even, w: "b", why: "up" }, 1, 4), S.WIN + 4);
    check("a new game and a game in progress are good saves", S.isValid(S.initialState()) && S.isValid(JSON.parse(JSON.stringify(even))));
    const bad = [null, 5, {}, { ...even, h: "9".repeat(25) }, { ...even, p: [6, 6, 8, 16] }, { ...even, p: [18, 6, 8, 16] }, { ...even, p: [6, -1, 8, 16] }, { ...even, w: "x" }, { ...even, h: "4".repeat(25) }];
    check("nonsense isn't", bad.every((s) => !S.isValid(s)));
    check("an edited board needs two workers each, below level 3", S.isBoard(flat, even.p) && !S.isBoard(flat, [6, 18, 8, -1]) && !S.isBoard(S.START.replace(/./g, "3"), even.p));
  });

  await section("MinnieMax against a plain search", async () => {
    const rng = seeded(5);
    let tried = 0, agree = 0, wins = 0;
    for (let g = 0; g < 4000 && tried < 40; g++) {
      let state = S.initialState(), player = 1;
      for (let t = 0; t < 14 + (g % 30) && !S.isOver(state); t++) {
        const moves = S.getMoves(state, player).filter((m) => m.build !== -1); // play on past a win, for busier boards
        if (!moves.length) break;
        ({ state, player } = S.getNextState(state, player, moves[Math.floor(rng() * moves.length)]));
      }
      if (S.isOver(state) || S.getMoves(state, player).length > 40) continue;
      const truth = forced(state, player, 3);
      if (!truth || (truth === 1 && wins >= 25)) continue;
      tried++;
      if (truth === 1) wins++;
      const best = (await search(state, player, 3))[0];
      if (S.outcome(best.score) === (truth === 1 ? "win" : "lose")) agree++;
    }
    check(`it finds the same forced results within 3 moves (${tried} positions, ${wins} of them wins)`, tried >= 30 && agree === tried && wins > 5 && wins < tried, [agree, tried, wins]);
  });

  section("Random games", () => {
    const fuzz = Number(process.env.FUZZ) || 300;
    const rng = seeded(9);
    let ok = 0;
    const ways = {};
    for (let g = 0; g < fuzz; g++) {
      let state = S.initialState(), player = 1, turns = 0, fine = true;
      while (!S.isOver(state) && turns++ < 200) {
        const moves = S.getMoves(state, player);
        if (!moves.length || !S.isValid(state)) { fine = false; break; }
        ({ state, player } = S.getNextState(state, player, moves[Math.floor(rng() * moves.length)]));
      }
      if (fine && S.isOver(state) && S.isValid(state)) ok++;
      ways[state.why] = (ways[state.why] || 0) + 1;
    }
    eq(`every game ends with a winner (${fuzz} games)`, ok, fuzz);
    check("both ways of winning come up", ways.up > 0 && ways.stuck > 0, ways);
  });

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../santorini.js");
    let wrong = 0, found = 0, all = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = G.isOver(state) ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        const last = G.lastMove(history);
        all++;
        if (last === null || !(["place", "from", "to", "build"].every((k) => last[k] === m[k]))) wrong++;
        else found++;
      }
    }
    eq("the last move is found in random games", wrong, 0);
    check("every time", found === all, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), null);
    eq("or when nothing changed", G.lastMove([start, start]), null);
  }

  done();
})();

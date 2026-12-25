# Santorini Trainer

1. Go here: https://bracketdash.github.io/santorini/
2. Play the game as normal. Blue goes first: tap two squares to place Blue's workers, then two for Red's. After that, tap a worker, then where to move it, then where to build. Tap the worker again to take its step back before you build. The worker steps, then the new level goes on. The last move is marked in yellow: where the worker was, where it went and where it built. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, the board just changes.)
3. See the best next move: the ringed worker moves to the faint one, then builds on the dashed square. The hint says how the game will go: a forced win (and how soon), or the best try when it's lost.
4. To match a game already in progress, tap Edit board. Choose Towers and tap a square to build it up a level (1, 2, 3, dome, then back to the ground), or choose a color and tap where its workers are. Then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
5. Or play against MinnieMax: the control bar has a row for each player: P1 for Blue (who moves first) and P2 for Red. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The rules are the basic two-player game's, without the god powers. A worker moves to a square next to it, up one level at most or down any number, then builds a level next to where it now is, or a dome on a tower of three. You win by stepping up to level 3, or when the other player can't move. The boxed game has a set number of each block; here they never run out.

The number on a tower is its level. The dome is dark, so it doesn't look like one of Blue's workers.

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds. A turn can have 80 or more choices, as each step comes with several places to build, so it often sees only about four turns ahead. Wins and steps up are tried first, which helps it see further. Beyond the moves it can see, it judges a board by how high each side's workers are, how high they could step next, and how close they are to the middle.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the workers, the help window and the light / dark / system switch. Playset's utils plugin moves between squares with the arrow keys. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `santorini.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/santorini.test.js` checks that the last move is found in random games. It also checks placing, moving, building, both ways to win and old saves, checks MinnieMax against a plain search on positions with a forced result, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.

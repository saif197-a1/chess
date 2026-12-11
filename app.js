/* built file: the whole game script, loaded after the open */
;
// Pure chess engine. No DOM. Index 0 = a8, 63 = h1.
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const KNIGHT = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
const BISHOP = [[1,1],[1,-1],[-1,1],[-1,-1]];
const ROOK   = [[1,0],[-1,0],[0,1],[0,-1]];
const KING   = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

const colorOf = p => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
const fileOf = i => i % 8;
const rankOf = i => Math.floor(i / 8);

function sqFromName(name) {
  const f = name.charCodeAt(0) - 97;
  const r = Number(name[1]) - 1;
  return (7 - r) * 8 + f;
}
function nameOf(i) { return String.fromCharCode(97 + fileOf(i)) + (8 - rankOf(i)); }

function parseFen(fen) {
  const [boardPart, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
  const board = new Array(64).fill(null);
  let i = 0;
  for (const ch of boardPart) {
    if (ch === '/') continue;
    if (/\d/.test(ch)) i += Number(ch);
    else board[i++] = ch;
  }
  return {
    board,
    turn: turn || 'w',
    castling: {
      wk: !!(castle || '').includes('K'),
      wq: !!(castle || '').includes('Q'),
      bk: !!(castle || '').includes('k'),
      bq: !!(castle || '').includes('q'),
    },
    ep: ep && ep !== '-' ? sqFromName(ep) : null,
    halfmove: Number(half || 0),
    fullmove: Number(full || 1),
  };
}

function clone(s) {
  return { board: s.board.slice(), turn: s.turn, castling: { ...s.castling }, ep: s.ep, halfmove: s.halfmove, fullmove: s.fullmove };
}

const inside = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const idx = (f, r) => r * 8 + f;

function isAttacked(board, sq, by) {
  const f = fileOf(sq), r = rankOf(sq);
  const pawn = by === 'w' ? 'P' : 'p';
  const pr = by === 'w' ? r + 1 : r - 1;
  for (const df of [-1, 1]) {
    const pf = f + df;
    if (inside(pf, pr) && board[idx(pf, pr)] === pawn) return true;
  }
  const kn = by === 'w' ? 'N' : 'n';
  for (const [dx, dy] of KNIGHT) {
    const nf = f + dx, nr = r + dy;
    if (inside(nf, nr) && board[idx(nf, nr)] === kn) return true;
  }
  const kg = by === 'w' ? 'K' : 'k';
  for (const [dx, dy] of KING) {
    const nf = f + dx, nr = r + dy;
    if (inside(nf, nr) && board[idx(nf, nr)] === kg) return true;
  }
  const bq = by === 'w' ? ['B', 'Q'] : ['b', 'q'];
  const rq = by === 'w' ? ['R', 'Q'] : ['r', 'q'];
  for (const [dx, dy] of BISHOP) {
    let nf = f + dx, nr = r + dy;
    while (inside(nf, nr)) {
      const p = board[idx(nf, nr)];
      if (p) { if (bq.includes(p)) return true; break; }
      nf += dx; nr += dy;
    }
  }
  for (const [dx, dy] of ROOK) {
    let nf = f + dx, nr = r + dy;
    while (inside(nf, nr)) {
      const p = board[idx(nf, nr)];
      if (p) { if (rq.includes(p)) return true; break; }
      nf += dx; nr += dy;
    }
  }
  return false;
}

function kingSquare(board, color) {
  const k = color === 'w' ? 'K' : 'k';
  for (let i = 0; i < 64; i++) if (board[i] === k) return i;
  return -1;
}
function inCheck(s, color) {
  const ks = kingSquare(s.board, color);
  if (ks < 0) return false;
  return isAttacked(s.board, ks, color === 'w' ? 'b' : 'w');
}

function pseudoMoves(s, color) {
  const moves = [];
  const b = s.board;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || colorOf(p) !== color) continue;
    const f = fileOf(i), r = rankOf(i);
    const lower = p.toLowerCase();

    if (lower === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRank = color === 'w' ? 6 : 1;
      const promoRank = color === 'w' ? 0 : 7;
      if (inside(f, r + dir) && !b[idx(f, r + dir)]) {
        const one = idx(f, r + dir);
        if (r + dir === promoRank) {
          for (const q of ['Q','R','B','N']) moves.push({ from: i, to: one, promotion: color === 'w' ? q : q.toLowerCase() });
        } else {
          moves.push({ from: i, to: one });
          const two = idx(f, r + 2 * dir);
          if (r === startRank && !b[two]) moves.push({ from: i, to: two, double: true });
        }
      }
      for (const df of [-1, 1]) {
        const nf = f + df, nr = r + dir;
        if (!inside(nf, nr)) continue;
        const t = idx(nf, nr);
        const target = b[t];
        if (target && colorOf(target) !== color) {
          if (nr === promoRank) {
            for (const q of ['Q','R','B','N']) moves.push({ from: i, to: t, promotion: color === 'w' ? q : q.toLowerCase() });
          } else moves.push({ from: i, to: t });
        } else if (!target && s.ep === t) {
          moves.push({ from: i, to: t, ep: true });
        }
      }
    } else if (lower === 'n' || lower === 'k') {
      const offs = lower === 'n' ? KNIGHT : KING;
      for (const [dx, dy] of offs) {
        const nf = f + dx, nr = r + dy;
        if (!inside(nf, nr)) continue;
        const t = idx(nf, nr);
        if (!b[t] || colorOf(b[t]) !== color) moves.push({ from: i, to: t });
      }
      if (lower === 'k') {
        const homeRank = color === 'w' ? 7 : 0;
        const enemy = color === 'w' ? 'b' : 'w';
        if (r === homeRank && f === 4 && !isAttacked(b, i, enemy)) {
          const canK = color === 'w' ? s.castling.wk : s.castling.bk;
          const canQ = color === 'w' ? s.castling.wq : s.castling.bq;
          if (canK && !b[idx(5, homeRank)] && !b[idx(6, homeRank)] &&
              !isAttacked(b, idx(5, homeRank), enemy) && !isAttacked(b, idx(6, homeRank), enemy)) {
            moves.push({ from: i, to: idx(6, homeRank), castle: 'k' });
          }
          if (canQ && !b[idx(3, homeRank)] && !b[idx(2, homeRank)] && !b[idx(1, homeRank)] &&
              !isAttacked(b, idx(3, homeRank), enemy) && !isAttacked(b, idx(2, homeRank), enemy)) {
            moves.push({ from: i, to: idx(2, homeRank), castle: 'q' });
          }
        }
      }
    } else {
      const dirs = lower === 'b' ? BISHOP : lower === 'r' ? ROOK : KING;
      for (const [dx, dy] of dirs) {
        let nf = f + dx, nr = r + dy;
        while (inside(nf, nr)) {
          const t = idx(nf, nr);
          const target = b[t];
          if (!target) moves.push({ from: i, to: t });
          else { if (colorOf(target) !== color) moves.push({ from: i, to: t }); break; }
          nf += dx; nr += dy;
        }
      }
    }
  }
  return moves;
}

function applyMove(s, move) {
  const n = clone(s);
  const b = n.board;
  const p = b[move.from];
  const color = colorOf(p);
  const captured = b[move.to];

  b[move.from] = null;
  if (move.ep) b[move.to + (color === 'w' ? 8 : -8)] = null;
  b[move.to] = move.promotion || p;

  if (move.castle) {
    const homeRank = color === 'w' ? 7 : 0;
    if (move.castle === 'k') { b[idx(5, homeRank)] = b[idx(7, homeRank)]; b[idx(7, homeRank)] = null; }
    else { b[idx(3, homeRank)] = b[idx(0, homeRank)]; b[idx(0, homeRank)] = null; }
  }

  if (p.toLowerCase() === 'k') {
    if (color === 'w') { n.castling.wk = false; n.castling.wq = false; }
    else { n.castling.bk = false; n.castling.bq = false; }
  }
  if (p.toLowerCase() === 'r') {
    if (move.from === 63) n.castling.wk = false;
    if (move.from === 56) n.castling.wq = false;
    if (move.from === 7) n.castling.bk = false;
    if (move.from === 0) n.castling.bq = false;
  }
  if (move.to === 63) n.castling.wk = false;
  if (move.to === 56) n.castling.wq = false;
  if (move.to === 7) n.castling.bk = false;
  if (move.to === 0) n.castling.bq = false;

  n.ep = move.double ? (move.from + move.to) / 2 : null;
  n.halfmove = (p.toLowerCase() === 'p' || captured || move.ep) ? 0 : s.halfmove + 1;
  n.turn = color === 'w' ? 'b' : 'w';
  if (color === 'b') n.fullmove = s.fullmove + 1;
  return n;
}

function legalMoves(s) {
  const out = [];
  for (const m of pseudoMoves(s, s.turn)) {
    if (!inCheck(applyMove(s, m), s.turn)) out.push(m);
  }
  return out;
}

function status(s) {
  const moves = legalMoves(s);
  const check = inCheck(s, s.turn);
  if (moves.length === 0) {
    return check
      ? { over: true, result: s.turn === 'w' ? 'black' : 'white', reason: 'checkmate', check, moves }
      : { over: true, result: 'draw', reason: 'stalemate', check, moves };
  }
  if (s.halfmove >= 100) return { over: true, result: 'draw', reason: 'fifty', check, moves };
  return { over: false, check, moves };
}

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};

function evaluate(s) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.board[i];
    if (!p) continue;
    const lower = p.toLowerCase();
    const white = p === p.toUpperCase();
    const table = PST[lower];
    const v = VAL[lower] + (table ? table[white ? i : 63 - i] : 0);
    score += white ? v : -v;
  }
  return s.turn === 'w' ? score : -score;
}

function scoreMove(s, m) {
  let sc = 0;
  const target = s.board[m.to];
  if (target) sc += 10 * VAL[target.toLowerCase()] - VAL[s.board[m.from].toLowerCase()];
  if (m.promotion) sc += 800;
  if (m.castle) sc += 30;
  return sc;
}

function search(s, depth, alpha, beta) {
  const moves = legalMoves(s);
  if (moves.length === 0) return inCheck(s, s.turn) ? -99999 + (10 - depth) : 0;
  if (depth === 0) return evaluate(s);
  moves.sort((a, b) => scoreMove(s, b) - scoreMove(s, a));
  let best = -Infinity;
  for (const m of moves) {
    const val = -search(applyMove(s, m), depth - 1, -beta, -alpha);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function bestMove(s, depth = 3) {
  const moves = legalMoves(s);
  if (!moves.length) return null;
  moves.sort((a, b) => scoreMove(s, b) - scoreMove(s, a));
  let best = null, bestVal = -Infinity, alpha = -Infinity;
  for (const m of moves) {
    const val = -search(applyMove(s, m), depth - 1, -Infinity, -alpha);
    if (val > bestVal) { bestVal = val; best = m; }
    if (val > alpha) alpha = val;
  }
  return best;
}

function perft(s, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(s)) n += perft(applyMove(s, m), depth - 1);
  return n;
}


// ---------- improved search: quiescence + iterative deepening ----------
let DEADLINE = Infinity;
class Timeout extends Error {}

function qsearch(s, alpha, beta, depth) {
  if (Date.now() > DEADLINE) throw new Timeout();
  const stand = evaluate(s);
  if (depth <= 0) return stand;
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const caps = legalMoves(s).filter(m => s.board[m.to] || m.promotion || m.ep);
  caps.sort((a, b) => scoreMove(s, b) - scoreMove(s, a));
  for (const m of caps) {
    const v = -qsearch(applyMove(s, m), -beta, -alpha, depth - 1);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function search2(s, depth, alpha, beta, ply) {
  if (Date.now() > DEADLINE) throw new Timeout();
  const moves = legalMoves(s);
  if (moves.length === 0) return inCheck(s, s.turn) ? -100000 + ply : 0;
  if (depth === 0) return qsearch(s, alpha, beta, 4);
  moves.sort((a, b) => scoreMove(s, b) - scoreMove(s, a));
  let best = -Infinity;
  for (const m of moves) {
    const val = -search2(applyMove(s, m), depth - 1, -beta, -alpha, ply + 1);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function rootSearch(s, depth) {
  const moves = legalMoves(s);
  if (!moves.length) return null;
  moves.sort((a, b) => scoreMove(s, b) - scoreMove(s, a));
  let best = moves[0], bestVal = -Infinity, alpha = -Infinity;
  for (const m of moves) {
    const val = -search2(applyMove(s, m), depth - 1, -Infinity, -alpha, 1);
    if (val > bestVal) { bestVal = val; best = m; }
    if (val > alpha) alpha = val;
  }
  return { move: best, val: bestVal };
}

// Time-limited iterative deepening. Returns {move, depth, ms}.
function think(s, ms) {
  const start = Date.now();
  DEADLINE = start + Math.max(60, ms);
  let best = null, reached = 0;
  for (let d = 1; d <= 6; d++) {
    try {
      const r = rootSearch(s, d);
      if (!r) return { move: null, depth: 0, ms: 0 };
      best = r.move; reached = d;
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      break;
    }
    if (Date.now() - start > ms * 0.45) break;
  }
  DEADLINE = Infinity;
  return { move: best, depth: reached, ms: Date.now() - start };
}


function analyze(s, depth) {
  if (!legalMoves(s).length) return { move: null, val: 0 };
  const d = Math.max(1, Math.min(5, depth || 3));
  const start = Date.now();
  DEADLINE = start + 1500;
  let best = null, bestVal = 0;
  for (let i = 1; i <= d; i++) {
    try {
      const r = rootSearch(s, i);
      if (!r) return { move: null, val: 0 };
      best = r.move; bestVal = r.val;
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      break;
    }
  }
  DEADLINE = Infinity;
  return { move: best, val: bestVal };
}
const API = { START, parseFen, legalMoves, applyMove, status, bestMove, think, perft, nameOf, sqFromName, inCheck, clone, evaluate, colorOf, analyze };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.Chess = API;
/* also reachable from the server runtimes that share this file (node tests, edge function) */
if (typeof globalThis !== 'undefined' && !globalThis.Chess) globalThis.Chess = API;

;
/* Chess pieces: Colin M. L. Burnett set (CC BY-SA 3.0), recoloured to the app palette. */
const PIECE_RAW = {"w": {"k": "<g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#4A3A85\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"> <path stroke-linejoin=\"miter\" d=\"M22.5 11.63V6M20 8h5\"/> <path fill=\"#F6F3FF\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\"/> <path fill=\"#F6F3FF\" d=\"M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7\"/> <path d=\"M12.5 30c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0\"/> </g>", "q": "<g style=\"fill:#F6F3FF;stroke:#4A3A85;stroke-width:1.5;stroke-linejoin:round\"> <path d=\"M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z\"/> <path d=\"M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 11,36 11,36 C 9.5,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z\"/> <path d=\"M 11.5,30 C 15,29 30,29 33.5,30\" style=\"fill:none\"/> <path d=\"M 12,33.5 C 18,32.5 27,32.5 33,33.5\" style=\"fill:none\"/> <circle cx=\"6\" cy=\"12\" r=\"2\" /> <circle cx=\"14\" cy=\"9\" r=\"2\" /> <circle cx=\"22.5\" cy=\"8\" r=\"2\" /> <circle cx=\"31\" cy=\"9\" r=\"2\" /> <circle cx=\"39\" cy=\"12\" r=\"2\" /> </g>", "r": "<g style=\"opacity:1; fill:#F6F3FF; fill-opacity:1; fill-rule:evenodd; stroke:#4A3A85; stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.3)\"> <path d=\"M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14\" style=\"stroke-linecap:butt;\" /> <path d=\"M 34,14 L 31,17 L 14,17 L 11,14\" /> <path d=\"M 31,17 L 31,29.5 L 14,29.5 L 14,17\" style=\"stroke-linecap:butt; stroke-linejoin:miter;\" /> <path d=\"M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5\" /> <path d=\"M 11,14 L 34,14\" style=\"fill:none; stroke:#4A3A85; stroke-linejoin:miter;\" /> </g>", "b": "<g style=\"opacity:1; fill:none; fill-rule:evenodd; fill-opacity:1; stroke:#4A3A85; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.6)\"> <g style=\"fill:#F6F3FF; stroke:#4A3A85; stroke-linecap:butt;\"> <path d=\"M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z\"/> <path d=\"M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z\"/> <path d=\"M 25 8 A 2.5 2.5 0 1 1 20,8 A 2.5 2.5 0 1 1 25 8 z\"/> </g> <path d=\"M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18\" style=\"fill:none; stroke:#4A3A85; stroke-linejoin:miter;\"/> </g>", "n": "<g style=\"opacity:1; fill:none; fill-opacity:1; fill-rule:evenodd; stroke:#4A3A85; stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.3)\"> <path d=\"M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18\" style=\"fill:#F6F3FF; stroke:#4A3A85;\" /> <path d=\"M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10\" style=\"fill:#F6F3FF; stroke:#4A3A85;\" /> <path d=\"M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z\" style=\"fill:#4A3A85; stroke:#4A3A85;\" /> <path d=\"M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z\" transform=\"matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)\" style=\"fill:#4A3A85; stroke:#4A3A85;\" /> </g>", "p": "<path d=\"m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 H 34 C 34,31.58 29.59,27.09 26.59,26.03 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z\" style=\"opacity:1; fill:#F6F3FF; fill-opacity:1; fill-rule:nonzero; stroke:#4A3A85; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:miter; stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\"/>"}, "b": {"k": "<g style=\"fill:none; fill-opacity:1; fill-rule:evenodd; stroke:#2B2050; stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\"> <path d=\"M 22.5,11.63 L 22.5,6\" style=\"fill:none; stroke:#2B2050; stroke-linejoin:miter;\" id=\"path6570\"/> <path d=\"M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25\" style=\"fill:#2B2050;fill-opacity:1; stroke-linecap:butt; stroke-linejoin:miter;\"/> <path d=\"M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37\" style=\"fill:#2B2050; stroke:#2B2050;\"/> <path d=\"M 20,8 L 25,8\" style=\"fill:none; stroke:#2B2050; stroke-linejoin:miter;\"/> <path d=\"M 32,29.5 C 32,29.5 40.5,25.5 38.03,19.85 C 34.15,14 25,18 22.5,24.5 L 22.5,26.6 L 22.5,24.5 C 20,18 10.85,14 6.97,19.85 C 4.5,25.5 13,29.5 13,29.5\" style=\"fill:none; stroke:#B9B0F0;\"/> <path d=\"M 12.5,30 C 18,27 27,27 32.5,30 M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5 M 12.5,37 C 18,34 27,34 32.5,37\" style=\"fill:none; stroke:#B9B0F0;\"/> </g>", "q": "<g style=\"fill:#2B2050;stroke:#2B2050;stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round\"> <path d=\"M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z\" style=\"stroke-linecap:butt;fill:#2B2050\" /> <path d=\"m 9,26 c 0,2 1.5,2 2.5,4 1,1.5 1,1 0.5,3.5 -1.5,1 -1,2.5 -1,2.5 -1.5,1.5 0,2.5 0,2.5 6.5,1 16.5,1 23,0 0,0 1.5,-1 0,-2.5 0,0 0.5,-1.5 -1,-2.5 -0.5,-2.5 -0.5,-2 0.5,-3.5 1,-2 2.5,-2 2.5,-4 -8.5,-1.5 -18.5,-1.5 -27,0 z\" /> <path d=\"M 11.5,30 C 15,29 30,29 33.5,30\" /> <path d=\"m 12,33.5 c 6,-1 15,-1 21,0\" /> <circle cx=\"6\" cy=\"12\" r=\"2\" /> <circle cx=\"14\" cy=\"9\" r=\"2\" /> <circle cx=\"22.5\" cy=\"8\" r=\"2\" /> <circle cx=\"31\" cy=\"9\" r=\"2\" /> <circle cx=\"39\" cy=\"12\" r=\"2\" /> <path d=\"M 11,38.5 A 35,35 1 0 0 34,38.5\" style=\"fill:none; stroke:#2B2050;stroke-linecap:butt;\" /> <g style=\"fill:none; stroke:#B9B0F0;\"> <path d=\"M 11,29 A 35,35 1 0 1 34,29\" /> <path d=\"M 12.5,31.5 L 32.5,31.5\" /> <path d=\"M 11.5,34.5 A 35,35 1 0 0 33.5,34.5\" /> <path d=\"M 10.5,37.5 A 35,35 1 0 0 34.5,37.5\" /> </g> </g>", "r": "<g style=\"opacity:1; fill:#2B2050; fill-opacity:1; fill-rule:evenodd; stroke:#2B2050; stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.3)\"> <path d=\"M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 12.5,32 L 14,29.5 L 31,29.5 L 32.5,32 L 12.5,32 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 14,29.5 L 14,16.5 L 31,16.5 L 31,29.5 L 14,29.5 z \" style=\"stroke-linecap:butt;stroke-linejoin:miter;\" /> <path d=\"M 14,16.5 L 11,14 L 34,14 L 31,16.5 L 14,16.5 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14 L 11,14 z \" style=\"stroke-linecap:butt;\" /> <path d=\"M 12,35.5 L 33,35.5 L 33,35.5\" style=\"fill:none; stroke:#B9B0F0; stroke-width:1; stroke-linejoin:miter;\" /> <path d=\"M 13,31.5 L 32,31.5\" style=\"fill:none; stroke:#B9B0F0; stroke-width:1; stroke-linejoin:miter;\" /> <path d=\"M 14,29.5 L 31,29.5\" style=\"fill:none; stroke:#B9B0F0; stroke-width:1; stroke-linejoin:miter;\" /> <path d=\"M 14,16.5 L 31,16.5\" style=\"fill:none; stroke:#B9B0F0; stroke-width:1; stroke-linejoin:miter;\" /> <path d=\"M 11,14 L 34,14\" style=\"fill:none; stroke:#B9B0F0; stroke-width:1; stroke-linejoin:miter;\" /> </g>", "b": "<g style=\"opacity:1; fill:none; fill-rule:evenodd; fill-opacity:1; stroke:#2B2050; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.6)\"> <g style=\"fill:#2B2050; stroke:#2B2050; stroke-linecap:butt;\"> <path d=\"M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z\"/> <path d=\"M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z\"/> <path d=\"M 25 8 A 2.5 2.5 0 1 1 20,8 A 2.5 2.5 0 1 1 25 8 z\"/> </g> <path d=\"M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18\" style=\"fill:none; stroke:#B9B0F0; stroke-linejoin:miter;\"/> </g>", "n": "<g style=\"opacity:1; fill:none; fill-opacity:1; fill-rule:evenodd; stroke:#2B2050; stroke-width:1.5; stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\" transform=\"translate(0,0.3)\"> <path d=\"M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18\" style=\"fill:#2B2050; stroke:#2B2050;\" /> <path d=\"M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10\" style=\"fill:#2B2050; stroke:#2B2050;\" /> <path d=\"M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z\" style=\"fill:#B9B0F0; stroke:#B9B0F0;\" /> <path d=\"M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z\" transform=\"matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)\" style=\"fill:#B9B0F0; stroke:#B9B0F0;\" /> <path d=\"M 24.55,10.4 L 24.1,11.85 L 24.6,12 C 27.75,13 30.25,14.49 32.5,18.75 C 34.75,23.01 35.75,29.06 35.25,39 L 35.2,39.5 L 37.45,39.5 L 37.5,39 C 38,28.94 36.62,22.15 34.25,17.66 C 31.88,13.17 28.46,11.02 25.06,10.5 L 24.55,10.4 z \" style=\"fill:#B9B0F0; stroke:none;\" /> </g>", "p": "<path d=\"m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 H 34 C 34,31.58 29.59,27.09 26.59,26.03 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z\" style=\"opacity:1; fill:#2B2050; fill-opacity:1; fill-rule:nonzero; stroke:#2B2050; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:miter; stroke-miterlimit:4; stroke-dasharray:none; stroke-opacity:1;\"/>"}};

function pieceMarkup(type, color, setOverride) {
  /* an extra set, when one is chosen, draws the piece itself */
  const setId = setOverride || (typeof window !== 'undefined' && window.PIECE_SET_ID) || 'classic';
  if (setId !== 'classic' && typeof PIECE_SETS !== 'undefined' && PIECE_SETS.svgOf) {
    const alt = PIECE_SETS.svgOf(setId, type, color);
    if (alt) return '<svg viewBox="0 0 45 45" aria-hidden="true">' + alt + '</svg>';
  }
  const isB = color === 'b';
  const set = PIECE_RAW[isB ? 'b' : 'w'] || PIECE_RAW.w;
  let g = set[type] || '';
  /* White pieces sit on near-white squares in the light themes, so the body fill alone
     carries no contrast. The dark outline is what makes the piece read, so it is drawn
     heavier and a shade deeper than the black set's line. */
  if (!isB) {
    g = g.replace(/#F6F3FF/g, '#F7F5FF')
         .replace(/#4A3A85/g, '#2F2160')
         .replace(/stroke-width:1\.5/g, 'stroke-width:2.3')
         .replace(/stroke-width="1\.5"/g, 'stroke-width="2.3"');
  }
  return '<svg viewBox="0 0 45 45" aria-hidden="true">' + g + '</svg>';
}
if (typeof module !== 'undefined') module.exports = { PIECE_RAW, pieceMarkup };

;
/* Extra piece sets, drawn here rather than taken from anywhere:
   flat   — solid geometric silhouettes with a hairline outline
   bold   — chunky rounded pieces with a heavy dark contour
   glass  — curved bodies with a gloss gradient and a specular streak
   Every set is drawn on the same 45x45 grid as the default set, so a piece can
   be swapped without touching layout. Each set paints its own colours: white
   pieces carry a dark line and black pieces a light one, so both read on the
   light and the dark squares of every theme. */

const PIECE_SETS = (function () {
  const GEO = {
    /* ---------------- flat: straight lines, geometric ---------------- */
    flat: {
      p: [['p', 'M22.5 6.4a5.1 5.1 0 1 1-.02 0z'],
          ['p', 'M17.4 18.2h10.2l3.9 15.2H13.5z'],
          ['p', 'M12.6 33.4h19.8a2.3 2.3 0 0 1 2.3 2.3v4.1H10.3v-4.1a2.3 2.3 0 0 1 2.3-2.3z']],
      r: [['p', 'M10.6 8.4h5.3v3.7h4.2V8.4h5.1v3.7h4.2V8.4h5.3v9.4H10.6z'],
          ['p', 'M13.2 17.8h18.6l1.3 15.4H11.9z'],
          ['p', 'M10.8 33.2h23.4a2.2 2.2 0 0 1 2.2 2.2v4.4H8.6v-4.4a2.2 2.2 0 0 1 2.2-2.2z'],
          ['l', 'M13.6 21.4h17.8'],
          ['l', 'M13.2 25.6h18.6']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'],
          ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['c', 11.4, 22.4, 0.9]],
      b: [['l', 'M22.5 3.2v5.6'],
          ['l', 'M19.6 6h5.8'],
          ['p', 'M22.5 7.8 33.4 19.6 32 27.6H13L11.6 19.6Z'],
          ['l', 'M22.5 11.2l4.8 10'],
          ['p', 'M14.6 27.6h15.8l1 4.2H13.6z'],
          ['p', 'M12.9 33.4h19.2a2.3 2.3 0 0 1 2.3 2.3v4.1H10.6v-4.1a2.3 2.3 0 0 1 2.3-2.3z']],
      q: [['c', 12, 9.4, 1.7], ['c', 22.5, 6.8, 1.7], ['c', 33, 9.4, 1.7],
          ['p', 'M9.6 26.6 12 11.4l6.5 8.6L22.5 8.2l4 11.8 6.5-8.6 2.4 15.2z'],
          ['p', 'M9.6 26.6h25.8l-1.2 4.6H10.8z'],
          ['p', 'M12.4 33.4h20.2a2.3 2.3 0 0 1 2.3 2.3v4.1H10.1v-4.1a2.3 2.3 0 0 1 2.3-2.3z']],
      k: [['l', 'M22.5 3.8v7.2'], ['l', 'M19.2 6.9h6.6'],
          ['p', 'M22.5 11.2c4.8 0 8.6 3.6 8.6 8 0 3.1-1.8 5.7-4.2 6.9H18.1c-2.4-1.2-4.2-3.8-4.2-6.9 0-4.4 3.8-8 8.6-8z'],
          ['p', 'M12.4 26.6h20.2l.9 4.6H11.5z'],
          ['p', 'M11.2 33.4h22.6a2.3 2.3 0 0 1 2.3 2.3v4.1H8.9v-4.1a2.3 2.3 0 0 1 2.3-2.3z']]
    },

    /* ---------------- bold: heavy contour, rounded, chunky ---------------- */
    bold: {
      p: [['p', 'M22.5 6.2a5.4 5.4 0 1 1-.02 0z'],
          ['p', 'M16.6 17.6h11.8c1.6 0 2.9 1.2 3.2 2.8l2.4 12.4H11z'],
          ['p', 'M13.4 33.2h18.2c2.6 0 4.6 2 4.6 4.6v2.6H8.8v-2.6c0-2.6 2-4.6 4.6-4.6z']],
      r: [['p', 'M11.4 7.8h5.6a1 1 0 0 1 1 1v3.1h2.6V8.8a1 1 0 0 1 1-1h1.8a1 1 0 0 1 1 1v3.1h2.6V8.8a1 1 0 0 1 1-1h5.6a1 1 0 0 1 1 1v9.6a1 1 0 0 1-1 1H11.4a1 1 0 0 1-1-1V8.8a1 1 0 0 1 1-1z'],
          ['p', 'M13.6 19.6h17.8c1.5 0 2.7 1.2 2.8 2.7l.7 12.1H10.1l.7-12.1c.1-1.5 1.3-2.7 2.8-2.7z'],
          ['p', 'M12.6 33.2h19.8c2.5 0 4.5 2 4.5 4.5v2.7H8.1v-2.7c0-2.5 2-4.5 4.5-4.5z'],
          ['l', 'M14.4 23.6h16.2'],
          ['l', 'M14 27.6h17']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'],
          ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['l', 'M26.6 8.4c3.6 2 6 5.4 7 9.8'],
          ['c', 11.4, 22.4, 0.9]],
      b: [['l', 'M22.5 3.8v5'], ['l', 'M19.5 6.3h6'],
          ['p', 'M22.5 8.6c7 3.4 10.2 8.2 10.2 13 0 2.2-1.2 4-3 5.2H15.3c-1.8-1.2-3-3-3-5.2 0-4.8 3.2-9.6 10.2-13z'],
          ['l', 'M22.5 12.4l5 8.4'],
          ['p', 'M15.4 27.2h14.2c1.4 0 2.6 1.1 2.8 2.5l.4 2.5H12.2l.4-2.5c.2-1.4 1.4-2.5 2.8-2.5z'],
          ['p', 'M13.6 33.2h17.8c2.5 0 4.5 2 4.5 4.5v2.7H9.1v-2.7c0-2.5 2-4.5 4.5-4.5z']],
      q: [['c', 11.8, 9.2, 1.9], ['c', 22.5, 6.2, 1.9], ['c', 33.2, 9.2, 1.9],
          ['p', 'M9.8 26.8 12 11.6c.2-1.1 1.6-1.4 2.3-.6l5.4 7.2 2.1-9.4c.3-1.2 1.9-1.2 2.2 0l2.1 9.4 5.4-7.2c.7-.8 2.1-.5 2.3.6l2.2 15.2z'],
          ['p', 'M10 26.8h25c1.4 0 2.5 1.1 2.5 2.5v2.3H7.5v-2.3c0-1.4 1.1-2.5 2.5-2.5z'],
          ['p', 'M13.2 33.2h18.6c2.5 0 4.5 2 4.5 4.5v2.7H8.7v-2.7c0-2.5 2-4.5 4.5-4.5z']],
      k: [['l', 'M22.5 3.4v7.6'], ['l', 'M18.9 6.8h7.2'],
          ['p', 'M22.5 10.8c5.1 0 9.1 3.9 9.1 8.6 0 3.3-1.9 6.1-4.5 7.4H17.9c-2.6-1.3-4.5-4.1-4.5-7.4 0-4.7 4-8.6 9.1-8.6z'],
          ['p', 'M12.2 26.8h20.6c1.4 0 2.5 1.1 2.5 2.5v2.3H9.7v-2.3c0-1.4 1.1-2.5 2.5-2.5z'],
          ['p', 'M12.4 33.2h20.2c2.5 0 4.5 2 4.5 4.5v2.7H7.9v-2.7c0-2.5 2-4.5 4.5-4.5z']]
    },

    /* ---------------- glass: curved bodies, gloss ---------------- */
    glass: {
      p: [['p', 'M22.5 6.6c3 0 5.4 2.4 5.4 5.4 0 1.7-.8 3.2-2 4.2 2.9 1.6 4.8 4.7 5.6 9.2.3 1.9.5 4 .6 6.2H13.9c.1-2.2.3-4.3.6-6.2.8-4.5 2.7-7.6 5.6-9.2-1.2-1-2-2.5-2-4.2 0-3 2.4-5.4 5.4-5.4z'],
          ['p', 'M12.4 31.6h20.2c1.9 0 3.4 1.5 3.4 3.4v5.4H9v-5.4c0-1.9 1.5-3.4 3.4-3.4z'],
          ['l', 'M14.4 24.8c1.6-.7 3.2-1 5-1'],
          ['l', 'M14.2 34.6h16.6']],
      r: [['p', 'M11.2 8.2h6.2v4h3.2v-4h3.8v4h3.2v-4h6.2v9.6H11.2z'],
          ['p', 'M14.6 17.8h15.8c1.2 0 2.2 1 2.3 2.2l1 14.4H11.3l1-14.4c.1-1.2 1.1-2.2 2.3-2.2z'],
          ['p', 'M11.6 33.6h21.8c1.9 0 3.4 1.5 3.4 3.4v3.4H8.2v-3.4c0-1.9 1.5-3.4 3.4-3.4z'],
          ['l', 'M15.4 22.4h14.2'], ['l', 'M15 27.4h15'], ['l', 'M14.8 32h15.4']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'],
          ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['c', 11.4, 22.4, 0.9]],
      b: [['l', 'M22.5 3.8v5'], ['l', 'M19.6 6.3h5.8'],
          ['p', 'M22.5 8.4c7.2 3.4 10.4 8.2 10.4 13 0 2.3-1.2 4.1-3 5.3H15.1c-1.8-1.2-3-3-3-5.3 0-4.8 3.2-9.6 10.4-13z'],
          ['l', 'M22.5 12.2l5 8.6'],
          ['p', 'M15 27h15c1.8 0 3.2 1.3 3.4 3l.4 3.2H11.2l.4-3.2c.2-1.7 1.6-3 3.4-3z'],
          ['p', 'M12.6 33.6h19.8c1.9 0 3.4 1.5 3.4 3.4v3.4H9.2v-3.4c0-1.9 1.5-3.4 3.4-3.4z']],
      q: [['c', 11.6, 8.8, 1.9], ['c', 22.5, 5.8, 1.9], ['c', 33.4, 8.8, 1.9],
          ['p', 'M9.4 27.2 11.8 11c.2-1.3 1.9-1.7 2.7-.6l5.2 7 2-9.6c.3-1.4 2.3-1.4 2.6 0l2 9.6 5.2-7c.8-1.1 2.5-.7 2.7.6l2.4 16.2z'],
          ['p', 'M9.6 27.2h25.8c1.7 0 3.1 1.4 3.1 3.1v2.4H6.5v-2.4c0-1.7 1.4-3.1 3.1-3.1z'],
          ['p', 'M12.2 33.6h20.6c1.9 0 3.4 1.5 3.4 3.4v3.4H8.8v-3.4c0-1.9 1.5-3.4 3.4-3.4z']],
      k: [['l', 'M22.5 3.2v7.8'], ['l', 'M18.7 6.6h7.6'],
          ['p', 'M22.5 10.6c5.4 0 9.6 4.1 9.6 9 0 3.4-2 6.4-4.8 7.7H17.7c-2.8-1.3-4.8-4.3-4.8-7.7 0-4.9 4.2-9 9.6-9z'],
          ['p', 'M11.8 27.2h21.4c1.7 0 3.1 1.4 3.1 3.1v2.4H8.7v-2.4c0-1.7 1.4-3.1 3.1-3.1z'],
          ['p', 'M12.4 33.6h20.2c1.9 0 3.4 1.5 3.4 3.4v3.4H9v-3.4c0-1.9 1.5-3.4 3.4-3.4z']]
    },

    /* ---------------- wood: warm carved pieces, soft curves, grain ---------------- */
    wood: {
      p: [['p', 'M22.5 6.6a5.4 5.4 0 1 1 0 10.8 5.4 5.4 0 0 1 0-10.8z'],
          ['p', 'M22.5 16.4c4.1 0 6.5 3.1 6.5 7 0 3.8-2.9 6.6-3.9 10h-5.2c-1-3.4-3.9-6.2-3.9-10 0-3.9 2.4-7 6.5-7z'],
          ['p', 'M13.6 33.4c0-1.5 1.2-2.6 2.7-2.6h12.4c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H16.6c-1.7 0-3-1.3-3-3z'],
          ['l', 'M20.4 21.6c-.5 3.2-1.2 5.6-2 8.2']],
      r: [['p', 'M11.8 8.6c0-.9.7-1.6 1.6-1.6h3.2c.9 0 1.6.7 1.6 1.6v3.2h2.2V8.6c0-.9.7-1.6 1.6-1.6h1.8c.9 0 1.6.7 1.6 1.6v3.2h2.2V8.6c0-.9.7-1.6 1.6-1.6h3.2c.9 0 1.6.7 1.6 1.6v7.6H11.8z'],
          ['p', 'M15.6 16.2h13.8c0 5.4-1.4 9.6-1.4 14.2H17c0-4.6-1.4-8.8-1.4-14.2z'],
          ['p', 'M16.2 30.4h12.6c1.4 0 2.5 1.1 2.5 2.5v.5H13.7v-.5c0-1.4 1.1-2.5 2.5-2.5z'],
          ['p', 'M13.6 33.4c0-1.5 1.2-2.6 2.7-2.6h12.4c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H16.6c-1.7 0-3-1.3-3-3z'],
          ['l', 'M15.8 23.2c4.4 1.8 8.8 1.8 13.4 0']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'], ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['l', 'M27.2 12.2c2.8 2.6 4.6 6 5.2 9.6'],
          ['l', 'M17.6 27.4c2.6 1.2 4.6 1.8 6.8 2'],
          ['c', 11.4, 22.4, 0.9]],
      b: [['p', 'M22.5 5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z'],
          ['p', 'M22.5 7.8c4 3.8 7.2 7.8 7.2 11.8 0 2.9-1.7 5.2-3.9 6.4h-6.6c-2.2-1.2-3.9-3.5-3.9-6.4 0-4 3.2-8 7.2-11.8z'],
          ['l', 'M22.5 13.4v6.4'],
          ['p', 'M17.4 25.4h10.2c1.3 0 2.3 1 2.3 2.2s-1 2.2-2.3 2.2H17.4c-1.3 0-2.3-1-2.3-2.2s1-2.2 2.3-2.2z'],
          ['p', 'M19.6 29.8h5.8c0 1.7.5 2.8 1.1 4.2h-8c.6-1.4 1.1-2.5 1.1-4.2z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z']],
      q: [['p', 'M11.8 21.4 13.6 11.4c.2-1 1.5-1.3 2.1-.4l4.3 5.6 2-8.4c.3-1.2 2-1.2 2.3 0l2 8.4 4.3-5.6c.6-.9 1.9-.6 2.1.4l1.8 10z'],
          ['l', 'M11.8 21.4h21.4'],
          ['c', 13.6, 10.4, 1.6], ['c', 22.5, 6.9, 1.6], ['c', 31.4, 10.4, 1.6],
          ['p', 'M15.8 21.4c0 4.6-1.4 8.6-2 12h17.4c-.6-3.4-2-7.4-2-12z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z']],
      k: [['l', 'M22.5 3.4v8.6'], ['l', 'M19.2 6.4h6.6'],
          ['p', 'M15.4 10.8h14.2c1 0 1.8.8 1.8 1.8v4.2c0 1.6-1.3 2.9-2.9 2.9H16.5c-1.6 0-2.9-1.3-2.9-2.9v-4.2c0-1 .8-1.8 1.8-1.8z'],
          ['p', 'M17.2 19.7h10.6c0 4.6-1.3 9.1-1.8 13.7H19c-.5-4.6-1.8-9.1-1.8-13.7z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z']]
    },

    /* ---------------- line: minimal geometric, monoline, no fill ---------------- */
    line: {
      p: [['p', 'M22.5 6.8a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z'],
          ['p', 'M18.2 17.4h8.6'],
          ['p', 'M19.4 17.4 21.2 33.4h2.6l1.8-16'],
          ['p', 'M14.6 33.4h15.8v6.4H14.6z']],
      r: [['p', 'M12.6 8.4h4.6v2.8h3.6V8.4h3.4v2.8h3.6V8.4h4.6v7.2H12.6z'],
          ['p', 'M16.4 15.6 18.2 33.4h8.6l1.8-17.8'],
          ['p', 'M13.4 33.4h18.2v6.4H13.4z']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'], ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'], ['c', 11.4, 22.4, 0.9]],
      b: [['p', 'M22.5 5.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z'],
          ['p', 'M22.5 9.4 28.4 19.4c1 1.7-.2 3.4-2.2 3.4h-7.4c-2 0-3.2-1.7-2.2-3.4z'],
          ['p', 'M17.6 23.2h9.8'],
          ['p', 'M19.2 23.2 17.8 33.4h9.4l-1.4-10.2'],
          ['p', 'M14.2 33.4h16.6v6.4H14.2z']],
      q: [['c', 13.4, 10.6, 1.2], ['c', 22.5, 8.2, 1.2], ['c', 31.6, 10.6, 1.2],
          ['p', 'M11.6 20.4 13.4 10.6 18 16.2 22.5 8.2 27 16.2 31.6 10.6 33.4 20.4z'],
          ['p', 'M15.4 20.4 13.6 33.4h17.8l-1.8-13'],
          ['p', 'M12.6 33.4h19.8v6.4H12.6z']],
      k: [['l', 'M22.5 3.4v7.6'], ['l', 'M19.2 6.6h6.6'],
          ['p', 'M15.4 11.2h14.2v5.6c0 1.2-1 2-2.2 2H17.6c-1.2 0-2.2-.8-2.2-2z'],
          ['p', 'M16.8 18.8 15.2 33.4h14.6l-1.6-14.6'],
          ['p', 'M12.8 33.4h19.4v6.4H12.8z']]
    },

    /* ---------------- orn: engraved Arabic/Islamic feel, gold edges ---------------- */
    orn: {
      p: [['p', 'M22.5 6.8a5 5 0 1 1 0 10 5 5 0 0 1 0-10z'],
          ['f', 'M17.4 16.4h10.2v2H17.4z'],
          ['p', 'M22.5 15.6 29.2 24c0 3.4-2.2 6-3.4 9.4h-6.6c-1.2-3.4-3.4-6-3.4-9.4z'],
          ['f', 'M22.5 20 26.4 24.6c0 2.4-1.1 4.3-1.9 6.2h-4c-.8-1.9-1.9-3.8-1.9-6.2z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z'],
          ['f', 'M13.8 35.4h17.4v1.7H13.8z']],
      r: [['p', 'M11.8 8.6c0-.9.7-1.6 1.6-1.6h3.2c.9 0 1.6.7 1.6 1.6v3.2h2.2V8.6c0-.9.7-1.6 1.6-1.6h1.8c.9 0 1.6.7 1.6 1.6v3.2h2.2V8.6c0-.9.7-1.6 1.6-1.6h3.2c.9 0 1.6.7 1.6 1.6v7.6H11.8z'],
          ['f', 'M12.4 14.4h20v2h-20z'],
          ['p', 'M15.6 16.2h13.8c0 5.4-1.4 9.6-1.4 14.2H17c0-4.6-1.4-8.8-1.4-14.2z'],
          ['f', 'M22.5 19.8c2.3 1.9 3.6 3.9 3.6 6v5.2h-7.2v-5.2c0-2.1 1.3-4.1 3.6-6z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z'],
          ['f', 'M13.8 35.4h17.4v1.7H13.8z']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'], ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['l', 'M27 12.4c2.8 2.7 4.5 6 5 9.6'],
          ['l', 'M16.8 27.6c2.6 1.2 4.5 1.7 6.6 1.9'],
          ['c', 11.2, 22.2, 1.1]],
      b: [['c', 22.5, 5.4, 1.5],
          ['p', 'M22.5 7.6c4.4 4 7.6 8 7.6 12 0 2.9-1.8 5.2-4 6.4h-7.2c-2.2-1.2-4-3.5-4-6.4 0-4 3.2-8 7.6-12z'],
          ['f', 'M22.5 12.8c-2.3 2.5-3.8 5-3.8 7.2 0 1.7.9 3.2 2.1 4.1h3.4c1.2-.9 2.1-2.4 2.1-4.1 0-2.2-1.5-4.7-3.8-7.2z'],
          ['p', 'M17.4 25.4h10.2c1.3 0 2.3 1 2.3 2.2s-1 2.2-2.3 2.2H17.4c-1.3 0-2.3-1-2.3-2.2s1-2.2 2.3-2.2z'],
          ['f', 'M17.4 26.2h10.2v1.8H17.4z'],
          ['p', 'M19.6 29.8h5.8c0 1.7.5 2.8 1.1 4.2h-8c.6-1.4 1.1-2.5 1.1-4.2z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z'],
          ['f', 'M13.8 35.4h17.4v1.7H13.8z']],
      q: [['c', 13.6, 10.4, 1.6], ['c', 22.5, 6.9, 1.6], ['c', 31.4, 10.4, 1.6],
          ['p', 'M11.8 21.4 13.6 11.4c.2-1 1.5-1.3 2.1-.4l4.3 5.6 2-8.4c.3-1.2 2-1.2 2.3 0l2 8.4 4.3-5.6c.6-.9 1.9-.6 2.1.4l1.8 10z'],
          ['f', 'M12.6 20.6h19.8v2H12.6z'],
          ['p', 'M15.8 21.4c0 4.6-1.4 8.6-2 12h17.4c-.6-3.4-2-7.4-2-12z'],
          ['f', 'M22.5 23.2 26.3 27.4 22.5 31.8 18.7 27.4z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z'],
          ['f', 'M13.8 35.4h17.4v1.7H13.8z']],
      k: [['l', 'M22.5 3.4v8.6'], ['l', 'M19.2 6.4h6.6'],
          ['p', 'M15.4 10.8h14.2c1 0 1.8.8 1.8 1.8v4.2c0 1.6-1.3 2.9-2.9 2.9H16.5c-1.6 0-2.9-1.3-2.9-2.9v-4.2c0-1 .8-1.8 1.8-1.8z'],
          ['c', 22.5, 13.9, 1.5],
          ['p', 'M17.2 19.7h10.6c0 4.6-1.3 9.1-1.8 13.7H19c-.5-4.6-1.8-9.1-1.8-13.7z'],
          ['f', 'M22.5 21.6 26 25.4 22.5 29.8 19 25.4z'],
          ['p', 'M12.2 33.4c0-1.5 1.2-2.6 2.7-2.6h15.2c1.5 0 2.7 1.1 2.7 2.6v4.2c0 1.7-1.3 3-3 3H15.2c-1.7 0-3-1.3-3-3z'],
          ['f', 'M13.8 35.4h17.4v1.7H13.8z']]
    },

    /* ---------------- cyber: neon hologram, sharp geometry, lit edges ---------------- */
    cyber: {
      p: [['p', 'M22.5 6.4 27.4 9.4v6l-4.9 3-4.9-3v-6z'],
          ['p', 'M18.6 18.4h7.8l1.6 14.6h-11z'],
          ['p', 'M13.6 33h17.8v6.6H13.6z']],
      r: [['p', 'M12.4 8h5v3.4h3.2V8h3.8v3.4h3.2V8h5v7.6H12.4z'],
          ['p', 'M15.6 15.6h13.8l1.2 17.4H14.4z'],
          ['p', 'M13 33h18.8v6.6H13z']],
      n: [['p', 'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18'], ['p', 'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10'],
          ['l', 'M27 12.4c2.8 2.7 4.5 6 5 9.6'],
          ['c', 11.2, 22.4, 0.9]],
      b: [['c', 22.5, 5.6, 1.5],
          ['p', 'M22.5 8 29.4 19.4 22.5 26.6 15.6 19.4z'],
          ['p', 'M16.6 26.6h11.8l1 3.4H15.6z'],
          ['p', 'M17.2 30h10.6l1.2 3H16z'],
          ['p', 'M13.6 33h17.8v6.6H13.6z']],
      q: [['c', 13.4, 10.6, 1.5], ['c', 22.5, 8, 1.5], ['c', 31.6, 10.6, 1.5],
          ['p', 'M11.6 21 13.4 10.6 18 16.4 22.5 8 27 16.4 31.6 10.6 33.4 21z'],
          ['p', 'M15.6 21h13.8l1.4 12H14.2z'],
          ['p', 'M13 33h18.8v6.6H13z']],
      k: [['l', 'M22.5 3.2v8.4'], ['l', 'M19 6.4h7'],
          ['p', 'M15.4 11.2h14.2v5.2l-2.4 2.8H17.8l-2.4-2.8z'],
          ['p', 'M17.2 19.2h10.6l1.2 13.8H16z'],
          ['p', 'M13 33h18.8v6.6H13z']]
    }
  };

  const PAINT = {
    cyber: {
      w: { body: 'fill="url(#pgCyberW)" stroke="#3E9E9C" stroke-width="1.6" stroke-linejoin="miter"',
           line: 'fill="none" stroke="#3E9E9C" stroke-width="1.2" stroke-linecap="round"',
           dot: 'fill="#2F8482" stroke="none"',
           hi: 'fill="none" stroke="#FFFFFF" stroke-width="1" opacity=".55"',
           f2: 'fill="#3E9E9C" stroke="none"' },
      b: { body: 'fill="url(#pgCyberB)" stroke="#7B6BD6" stroke-width="1.6" stroke-linejoin="miter"',
           line: 'fill="none" stroke="#9A8CE6" stroke-width="1.2" stroke-linecap="round"',
           dot: 'fill="#B0A4EE" stroke="none"',
           hi: 'fill="none" stroke="#CFC7FA" stroke-width="1" opacity=".4"',
           f2: 'fill="#7B6BD6" stroke="none"' }
    },
    orn: {
      w: { body: 'fill="url(#pgOrnW)" stroke="#A8811F" stroke-width="1.8" stroke-linejoin="round"',
           line: 'fill="none" stroke="#6E4E12" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"',
           dot: 'fill="#6E4E12" stroke="none"',
           hi: 'fill="none" stroke="#FFF8E2" stroke-width="1.2"',
           f2: 'fill="#6E4E12" stroke="none"' },
      b: { body: 'fill="url(#pgOrnB)" stroke="#D9B44A" stroke-width="1.8" stroke-linejoin="round"',
           line: 'fill="none" stroke="#EFCF85" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"',
           dot: 'fill="#EFCF85" stroke="none"',
           hi: 'fill="none" stroke="#FFE9AE" stroke-width="1.2" opacity=".4"',
           f2: 'fill="#EFCF85" stroke="none"' }
    },
    wood: {
      w: { body: 'fill="url(#pgWoodW)" stroke="#5A3A21" stroke-width="1.5" stroke-linejoin="round"',
           line: 'fill="none" stroke="#A9805A" stroke-width=".9" stroke-linecap="round"',
           dot: 'fill="#4A2F1A" stroke="none"',
           hi: 'fill="none" stroke="#FFF6E4" stroke-width="1.2" stroke-linecap="round" opacity=".5"' },
      b: { body: 'fill="url(#pgWoodB)" stroke="#1A110A" stroke-width="1.5" stroke-linejoin="round"',
           line: 'fill="none" stroke="#A97B4A" stroke-width=".9" stroke-linecap="round"',
           dot: 'fill="#F0DCBE" stroke="none"',
           hi: 'fill="none" stroke="#FFD9A8" stroke-width="1.2" stroke-linecap="round" opacity=".35"' }
    },
    line: {
      w: { body: 'fill="none" stroke="#1C1C26" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"',
           line: 'fill="none" stroke="#1C1C26" stroke-width="1.8" stroke-linecap="round"',
           dot: 'fill="#1C1C26" stroke="none"',
           hi: 'fill="none" stroke="#1C1C26" stroke-width="1.8"',
           halo: 'fill="none" stroke="#F4F4FA" stroke-width="3.9" stroke-linejoin="round" stroke-linecap="round"' },
      b: { body: 'fill="none" stroke="#F3F3FA" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"',
           line: 'fill="none" stroke="#F3F3FA" stroke-width="1.8" stroke-linecap="round"',
           dot: 'fill="#F3F3FA" stroke="none"',
           hi: 'fill="none" stroke="#F3F3FA" stroke-width="1.8"',
           halo: 'fill="none" stroke="#17171F" stroke-width="3.9" stroke-linejoin="round" stroke-linecap="round"' }
    },
    flat: {
      w: { body: 'fill="#FFFFFF" stroke="#101014" stroke-width="0.9" stroke-linejoin="miter"',
           line: 'fill="none" stroke="#101014" stroke-width="0.85" stroke-linecap="butt"',
           dot: 'fill="#15151A" stroke="none"',
           hi: 'fill="none" stroke="#FFFFFF" stroke-width="1"' },
      b: { body: 'fill="#12121A" stroke="#12121A" stroke-width="0.9" stroke-linejoin="miter"',
           line: 'fill="none" stroke="#EDEDF6" stroke-width="0.85" stroke-linecap="butt"',
           dot: 'fill="#EDEDF6" stroke="none"',
           hi: 'fill="none" stroke="#17171F" stroke-width="1"' }
    },
    bold: {
      w: { body: 'fill="#FFFFFF" stroke="#0E1015" stroke-width="2.6" stroke-linejoin="round"',
           line: 'fill="none" stroke="#0E1015" stroke-width="2.2" stroke-linecap="round"',
           dot: 'fill="#14161B" stroke="none"',
           hi: 'fill="none" stroke="#FFFFFF" stroke-width="1"' },
      b: { body: 'fill="#262B35" stroke="#0B0D11" stroke-width="2.6" stroke-linejoin="round"',
           line: 'fill="none" stroke="#E9EDF6" stroke-width="2.2" stroke-linecap="round"',
           dot: 'fill="#E9EDF6" stroke="none"',
           hi: 'fill="none" stroke="#262B35" stroke-width="1"' }
    },
    glass: {
      w: { body: 'fill="url(#pgGlassW)" stroke="#48502F" stroke-width="1.5" stroke-linejoin="round"',
           line: 'fill="none" stroke="#48502F" stroke-width="1.1" stroke-linecap="round"',
           dot: 'fill="#48502F" stroke="none"',
           hi: 'fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity=".95"' },
      b: { body: 'fill="url(#pgGlassB)" stroke="#D3DAF0" stroke-width="1.5" stroke-linejoin="round"',
           line: 'fill="none" stroke="#C9D2EC" stroke-width="1.1" stroke-linecap="round"',
           dot: 'fill="#C9D2EC" stroke="none"',
           hi: 'fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity=".45"' }
    }
  };

  /* gloss: a specular streak laid over the body of the glass set */
  const GLOSS = {
    p: 'M19.6 9.6c2 0 3.4 1.4 3.4 3.2',
    r: 'M13.4 10.6v6.6', n: 'M25.4 12.4c2.4 1.6 4 4 4.8 7.2',
    b: 'M19.4 12.6c2.6 1.8 4.2 4.2 4.8 7.2', q: 'M13.4 13.4l1.2 10', k: 'M18.4 14.4c2.6 1.4 4.2 3.4 4.8 6'
  };

  function svgOf(setId, type, color) {
    const geo = GEO[setId][type] || [];
    const P = PAINT[setId][color === 'b' ? 'b' : 'w'];
    function draw(paint, skipDots) {
      let o = '';
      geo.forEach(function (it) {
        if (it[0] === 'p') o += '<path d="' + it[1] + '" ' + paint.body + '/>';
        else if (it[0] === 'l') o += '<path d="' + it[1] + '" ' + paint.line + '/>';
        else if (it[0] === 'f') o += '<path d="' + it[1] + '" ' + (paint.f2 || 'fill="none"') + '/>';
        else if (it[0] === 'c' && !skipDots) o += '<circle cx="' + it[1] + '" cy="' + it[2] + '" r="' + it[3] + '" ' + paint.dot + '/>';
      });
      return o;
    }
    /* the monoline set sits on a contrasting halo, so it reads on both square colours */
    let out = P.halo ? draw({ body: P.halo, line: P.halo, dot: P.halo }, true) + draw(P) : draw(P);
    if (setId === 'glass' && GLOSS[type]) out += '<path d="' + GLOSS[type] + '" ' + P.hi + '/>';
    /* bold pieces carry an inner shadow, which is what separates them from flat */
    if (setId === 'bold') out = '<g filter="url(#pgBoldShadow)">' + out + '</g>';
    /* cyber pieces glow: the blurred copy of the neon strokes sits under the piece */
    if (setId === 'cyber') out = '<g filter="url(#pgNeon)">' + out + '</g>';
    return out;
  }

  return { ids: ['flat', 'bold', 'glass', 'wood', 'line', 'orn', 'cyber'], svgOf: svgOf };
})();

/* one gradient pair for the glass set, injected once */
function pieceSetDefs() {
  if (document.getElementById('pgDefs')) return;
  const d = document.createElement('div');
  d.id = 'pgDefs';
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = '<svg width="0" height="0"><defs>' +
    '<linearGradient id="pgGlassW" x1="0" y1="0" x2="0.35" y2="1">' +
      '<stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#F4F8EC"/><stop offset="1" stop-color="#D8E2C6"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgGlassB" x1="0" y1="0" x2="0.35" y2="1">' +
      '<stop offset="0" stop-color="#4A4A56"/><stop offset=".5" stop-color="#22222B"/><stop offset="1" stop-color="#0B0B0F"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgCyberW" x1="0" y1="0" x2=".3" y2="1">' +
      '<stop offset="0" stop-color="#F4F8FA"/><stop offset=".55" stop-color="#DCE6EA"/><stop offset="1" stop-color="#BFCFD6"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgCyberB" x1="0" y1="0" x2=".3" y2="1">' +
      '<stop offset="0" stop-color="#2C2745"/><stop offset=".55" stop-color="#1B1729"/><stop offset="1" stop-color="#100D1A"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgOrnW" x1="0" y1="0" x2=".3" y2="1">' +
      '<stop offset="0" stop-color="#FDF8E9"/><stop offset=".55" stop-color="#EFE1C0"/><stop offset="1" stop-color="#DBC69A"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgOrnB" x1="0" y1="0" x2=".3" y2="1">' +
      '<stop offset="0" stop-color="#2C2338"/><stop offset=".5" stop-color="#171021"/><stop offset="1" stop-color="#0A0710"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgWoodW" x1="0" y1="0" x2=".35" y2="1">' +
      '<stop offset="0" stop-color="#F6E8CC"/><stop offset=".5" stop-color="#E3C89F"/><stop offset="1" stop-color="#C49E6C"/>' +
    '</linearGradient>' +
    '<linearGradient id="pgWoodB" x1="0" y1="0" x2=".35" y2="1">' +
      '<stop offset="0" stop-color="#7C5432"/><stop offset=".5" stop-color="#4A2E1A"/><stop offset="1" stop-color="#28180D"/>' +
    '</linearGradient>' +
    '<filter id="pgNeon" x="-18%" y="-18%" width="136%" height="136%">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation=".8" result="nb"/>' +
      '<feComponentTransfer in="nb" result="nbo"><feFuncA type="linear" slope=".4"/></feComponentTransfer>' +
      '<feMerge><feMergeNode in="nbo"/><feMergeNode in="SourceGraphic"/></feMerge>' +
    '</filter>' +
    '<filter id="pgBoldShadow" x="-25%" y="-25%" width="150%" height="150%">' +
      '<feComponentTransfer in="SourceAlpha"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>' +
      '<feGaussianBlur stdDeviation="1.5"/><feOffset dx="1.4" dy="2" result="off"/>' +
      '<feFlood flood-color="#000000" flood-opacity=".55"/>' +
      '<feComposite in2="off" operator="in"/>' +
      '<feComposite in2="SourceAlpha" operator="in"/>' +
      '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>' +
    '</filter>' +
    '</defs></svg>';
  document.body.appendChild(d);
}

if (typeof module !== 'undefined') module.exports = { PIECE_SETS, pieceSetDefs };

;
/* Icons: Lucide (ISC). Inner markup of each 24x24 stroke icon. */
const ICONS = {"user": "<circle cx=\"12\" cy=\"8\" r=\"5\"/> <path d=\"M20 21a8 8 0 0 0-16 0\"/>", "camera": "<path d=\"M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z\"/> <circle cx=\"12\" cy=\"13\" r=\"3\"/>", "trophy": "<path d=\"M6 9H4.5a2.5 2.5 0 0 1 0-5H6\"/> <path d=\"M18 9h1.5a2.5 2.5 0 0 0 0-5H18\"/> <path d=\"M4 22h16\"/> <path d=\"M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22\"/> <path d=\"M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22\"/> <path d=\"M18 2H6v7a6 6 0 0 0 12 0V2Z\"/>", "globe": "<circle cx=\"12\" cy=\"12\" r=\"10\"/> <path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/> <path d=\"M2 12h20\"/>", "power": "<path d=\"M12 2v10\"/> <path d=\"M18.4 6.6a9 9 0 1 1-12.77.04\"/>", "clockOff": "<circle cx=\"12\" cy=\"12\" r=\"9\" opacity=\".45\"/> <path d=\"M12 7.5V12l3 2\" opacity=\".45\"/> <path d=\"M4 4l16 16\"/>", "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/> <path d=\"M12 7.5V12l3 2\"/>", "history": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/> <path d=\"M3 3v5h5\"/> <path d=\"M12 7v5l4 2\"/>", "undo": "<path d=\"M9 14 4 9l5-5\"/> <path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>", "redo": "<path d=\"m15 14 5-5-5-5\"/> <path d=\"M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13\"/>", "flip": "<path d=\"M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3\"/> <path d=\"M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3\"/> <path d=\"M4 12H2\"/> <path d=\"M10 12H8\"/> <path d=\"M16 12h-2\"/> <path d=\"M22 12h-2\"/>", "newgame": "<path d=\"M5 12h14\"/> <path d=\"M12 5v14\"/>", "draw": "<path d=\"m11 17 2 2a1 1 0 1 0 3-3\"/> <path d=\"m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4\"/> <path d=\"m21 3 1 11h-2\"/> <path d=\"M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3\"/> <path d=\"M3 4h8\"/>", "resign": "<path d=\"M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z\"/> <line x1=\"4\" x2=\"4\" y1=\"22\" y2=\"15\"/>", "copy": "<rect x=\"9\" y=\"9\" width=\"12\" height=\"12\" rx=\"2\"/> <path d=\"M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1\"/>", "settings": "<path d=\"M20 7h-9\"/> <path d=\"M14 17H5\"/> <circle cx=\"17\" cy=\"17\" r=\"3\"/> <circle cx=\"7\" cy=\"7\" r=\"3\"/>", "close": "<path d=\"M18 6 6 18\"/> <path d=\"m6 6 12 12\"/>", "chevron": "<path d=\"m6 9 6 6 6-6\"/>", "play": "<polygon points=\"6 3 20 12 6 21 6 3\"/>", "plus": "<path d=\"M5 12h14\"/> <path d=\"M12 5v14\"/>", "trash": "<path d=\"M3 6h18\"/> <path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\"/> <path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\"/> <line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\"/> <line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\"/>", "home": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/> <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>", "music": "<path d=\"M9 18V5l12-2v13\"/> <circle cx=\"6\" cy=\"18\" r=\"3\"/> <circle cx=\"18\" cy=\"16\" r=\"3\"/>", "speaker": "<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\"/> <path d=\"M16 9a5 5 0 0 1 0 6\"/> <path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\"/>", "speakerOff": "<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\"/> <path d=\"M16 9a5 5 0 0 1 0 6\"/> <path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\"/> <line x1=\"2\" y1=\"2\" x2=\"22\" y2=\"22\"/>", "chat": "<path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\"/>", "more": "<circle cx=\"12\" cy=\"12\" r=\"1\"/> <circle cx=\"19\" cy=\"12\" r=\"1\"/> <circle cx=\"5\" cy=\"12\" r=\"1\"/>", "arrow": "<path d=\"m12 19-7-7 7-7\"/> <path d=\"M19 12H5\"/>", "star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>", "zap": "<path d=\"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z\"/>", "flame": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z\"/>", "share": "<circle cx=\"18\" cy=\"5\" r=\"3\"/> <circle cx=\"6\" cy=\"12\" r=\"3\"/> <circle cx=\"18\" cy=\"19\" r=\"3\"/> <line x1=\"8.59\" x2=\"15.42\" y1=\"13.51\" y2=\"17.49\"/> <line x1=\"15.41\" x2=\"8.59\" y1=\"6.51\" y2=\"10.49\"/>", "check": "<path d=\"M20 6 9 17l-5-5\"/>", "pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/>"};
function icon(name, cls){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" class="' + (cls||'') + '" aria-hidden="true">' + (ICONS[name]||'') + '</svg>';
}
ICONS.search = '<circle cx="11" cy="11" r="7"/> <path d="m20 20-3.5-3.5"/>';
/* two more Lucide shapes (ISC) used by the end-screen stats */
ICONS.target = '<circle cx="12" cy="12" r="10"/> <circle cx="12" cy="12" r="6"/> <circle cx="12" cy="12" r="2"/>';
ICONS.alert = '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/> <path d="M12 9v4"/> <path d="M12 17h.01"/>';

;
/* App logo: purple gradient tile + gold crown + ivory knight. */
function logoSvg(cls) {
  return '<svg viewBox="0 0 64 64" class="' + (cls || '') + '" aria-hidden="true">' +
    '<defs>' +
      '<linearGradient id="lgTile" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#8B5CF6"/><stop offset="0.55" stop-color="#6A2BE0"/><stop offset="1" stop-color="#4C1D95"/>' +
      '</linearGradient>' +
      '<linearGradient id="lgGold" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#F0CE72"/><stop offset="1" stop-color="#C79A2E"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<rect x="1.5" y="1.5" width="61" height="61" rx="17" fill="url(#lgTile)" stroke="rgba(212,167,58,.5)" stroke-width="1.4"/>' +
    '<rect x="5" y="5" width="54" height="54" rx="14" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="1"/>' +
    '<path d="M21.5 22.5 L26 14.6 L32 20.2 L38 14.6 L42.5 22.5 V26 H21.5 Z" fill="url(#lgGold)"/>' +
    '<circle cx="26" cy="14.4" r="1.5" fill="#F0CE72"/><circle cx="32" cy="20" r="1.5" fill="#F0CE72"/><circle cx="38" cy="14.4" r="1.5" fill="#F0CE72"/>' +
    '<g transform="translate(13,24) scale(0.42)">' + (PIECE_RAW.w.n || '') + '</g>' +
    '</svg>';
}

;
const LOGO_SRC = 'home-logo.webp';

;
/* The king's verdict. Pure logic: takes what happened in one finished game and
   returns a short line in the king's voice plus the numbers under it.
   Every claim in a line is backed by a field in ctx; nothing is invented.

   ctx = { lang, result:'win'|'lose'|'draw', reason, color:'w'|'b', sans:[san...],
           mat:[my material lead after each ply, mat[0]=0] | null,
           durationSec|null, oppName, acc:{my,op}|null, cls:[class per ply]|null, opening:{ar,en}|null } */
var King = (function () {
  function hash(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function pick(list, seed) { return list[seed % list.length]; }
  function fill(s, d) { return s.replace(/\{(\w+)\}/g, function (_, k) { return d[k] === undefined ? '' : d[k]; }); }

  function facts(c) {
    const f = { plies: c.sans.length, moves: Math.ceil(c.sans.length / 2) };
    const mine = c.color === 'w' ? 0 : 1;
    f.myBlunders = 0; f.opBlunders = 0; f.myMistakes = 0; f.brilliant = 0; f.firstBlunder = 0;
    if (c.cls) {
      c.cls.forEach(function (k, i) {
        const me = (i % 2) === mine;
        if (k === 'blunder') { if (me) { f.myBlunders++; if (!f.firstBlunder) f.firstBlunder = Math.floor(i / 2) + 1; } else f.opBlunders++; }
        if (k === 'mistake' && me) f.myMistakes++;
        if (k === 'brilliant' && me) f.brilliant++;
      });
    }
    f.maxLead = 0; f.minLead = 0; f.swingMove = 0; f.swing = 0;
    if (c.mat) {
      for (let i = 0; i < c.mat.length; i++) {
        if (c.mat[i] > f.maxLead) f.maxLead = c.mat[i];
        if (c.mat[i] < f.minLead) f.minLead = c.mat[i];
        if (i > 0) {
          const d = Math.abs(c.mat[i] - c.mat[i - 1]);
          if (d > f.swing) { f.swing = d; f.swingMove = Math.ceil(i / 2); }
        }
      }
      f.finalLead = c.mat[c.mat.length - 1];
    }
    return f;
  }

  const L = {
    ar: {
      w_mateFast: ['خلّصتها في {n} نقلة. معرفتش أتنفس.', 'ماتّ في {n} نقلة. دي مش لعبة، دي إعدام بسرعة.'],
      w_comeback: ['كنت تحت بـ{x} نقاط وقلبتها. ده اللي أسميه صبر.', 'اتأخرت بـ{x} نقاط وماشلتش الراية. عجبني.'],
      w_clean: ['لعب نضيف. ولا غلطة فادحة تتحسب عليك.', 'دقتك {acc}% ومفيش غلطة قاتلة. اللعبة دي كانت بتاعة ملوك.'],
      w_sloppy: ['كسبت، بس {b} غلطات فادحة كتير. الخصم غلط أكتر منك وبس.', 'النتيجة ليك، واللعب مش كده. {b} غلطات فادحة ربنا ستر عليها.'],
      w_resign: ['استسلم في النقلة {n}. عرف قيمتك.', 'سابها في النقلة {n} وقال كفاية. حكمة منه.'],
      w_time: ['الساعة خلّصت عليه قبل ما تخلّص عليه. تمام، بس كمّل لحد الماتّ المرة الجاية.', 'كسبتها بالوقت مش بالماتّ. حلوة، بس مش فخر.'],
      w_long: ['{n} نقلة. طوّلت عليه لحد ما وقع. صبر محترم.', 'لعبة طويلة، {n} نقلة، وفضلت واقف. أحترم ده.'],
      w_default: ['كسبت. كان ممكن تكسب أنضف، بس الاسم مكتوب جنبك.', 'ماتش مقبول وكسبته. اكتب ده في سجلك.'],
      l_blunder: ['غلطة في نقلة {n}. هناك خسرت الماتش، والباقي كان تحصيل حاصل.'],
      l_throw: ['كنت قدام بـ{x} نقاط وخسرت. الكسبان اللي بيضيّع أخطر حاجة في الشطرنج.', 'كانت في إيدك بـ{x} نقاط وفلتت. دي مش خسارة، دي هدية.'],
      l_time: ['الساعة خلّصت عليك مش الخصم. وقتك ده سلاحك، ما تسيبوش يتحاسب عليك.', 'خسرت بالوقت. الفكرة كانت كويسة بس متأخرة.'],
      l_fast: ['اتماتّيت في {n} نقلة. ما لحقتش أحكم عليك.', '{n} نقلة وخلصت. دي مش خسارة، دي مرور.'],
      l_resign: ['استسلمت في النقلة {n}. قرار ذكي لو الخسارة مؤكدة، بس حاول قبلها.', 'رفعت الراية في النقلة {n}. مفيش عيب، بس ماخلّيتنيش أشوف الباقي.'],
      l_accurate: ['لعبت نضيف ({acc}%) وخسرت. الخصم كان أحسن شوية، وده بيحصل.', 'دقتك {acc}% وبرضه خسرت. دي لعبة بتوجع.'],
      l_default: ['خسرت. بس الخسارة دي أحسن من أي كتاب.', 'وقعت المرة دي. قوم والعب تاني.'],
      d_stalemate: ['جمود. كنت قدام بـ{x} نقاط وفلتت منك. حاجة تتعلّمها.', 'جمود. ما حدّش كسب.'],
      d_agree: ['اتفقتوا على التعادل. حكمة ولا خوف؟ مش هقول.', 'تعادل بالاتفاق. الاتنين كانوا شايفين النهاية.'],
      d_default: ['تعادل. ماحدّش كسب وماحدّش خسر.', 'تعادل. لسه الحكم مؤجّل.']
    },
    en: {
      w_mateFast: ['Mate in {n} moves. You gave no one time to breathe.', '{n} moves and done. That was not a game, it was an execution.'],
      w_comeback: ['You were down {x} points and turned it around. That is patience.', 'Down {x} points and you did not fold. I liked that.'],
      w_clean: ['Clean play. Not one serious blunder on your side.', '{acc}% accuracy and no fatal error. A game worth a crown.'],
      w_sloppy: ['You won, but {b} blunders is too many. The other side simply blundered more.', 'The result is yours, the play is not. {b} blunders got lucky.'],
      w_resign: ['They resigned on move {n}. They knew your worth.', 'Left it on move {n}. Wise of them.'],
      w_time: ['Their clock ran out before you finished them. Fine, but finish the job next time.', 'You won on time, not by mate. Good, not proud.'],
      w_long: ['{n} moves. You wore them down until they fell. Respect.', 'A long fight, {n} moves, and you stood. I respect that.'],
      w_default: ['You won. It could have been cleaner, but your name is on it.', 'A fair game and you took it. Write that down.'],
      l_blunder: ['A blunder on move {n}. That is where you lost it. The rest was formality.'],
      l_throw: ['You were {x} points ahead and lost. Throwing a winning position is the most dangerous thing in chess.', 'It was in your hands, {x} points up. That was not a loss, it was a gift.'],
      l_time: ['Your clock beat you, not them. Time is your weapon. Do not let it be used against you.', 'Lost on time. The idea was good, just late.'],
      l_fast: ['Mated in {n} moves. I had no time to judge you.', '{n} moves and over. That was not a loss, it was a drive-by.'],
      l_resign: ['You resigned on move {n}. Smart if it was lost, but try first.', 'Flag up on move {n}. No shame, but you did not let me see the rest.'],
      l_accurate: ['You played clean ({acc}%) and still lost. They were a bit better. It happens.', '{acc}% accuracy and still a loss. This game hurts.'],
      l_default: ['You lost. This loss teaches more than a book.', 'You fell this time. Get up and play again.'],
      d_stalemate: ['Stalemate. You were {x} points ahead and it slipped away. Learn from that.', 'Stalemate. Nobody won.'],
      d_agree: ['You agreed to a draw. Wisdom or fear? I will not say.', 'Draw by agreement. Both saw the end.'],
      d_default: ['A draw. Nobody won, nobody lost.', 'A draw. The verdict is postponed.']
    }
  };

  function verdict(c) {
    const lang = c.lang === 'en' ? 'en' : 'ar';
    const f = facts(c);
    const seed = hash((c.sans.join('') || 'x') + c.result + (c.reason || ''));
    const T = L[lang];
    const mate = c.reason === 'checkmate', time = c.reason === 'time', resign = c.reason === 'resign', stale = c.reason === 'stalemate', agree = c.reason === 'agreement';
    const acc = c.acc ? c.acc.my : null;
    const d = { n: f.moves, x: Math.round(Math.abs(f.maxLead) / 100), acc: acc, b: f.myBlunders };
    let key;
    if (c.result === 'win') {
      if (mate && f.moves <= 18) key = 'w_mateFast';
      else if (f.minLead <= -300) { key = 'w_comeback'; d.x = Math.round(Math.abs(f.minLead) / 100); }
      else if (c.cls && f.myBlunders >= 2) key = 'w_sloppy';
      else if (c.cls && acc >= 85 && f.myBlunders === 0) key = 'w_clean';
      else if (resign) key = 'w_resign';
      else if (time) key = 'w_time';
      else if (f.moves >= 50) key = 'w_long';
      else key = 'w_default';
    } else if (c.result === 'lose') {
      if (f.maxLead >= 300) { key = 'l_throw'; d.x = Math.round(f.maxLead / 100); }
      else if (time) key = 'l_time';
      else if (mate && f.moves <= 15) key = 'l_fast';
      else if (c.cls && f.firstBlunder) { key = 'l_blunder'; d.n = f.firstBlunder; }
      else if (resign) key = 'l_resign';
      else if (acc !== null && acc >= 80) key = 'l_accurate';
      else key = 'l_default';
    } else {
      if (stale) { key = 'd_stalemate'; d.x = Math.round(Math.max(0, f.maxLead) / 100); if (d.x < 3) { key = 'd_stalemate'; } }
      else if (agree) key = 'd_agree';
      else key = 'd_default';
    }
    let variants = T[key];
    /* a stalemate line that mentions a lead is only used if there was one */
    if (key === 'd_stalemate') variants = [(d.x >= 3) ? variants[0] : variants[1]];
    const line = fill(pick(variants, seed), d);

    const chips = [];
    const A = lang === 'ar';
    if (acc !== null) chips.push({ k: A ? 'دقتك' : 'Accuracy', v: acc + '%' });
    if (c.cls) chips.push({ k: A ? 'أخطاء فادحة' : 'Blunders', v: String(f.myBlunders) });
    chips.push({ k: A ? 'النقلات' : 'Moves', v: String(f.moves) });
    if (c.durationSec != null) {
      const m = Math.floor(c.durationSec / 60), s = c.durationSec % 60;
      chips.push({ k: A ? 'المدة' : 'Time', v: m + ':' + (s < 10 ? '0' : '') + s });
    }
    const opening = c.opening ? (A ? c.opening.ar : c.opening.en) : '';
    return { key: key, line: line, chips: chips, opening: opening, facts: f };
  }
  return { verdict: verdict, facts: facts };
})();
if (typeof module !== 'undefined') module.exports = { King };

;
const I18N = {
  ar: {
    histToday:'اليوم', histYesterday:'أمس', histAll:'الكل', histWins:'فوز', histLosses:'خسارة', histOnline:'أونلاين', histComp:'كمبيوتر',
    histNoGames:'لسه مكتبش حاجة', histNoGamesBody:'العب أول مباراة وأنا أحكي لك اللي حصل فيها.', histNoFilter:'مفيش حاجة بالفلتر ده', histNoFilterBody:'جرّب «الكل» وأنا أوريك كل اللي لعبته.',
    brand:'شطرنج الأسطورة',
    you:'أنت', computer:'الحاسوب', white:'الأبيض', black:'الأسود',
    turnWhite:'دور الأبيض', turnBlack:'دور الأسود',
    check:'كش', checkmate:'كش مات', stalemate:'تعادل — جمود', draw:'تعادل',
    fifty:'تعادل — ٥٠ نقلة', gameOver:'انتهت المباراة',
    youWin:'كسبت', youLose:'الحاسوب كسب', drawResult:'تعادل',
    rematch:'إعادة المباراة', analyzeLoss:'حلّل المباراة وشوف أكبر غلطة', biggestMistakeMark:'أكبر غلطة', toHome:'الرئيسية', winTitle:'فوز', loseTitle:'هزيمة', endDraw:'تعادل', winnerLabel:'الفائز', vsLabel:'ضد', wonWord:'كسب',
    byAgreement:'بالاتفاق', byStalemate:'جمود',
    gamesTitle:'سجل المباريات', gamesEmpty:'مفيش مباريات محفوظة لسه. العب أول مباراة.', clearAll:'مسح الكل', themeLabel:'المظهر',
    piecesLabel:'شكل القطع', pcsClassic:'الكلاسيكي', pcsFlat:'مسطّح', pcsBold:'بارز', pcsGlass:'زجاجي', pcsWood:'خشبي', pcsLine:'خطّي', pcsOrn:'زخرفي', pcsCyber:'سايبر', delGame:'مسح المباراة', movesCount:'نقلة', cleared:'اتمسح',
    analyze:'تحليل المباراة', analyzing:'بيحلل المباراة…', kingReview:'الملك بيراجع النقلات…', chatTitle:'الشات', chatShort:'شات', chatSend:'إرسال',
    chatHint:'اكتب رسالة قصيرة', chatEmpty:'مفيش رسايل لسه. ابدأ بكلمة.', chatOffline:'غير متصل — الرسايل مش هتوصل',
    chatLiveNote:'متصل — الرسايل بتروح لصاحبك لحظيًا ومش بتتحفظ', chatAiNote:'بتراسل الحاسوب — الرسايل مش بتخرج من جهازك',
    chatP1:'لعبة حلوة', chatP2:'نقلة جامدة', chatP3:'استنيني شوية', chatP4:'بالتوفيق', chatP5:'غلطة مني', kingSays:'حكم الملك', accuracy:'الدقة', clsBest:'أفضل نقلة', clsGood:'جيد', clsInacc:'عدم دقة', clsMistake:'خطأ', clsBlunder:'خطأ فادح', sfLoading:'بيجهّز المحرك…', sfName:'ستوكفيش', clsBook:'افتتاحية', clsBrilliant:'نقلة عبقرية', backToLog:'السجل', you:'أنت', analysisTitle:'تحليل المباراة', evalTitle:'تقييم الموقف',
    youResigned:'استسلمت', computerResigned:'الحاسوب استسلم',
    winByTime:'كسبت بالوقت', loseByTime:'خسرت بالوقت',
    thinking:'يفكّر…',
    moveHistory:'سجل النقلات', noMoves:'مفيش نقلات لسه',
    reviewing:'وضع المراجعة', backToLive:'رجوع للنقلة الأخيرة',
    undo:'تراجع', redo:'إعادة', flip:'اقلب اللوحة', newGame:'مباراة جديدة',
    flipShort:'اقلب', newShort:'جديدة', drawShort:'تعادل', setShort:'إعدادات',
    offerDraw:'طلب تعادل', resign:'استسلام', settings:'الإعدادات',
    more:'المزيد', moreTitle:'خيارات المباراة', dangerZone:'خطر',
    newGameTitle:'مباراة جديدة', side:'اللون', random:'عشوائي',
    difficulty:'الصعوبة', easy:'سهل', medium:'متوسط', hard:'صعب',
    clock:'الساعة', clockOff:'بدون', minutes:'دقائق',
    start:'ابدأ', cancel:'إلغاء',
    ngStart:'ابدأ المباراة', ngType:'نوع اللعب', ngVsComputer:'ضد الكمبيوتر', ngVsFriend:'صديق على نفس الجهاز', ngOnline:'أونلاين',
    ngTime:'الوقت', ngNoClock:'بدون ساعة', ngBullet:'برق', ngBlitz:'خاطف', ngRapid:'متأني', ngCustom:'تخصيص',
    ngMin:'د', ngSec:'ث', ngStartTime:'وقت البداية', ngIncrement:'المضاف لكل نقلة', ngPickTime:'اختار الوقت',
    ngFriendHint:'لعبة على نفس الجهاز — اللون والصعوبة مش مستخدمين هنا.',
    ngLast:'آخر إعداد', ngQuick:'٣ دقائق ضد الكمبيوتر', ngToday:'افتتاح اليوم',
    onTitle:'العب مع صاحبك', onPick:'تحب تعمل إيه؟', onCreate:'أعمل غرفة', onJoin:'أنضم بكود', onCode:'الكود', onGo:'يلا',
    onRoomTitle:'غرفة اللعب', 
    acct:'الحساب', acctOff:'مش مسجل', acctSignIn:'تسجيل الدخول', acctSignUp:'حساب جديد', acctEmail:'الإيميل', acctPass:'الباسورد', acctGoogle:'الدخول بجوجل', acctOut:'خروج', acctSignedAs:'مسجل باسم', acctConfirm:'راجع إيميلك لتأكيد الحساب وبعدها سجّل دخول', acctErr:'حصلت مشكلة، جرب تاني', acctNeed:'اكتب الإيميل والباسورد', acctShort:'الباسورد لازم ٦ حروف على الأقل', acctSynced:'اتزامنت', authSwapUp:'معنديش حساب — أعمل حساب جديد', authSwapIn:'عندي حساب بالفعل — تسجيل الدخول', homeLogin:'تسجيل الدخول', friends:'الأصدقاء', frAdd:'أضف صديق باليوزر نيم أو الـ ID', frSearchPh:'اسم اللاعب أو الـ ID', frFind:'بحث', frRequests:'طلبات صداقة', frList:'أصدقائي', frEmpty:'لسه مفيش أصدقاء. ابحث بالـ ID وابعت طلب.', frSend:'إضافة', frSent:'الطلب اتبعت', frAccept:'قبول', frReject:'رفض', frRemove:'حذف', frPending:'في انتظار الموافقة', frNoRes:'مفيش نتائج', frYourId:'الـ ID بتاعك', frCopy:'نسخ', frCopied:'اتنسخ', idCopyHint:'النسخ التلقائي مش شغال هنا. الـ ID متحدد في الخانة — اضغط عليه مطوّل واختار «نسخ».', idNeed:'لسه مفيش ID ليك. سجّل دخولك الأول، وبعدها يبقى عندك ID تشاركه مع أصحابك.', frErr:'حصلت مشكلة، جرب تاني', frAdded:'بقيتوا أصدقاء', frDeclined:'اترفض', frRemoved:'اتشال', frOutgoing:'طلبات بعتتها', frChallenge:'تحدي', frChalTo:'هتحدي صديقك', onDrawDeclined:'صاحبك رفض التعادل', frSendChal:'ابعت التحدي', frChalSent:'التحدي اتبعت — مستني قبوله', frChalFail:'مش قادر أبعت التحدي دلوقتي', frChalDeclined:'صاحبك رفض التحدي', invTitle:'Invite request', invDeclined:'رفضت الدعوة', frShare:'شارك', frShareLine:'ضيفني في الشطرنج — الـ ID:', frShared:'اللينك اتنسخ', guestMerged:'تقدمك القديم اتزامن مع حسابك', frNoStats:'لسه مفيش مباريات', frRate:'التقييم', pfRecord:'سجلك حسب الوقت', pfLast:'آخر المباريات', pfAch:'الإنجازات', frOnline:'متصل الآن', frSeen:'آخر ظهور', minUnit:'دقيقة', unlimited:'بدون وقت', guestPlay:'العب كضيف', acctSettings:'إعدادات الحساب', acctChangePass:'تغيير كلمة السر', acctChangeEmail:'تغيير الإيميل', acctNewPass:'كلمة السر الجديدة', acctNewMail:'الإيميل الجديد', acctSaved:'اتحفظ ✅', acctMailSent:'راجع إيميلك الجديد لتأكيد التغيير', acctPassShort:'كلمة السر لازم ٦ حروف على الأقل', acctSame:'دي نفس كلمة السر القديمة، اكتب واحدة جديدة',
    playTitle:'العب', pickAi:'مع الحاسوب', pickOnline:'مع صاحبك', 
    pickLocal:'لاعبان على نفس الجهاز', 
    localTitle:'لاعبان على نفس الجهاز',
    
    boardFlip:'اللوحة', flipFixed:'ثابتة', flipAuto:'تتقلب لوحدها',
    drawAgree:'تعادل', drawLocalTitle:'تعادل بالاتفاق',
    drawLocalBody:'هل تتفقان على إنهاء المباراة بالتعادل؟',
    resignLocalBody:'هيستسلم اللاعب {side}، وتتحسب المباراة للاعب {other}.',
    onShareLink:'شارك اللينك', onLinkCopied:'لينك الدعوة اتنسخ', 
    onWaiting:'مستنيين صاحبك يدخل…', onHere:'صاحبك معاك', onConnecting:'بنتوصل…', onReconnecting:'الاتصال اتقطع، بحاول أرجع…', onError:'مش قادرين نوصل',
    onCancel:'إلغاء', onBadCode:'الكود ٦ حروف', onStart:'الماتش بدأ', onFriend:'صاحبك',
    onDrawSent:'عرضت تعادل، مستني رد صاحبك', onDrawAsk:'صاحبك عرض تعادل', onDrawYes:'أقبل', onDrawNo:'لأ',
    onResigned:'صاحبك انسحب', onBye:'صاحبك خرج من الغرفة', onRematchAsk:'صاحبك عايز ماتش تاني', onRematchSent:'طلبت ماتش تاني، مستني رد صاحبك', onRematchWaiting:'مستني صاحبك يقبل الماتش التاني',
    resignTitle:'استسلام؟',
    leaveGameTitle:'هيتلغي، متأكد؟', leaveGameYes:'خروج',
    resumeTitle:'عندك مباراة لسه مخلصة', resumeYes:'كمّل المباراة', resumeNew:'مباراة جديدة',
    drawTitle:'طلب تعادل', drawAccepted:'الحاسوب وافق على التعادل.',
    drawDeclined:'الحاسوب رفض طلب التعادل.',
    settingsTitle:'الإعدادات', language:'اللغة', sound:'الصوت', haptics:'الاهتزاز',
    coordinates:'الإحداثيات', sounds:'الأصوات', manageSounds:'إدارة الأصوات', soundHint:'بدون ملفات لحد دلوقتي',
    close:'إغلاق', done:'تم',
    soundsTitle:'الأصوات',
    
    groupPieceMoves:'حركة القطع', groupPieceCaptures:'أكل القطع', groupEvents:'أحداث المباراة',
    ev_move_p:'البيدق', ev_move_n:'الحصان', ev_move_b:'الفيل', ev_move_r:'الرخ', ev_move_q:'الملكة', ev_move_k:'الملك',
    ev_castle:'التبييت', ev_promotion:'الترقية', ev_check:'كش', ev_checkmate:'كش مات',
    ev_win:'الفوز', ev_lose:'الخسارة', ev_draw:'التعادل', ev_lowtime:'الوقت بيخلص',
    noSounds:'مفيش ملفات', oneSound:'ملف واحد', nSounds:'ملفات',
    test:'تجربة', addSound:'إضافة', remove:'مسح',
    usage:'المساحة المستخدمة:',
    
    customTag:'مخصص',
    fileTooBig:'الملف كبير، أقصى حجم ٣٠٠ كيلوبايت',
    storageFull:'مساحة التخزين اتمليت، امسح صوت قديم الأول',
    added:'تمت الإضافة', removed:'تم المسح',
    
    homePlay:'العب', homeSettings:'الإعدادات', homeExit:'الخروج', homeProfile:'الملف الشخصي',
    profileTitle:'الملف الشخصي', pName:'الاسم', pNamePh:'اكتب اسمك',
    pvEdit:'تعديل', pvAddFriends:'أضف أصدقاء', pvJoined:'انضم', pvWinRate:'نسبة الفوز', pvStats:'أرقامك', pvViewAll:'عرض الكل',
    pCountry:'البلد', pBio:'نبذة عنك', pDetails:'بياناتك', pBioPh:'مثال: بحب الشطرنج السريع وبألعب كل يوم',
    pAvatar:'الصورة الرمزية', uploadPhoto:'من الجهاز', pickPiece:'أو اختار قطعة',
    games:'مباريات', wins:'فوز', losses:'خسارة', draws:'تعادل', bestStreak:'أفضل سلسلة',
    lvl1:'مبتدئ', lvl2:'لاعب', lvl3:'متقدّم', lvl4:'محترف', lvl5:'أستاذ',
    pSaved:'اتحفظ', pSave:'حفظ',
    exitTitle:'الخروج من اللعبة', exitBody:'هتقفل اللعبة دلوقتي؟', exitYes:'اخرج',
    byeBack:'ابدأ من جديد',
    
    music:'موسيقى الخلفية', musicVol:'مستوى الموسيقى',
    data:'بياناتي', backup:'نسخة احتياطية',
    backupTitle:'نسخة احتياطية',
    
    copy:'انسخ', resume:'كمّل اللعبة', premove:'البري موف', pmClear:'تفريغ', pgnTitle:'نسخة PGN', openingLabel:'الافتتاحية', restore:'استعادة', copied:'اتنسخ', restored:'اترجعت', restoreFail:'الكود مش مظبوط',
    musicMuted:'الموسيقى مقفلة', musicPlayed:'الموسيقى شغالة',
    musicTrack:'التراك', 
    noMusic:'مفيش تراك', oneMusic:'تراك واحد', nMusic:'تراكات',
    langName:'العربية', langOther:'EN',
    whiteToMoveBy:'دور', onClock:'الوقت'
  },
  en: {
    histToday:'Today', histYesterday:'Yesterday', histAll:'All', histWins:'Wins', histLosses:'Losses', histOnline:'Online', histComp:'Computer',
    histNoGames:'Nothing recorded yet', histNoGamesBody:'Play your first game and I will tell you how it went.', histNoFilter:'Nothing with this filter', histNoFilterBody:'Try "All" and I will show you everything you played.',
    brand:'LEGEND CHESS',
    you:'You', computer:'Computer', white:'White', black:'Black',
    turnWhite:'White to move', turnBlack:'Black to move',
    check:'Check', checkmate:'Checkmate', stalemate:'Draw — stalemate', draw:'Draw',
    fifty:'Draw — fifty moves', gameOver:'Game over',
    youWin:'You win', youLose:'Computer wins', drawResult:'Draw',
    rematch:'Rematch', analyzeLoss:'Analyse the game and see your biggest mistake', biggestMistakeMark:'Biggest mistake', toHome:'Home', winTitle:'Victory', loseTitle:'Defeat', endDraw:'Draw', winnerLabel:'Winner', vsLabel:'vs', wonWord:'wins',
    byAgreement:'By agreement', byStalemate:'Stalemate',
    gamesTitle:'Game history', gamesEmpty:'No saved games yet. Play your first game.', clearAll:'Clear all', themeLabel:'Theme',
    piecesLabel:'Piece set', pcsClassic:'Classic', pcsFlat:'Flat', pcsBold:'Bold', pcsGlass:'Glass', pcsWood:'Wood', pcsLine:'Line', pcsOrn:'Ornamental', pcsCyber:'Cyber', delGame:'Delete game', movesCount:'moves', cleared:'Cleared',
    analyze:'Analyse game', analyzing:'Analysing…', kingReview:'The king is reviewing…', chatTitle:'Chat', chatShort:'Chat', chatSend:'Send',
    chatHint:'Type a short message', chatEmpty:'No messages yet. Say hello.', chatOffline:'Offline — messages will not arrive',
    chatLiveNote:'Live — messages reach your friend instantly and are not saved', chatAiNote:'You are talking to the computer — nothing leaves this device',
    chatP1:'Good game', chatP2:'Nice move', chatP3:'One sec', chatP4:'Good luck', chatP5:'My bad', kingSays:"The king's verdict", accuracy:'Accuracy', clsBest:'Best', clsGood:'Good', clsInacc:'Inaccuracy', clsMistake:'Mistake', clsBlunder:'Blunder', sfLoading:'Loading engine…', sfName:'Stockfish', clsBook:'Book', clsBrilliant:'Brilliant', backToLog:'Log', you:'You', analysisTitle:'Game analysis', evalTitle:'Evaluation',
    youResigned:'You resigned', computerResigned:'Computer resigned',
    winByTime:'You won on time', loseByTime:'You lost on time',
    thinking:'Thinking…',
    moveHistory:'Move history', noMoves:'No moves yet',
    reviewing:'Review mode', backToLive:'Back to latest',
    undo:'Undo', redo:'Redo', flip:'Flip board', newGame:'New game',
    flipShort:'Flip', newShort:'New', drawShort:'Draw', setShort:'Settings',
    offerDraw:'Offer draw', resign:'Resign', settings:'Settings',
    more:'More', moreTitle:'Match options', dangerZone:'Danger',
    newGameTitle:'New game', side:'Side', random:'Random',
    difficulty:'Difficulty', easy:'Easy', medium:'Medium', hard:'Hard',
    clock:'Clock', clockOff:'Off', minutes:'min',
    start:'Start', cancel:'Cancel',
    ngStart:'Start game', ngType:'Game type', ngVsComputer:'Vs computer', ngVsFriend:'Friend, same device', ngOnline:'Online',
    ngTime:'Time', ngNoClock:'No clock', ngBullet:'Bullet', ngBlitz:'Blitz', ngRapid:'Rapid', ngCustom:'Custom',
    ngMin:'m', ngSec:'s', ngStartTime:'Starting time', ngIncrement:'Increment per move', ngPickTime:'Pick a time',
    ngFriendHint:'Same device game — side and difficulty do not apply.',
    ngLast:'Last setup', ngQuick:'3 min vs computer', ngToday:'Opening of the day',
    onTitle:'Play a friend', onPick:'What do you want to do?', onCreate:'Create a room', onJoin:'Join with a code', onCode:'Room code', onGo:'Go',
    onRoomTitle:'Game room', 
    acct:'Account', acctOff:'Not signed in', acctSignIn:'Sign in', acctSignUp:'Create account', acctEmail:'Email', acctPass:'Password', acctGoogle:'Continue with Google', acctOut:'Sign out', acctSignedAs:'Signed in as', acctConfirm:'Check your email to confirm, then sign in', acctErr:'Something went wrong, try again', acctNeed:'Enter your email and password', acctShort:'Password needs 6 characters or more', acctSynced:'Synced', authSwapUp:'No account yet? Create one', authSwapIn:'Already have an account? Sign in', homeLogin:'Sign in', friends:'Friends', frAdd:'Add a friend by username or ID', frSearchPh:'Player name or ID', frFind:'Search', frRequests:'Friend requests', frList:'My friends', frEmpty:'No friends yet. Search an ID and send a request.', frSend:'Add', frSent:'Request sent', frAccept:'Accept', frReject:'Decline', frRemove:'Remove', frPending:'Request pending', frNoRes:'No results', frYourId:'Your ID', frCopy:'Copy', frCopied:'Copied', idCopyHint:'Automatic copy is not available here. Your ID is selected in the box — long-press it and choose Copy.', idNeed:'You do not have an ID yet. Sign in first and you will get an ID to share with friends.', frErr:'Something went wrong, try again', frAdded:'You are friends now', frDeclined:'Declined', frRemoved:'Removed', frOutgoing:'Sent requests', frChallenge:'Challenge', frChalTo:'Challenge', onDrawDeclined:'Your opponent declined the draw', frSendChal:'Send challenge', frChalSent:'Challenge sent — waiting for their answer', frChalFail:'Could not send the challenge', frChalDeclined:'Your friend declined the challenge', invTitle:'Invite request', invDeclined:'Invite declined', frShare:'Share', frShareLine:'Add me on Chess — ID:', frShared:'Link copied', guestMerged:'Your earlier progress is now on your account', frNoStats:'No games yet', frRate:'Rating', pfRecord:'Record by time', pfLast:'Recent games', pfAch:'Achievements', frOnline:'Online now', frSeen:'Last seen', minUnit:'min', unlimited:'No clock', achFirst:'First win', ach10:'10 games', ach50:'50 games', achStreak3:'3 wins in a row', achStreak5:'5 wins in a row', ach1400:'Rating 1400', guestPlay:'Play as guest', acctSettings:'Account settings', acctChangePass:'Change password', acctChangeEmail:'Change email', acctNewPass:'New password', acctNewMail:'New email', acctSaved:'Saved', acctMailSent:'Check your new email to confirm the change', acctPassShort:'Password needs 6 characters or more', acctSame:'That is the same as your old password, pick a new one',
    playTitle:'Play', pickAi:'Against the computer', pickOnline:'With a friend', 
    pickLocal:'Two players, one device', 
    localTitle:'Two players, one device',
    
    boardFlip:'Board', flipFixed:'Fixed', flipAuto:'Flips itself',
    drawAgree:'Draw', drawLocalTitle:'Agree a draw',
    drawLocalBody:'Do both players agree to end the match as a draw?',
    resignLocalBody:'{side} resigns. {other} wins the match.',
    onShareLink:'Share the link', onLinkCopied:'Invite link copied', 
    onWaiting:'Waiting for your friend to join…', onHere:'Your friend is in', onConnecting:'Connecting…', onReconnecting:'Connection lost, reconnecting…', onError:'Could not connect',
    onCancel:'Cancel', onBadCode:'The code is 6 characters', onStart:'Game started', onFriend:'Friend',
    onDrawSent:'Draw offered, waiting for your friend', onDrawAsk:'Your friend offers a draw', onDrawYes:'Accept', onDrawNo:'No',
    onResigned:'Your friend resigned', onBye:'Your friend left the room', onRematchAsk:'Your friend wants a rematch', onRematchSent:'Rematch requested, waiting for your friend', onRematchWaiting:'Waiting for your friend to accept',
    resignTitle:'Resign?',
    leaveGameTitle:'This game will be cancelled. Sure?', leaveGameYes:'Exit',
    resumeTitle:'You have an unfinished game', resumeYes:'Continue', resumeNew:'New game',
    drawTitle:'Draw offer', drawAccepted:'The computer accepted the draw.',
    drawDeclined:'The computer declined the draw.',
    settingsTitle:'Settings', language:'Language', sound:'Sound', haptics:'Haptics',
    coordinates:'Coordinates', sounds:'Sounds', manageSounds:'Manage sounds', soundHint:'no files yet',
    close:'Close', done:'Done',
    soundsTitle:'Sounds',
    
    groupPieceMoves:'Piece moves', groupPieceCaptures:'Piece captures', groupEvents:'Game events',
    ev_move_p:'Pawn', ev_move_n:'Knight', ev_move_b:'Bishop', ev_move_r:'Rook', ev_move_q:'Queen', ev_move_k:'King',
    ev_castle:'Castle', ev_promotion:'Promotion', ev_check:'Check', ev_checkmate:'Checkmate',
    ev_win:'Win', ev_lose:'Loss', ev_draw:'Draw', ev_lowtime:'Low time',
    noSounds:'No files', oneSound:'1 file', nSounds:'files',
    test:'Test', addSound:'Add', remove:'Remove',
    usage:'Storage used:',
    
    customTag:'custom',
    fileTooBig:'File too large, 300 KB max',
    storageFull:'Storage is full, remove a sound first',
    added:'Added', removed:'Removed',
    
    homePlay:'Play', homeSettings:'Settings', homeExit:'Exit', homeProfile:'Profile',
    profileTitle:'Profile', pName:'Name', pNamePh:'Your name',
    pvEdit:'Edit', pvAddFriends:'Add friends', pvJoined:'Joined', pvWinRate:'Win rate', pvStats:'Your numbers', pvViewAll:'View all',
    pCountry:'Country', pBio:'About you', pDetails:'Your details', pBioPh:'e.g. I love blitz and play every day',
    pAvatar:'Avatar', uploadPhoto:'From device', pickPiece:'Or pick a piece',
    games:'Games', wins:'Wins', losses:'Losses', draws:'Draws', bestStreak:'Best streak',
    lvl1:'Beginner', lvl2:'Player', lvl3:'Advanced', lvl4:'Expert', lvl5:'Master',
    pSaved:'Saved', pSave:'Save',
    exitTitle:'Exit the game', exitBody:'Close the game now?', exitYes:'Exit',
    byeBack:'Start again',
    
    music:'Background music', musicVol:'Music volume',
    data:'My data', backup:'Backup',
    backupTitle:'Backup',
    
    copy:'Copy', resume:'Resume game', premove:'Premove', pmClear:'Clear', pgnTitle:'PGN', openingLabel:'Opening', restore:'Restore', copied:'Copied', restored:'Restored', restoreFail:'That code is not valid',
    musicMuted:'Music muted', musicPlayed:'Music on',
    musicTrack:'Track', 
    noMusic:'no track', oneMusic:'1 track', nMusic:'tracks',
    langName:'EN', langOther:'ع',
    whiteToMoveBy:'to move', onClock:'clock'
  }
};

/* ---- strings added with server-authoritative online play ---- */
Object.assign(I18N.ar, {
  onNoBackend: 'اللعب أونلاين محتاج تفعيل الخادم الأول (شوف خطوات الإعداد).',
  onSignInFirst: 'سجّل دخولك الأول عشان تلعب أونلاين — الهوية لازم تكون موثقة.',
  onRoomFull: 'الغرفة مليانة — لاعبين اتنين بس.',
  onRoomGone: 'الكود غلط أو الغرفة انتهت صلاحيتها.',
  onBadCode: 'الكود ٨ حروف.',
  onMoveRejected: 'السيرفر رفض النقلة.',
  onIllegal: 'النقلة مش قانونية.',
  onOutOfTurn: 'مش دورك.',
  onGameEnded: 'المباراة خلصت.',
  onResynced: 'الرقعة اتزامنت مع السيرفر.',
  onClaimed: 'اتقبل طلب التعادل.',
  byThreefold: 'تعادل — تكرار ثلاث مرات',
  byFivefold: 'تعادل — تكرار خمس مرات',
  bySeventyFive: 'تعادل — ٧٥ نقلة',
  byMaterial: 'تعادل — مات مستحيل',
  byLeave: 'الخصم خرج من المباراة'
});
Object.assign(I18N.en, {
  onNoBackend: 'Online play needs the server set up first (see the setup steps).',
  onSignInFirst: 'Sign in first to play online — identity has to be verified.',
  onRoomFull: 'Room is full — two players only.',
  onRoomGone: 'Wrong code, or the room has expired.',
  onBadCode: 'The code is 8 characters.',
  onMoveRejected: 'The server rejected that move.',
  onIllegal: 'That move is not legal.',
  onOutOfTurn: 'It is not your turn.',
  onGameEnded: 'The game is over.',
  onResynced: 'Board re-synced with the server.',
  onClaimed: 'Draw claimed.',
  byThreefold: 'Draw — threefold repetition',
  byFivefold: 'Draw — fivefold repetition',
  bySeventyFive: 'Draw — 75 moves',
  byMaterial: 'Draw — insufficient material',
  byLeave: 'Opponent left the game'
});

/* ---- home screen (2026-12-10) ---- */
Object.assign(I18N.ar, {
  hmPlayer:'لاعب', hmRank:'تصنيف', hmLevel:'المستوى', hmReady:'جاهز للعب',
  hmTimeTitle:'حان وقت المباراة!', hmTimeSub:'تحدَّ صديقًا أو ابدأ مباراة جديدة.',
  hmStart:'ابدأ اللعب', hmFriendsActivity:'نشاط الأصدقاء', hmSeeAll:'عرض الكل',
  hmInvite:'دعوة صديق', hmFriendsOnline:'أصدقاء متصلين', hmAchOf:'من', hmAchUnit:'إنجاز',
  achG1:'البداية', achG2:'الانتصارات', achG3:'المهارة', achG4:'المثابرة', achG5:'المستوى',
  achProg:'تقدمك',
  pvxOverview:'نظرة عامة', pvxStats:'إحصائيات', pvxOnline:'متصل الآن',
  pvxTotal:'إجمالي المباريات', pvxRecent:'آخر المباريات', pvxAvgLen:'متوسط طول المباراة',
  pvxOnlineN:'مباريات أونلاين', pvxSavedN:'مباريات محفوظة',
  pvxEditName:'تعديل الاسم',
  pvNow:'دلوقتي', pvMinAgo:'قبل {n} دقيقة', pvHourAgo:'قبل {n} ساعة', pvDayAgo:'قبل {n} يوم',
  a_online:'أول مباراة', a_online_c:'العب أول مباراة',
  a_win1:'أول فوز', a_win1_c:'اكسب أول مباراة',
  a_draw1:'أول تعادل', a_draw1_c:'اعمل تعادل في مباراة',
  a_mate1:'أول كش مات', a_mate1_c:'أنهِ مباراة بالكش مات لصالحك',
  a_win5:'5 انتصارات', a_win5_c:'اكسب 5 مباريات',
  a_win10:'10 انتصارات', a_win10_c:'اكسب 10 مباريات',
  a_win25:'25 فوز', a_win25_c:'اكسب 25 مباراة',
  a_win50:'50 فوز', a_win50_c:'اكسب 50 مباراة',
  a_castle:'أول تبييت', a_castle_c:'نفّذ تبييت في مباراة',
  a_promo:'أول ترقية', a_promo_c:'رقّي بيدق لوصل آخر الصف',
  a_clean:'فوز نضيف', a_clean_c:'اكسب من غير ما تخسر أي قطعة',
  a_fast:'فوز سريع', a_fast_c:'اكسب في 20 نقلة أو أقل',
  a_g10:'10 مباريات', a_g10_c:'العب 10 مباريات',
  a_g50:'50 مباراة', a_g50_c:'العب 50 مباراة',
  a_s3:'3 كسب ورا بعض', a_s3_c:'اكسب 3 مباريات متتالية',
  a_s5:'5 كسب ورا بعض', a_s5_c:'اكسب 5 مباريات متتالية',
  a_r1300:'تقييم 1300', a_r1300_c:'وصّل تقييمك لـ1300',
  a_r1400:'تقييم 1400', a_r1400_c:'وصّل تقييمك لـ1400',
  a_r1600:'تقييم 1600', a_r1600_c:'وصّل تقييمك لـ1600',
  a_mate5:'5 كش مات', a_mate5_c:'أنهِ 5 مباريات بالكش مات', hmOpenMatch:'مباراة غير مكتملة',
  hmNoOpen:'مفيش مباراة ناقصة دلوقتي', hmContinue:'متابعة المباراة', hmNewMatch:'مباراة جديدة',
  hmDaily:'تحدي اليوم', hmDailyGoal:'حقق الفوز في 3 مباريات', hmLiveNow:'مباراة أونلاين شغالة',
  hmNavHome:'الرئيسية', hmNavMatch:'المباريات', hmNavFriends:'الأصدقاء', hmNavAcc:'حسابي',
  hmNoNotif:'مفيش إشعارات دلوقتي', hmGateTitle:'عايز تلعب؟',
  hmGateSub:'سجّل دخولك عشان مبارياتك وتصنيفك يتحفظوا، أو العب كضيف من غير حساب.',
  hmClose:'بعدين'
});
Object.assign(I18N.en, {
  hmPlayer:'Player', hmRank:'Rating', hmLevel:'Level', hmReady:'Ready to play',
  hmTimeTitle:'Time for a match!', hmTimeSub:'Challenge a friend or start a new game.',
  hmStart:'Start playing', hmFriendsActivity:'Friends activity', hmSeeAll:'See all',
  hmInvite:'Invite a friend', hmFriendsOnline:'friends online', hmAchOf:'of', hmAchUnit:'achievements',
  achG1:'The start', achG2:'Wins', achG3:'Skill', achG4:'Consistency', achG5:'Level',
  achProg:'Your progress',
  pvxOverview:'Overview', pvxStats:'Stats', pvxOnline:'Online now',
  pvxTotal:'Total games', pvxRecent:'Recent games', pvxAvgLen:'Average game length',
  pvxOnlineN:'Online games', pvxSavedN:'Saved games',
  pvxEditName:'Edit name',
  pvNow:'just now', pvMinAgo:'{n} min ago', pvHourAgo:'{n} h ago', pvDayAgo:'{n} d ago',
  a_online:'First match', a_online_c:'Play your first match',
  a_win1:'First win', a_win1_c:'Win your first match',
  a_draw1:'First draw', a_draw1_c:'Draw a match',
  a_mate1:'First checkmate', a_mate1_c:'Finish a match with checkmate',
  a_win5:'5 wins', a_win5_c:'Win 5 matches',
  a_win10:'10 wins', a_win10_c:'Win 10 matches',
  a_win25:'25 wins', a_win25_c:'Win 25 matches',
  a_win50:'50 wins', a_win50_c:'Win 50 matches',
  a_castle:'First castle', a_castle_c:'Castle in a match',
  a_promo:'First promotion', a_promo_c:'Promote a pawn on the last rank',
  a_clean:'Clean win', a_clean_c:'Win without losing a piece',
  a_fast:'Quick win', a_fast_c:'Win in 20 moves or fewer',
  a_g10:'10 matches', a_g10_c:'Play 10 matches',
  a_g50:'50 matches', a_g50_c:'Play 50 matches',
  a_s3:'3 in a row', a_s3_c:'Win 3 matches in a row',
  a_s5:'5 in a row', a_s5_c:'Win 5 matches in a row',
  a_r1300:'Rating 1300', a_r1300_c:'Reach a 1300 rating',
  a_r1400:'Rating 1400', a_r1400_c:'Reach a 1400 rating',
  a_r1600:'Rating 1600', a_r1600_c:'Reach a 1600 rating',
  a_mate5:'5 checkmates', a_mate5_c:'Finish 5 matches with checkmate', hmOpenMatch:'Unfinished match',
  hmNoOpen:'No unfinished match right now', hmContinue:'Resume match', hmNewMatch:'New match',
  hmDaily:'Daily challenge', hmDailyGoal:'Win 3 matches', hmLiveNow:'An online match is live',
  hmNavHome:'Home', hmNavMatch:'Matches', hmNavFriends:'Friends', hmNavAcc:'Account',
  hmNoNotif:'No notifications right now', hmGateTitle:'Want to play?',
  hmGateSub:'Sign in so your games and rating are saved, or play as a guest.',
  hmClose:'Later'
});

/* ---- friends page (2026-12-10) ---- */
Object.assign(I18N.ar, {
  frxAll:'كل الأصدقاء', frxOn:'متصلون', frxReq:'طلبات الصداقة',
  frxSearch:'ابحث عن صديقك...', frxInGame:'في مباراة', frxInQueue:'في القائمة الرئيسية',
  frxOffMin:'غير متاح منذ {n} د', frxSeenNever:'لسه مظهرش',
  frxNoFriends:'لسه مفيش أصدقاء. اضغط + وابعت طلب.', frxNoOnline:'مفيش حد متصل دلوقتي',
  frxNoReq:'مفيش طلبات صداقة', frxGuest:'سجّل دخولك الأول عشان تشوف أصحابك.',
  frMore:'خيارات'
});
Object.assign(I18N.en, {
  frxAll:'All friends', frxOn:'Online', frxReq:'Friend requests',
  frxSearch:'Search for your friend...', frxInGame:'In a match', frxInQueue:'In the main queue',
  frxOffMin:'Unavailable for {n} min', frxSeenNever:'Not seen yet',
  frxNoFriends:'No friends yet. Tap + to send a request.', frxNoOnline:'Nobody is online right now',
  frxNoReq:'No friend requests', frxGuest:'Sign in to see your friends.',
  frMore:'Options'
});

/* ---- challenges page (2026-12-10) ---- */
Object.assign(I18N.ar, {
  chalTitle:'التحديات', hmNavChal:'التحديات',
  chalTabDay:'يومي', chalTabWeek:'الأسبوعي', chalTabSeason:'الموسم الحالي',
  chalDailyT:'التحدي اليومي', chalWeekT:'التحدي الأسبوعي', chalSeasonT:'تحدي الموسم',
  chalGoal:'حقق الفوز في {n} مباريات', chalLeft:'يتبقى خلال', chalPlay:'العب الآن',
  chalRewards:'مكافآت سابقة', chalAll:'كل المكافآت',
  chalR_crown:'تاج البداية', chalR_coin:'عملة الإصرار', chalR_gem:'جوهرة الأسبوع', chalR_medal:'وسام الموسم',
  chalC_crown:'أكمل تحدي اليوم مرة واحدة', chalC_coin:'أكمل تحدي اليوم 3 مرات',
  chalC_gem:'أكمل التحدي الأسبوعي مرة واحدة', chalC_medal:'أكمل تحدي الموسم مرة واحدة',
  chalLocked:'مقفول', chalGot:'اتفتحت',
  chalRating:'تقييم الألغاز', chalRatingShort:'تقييمك', chalDiffShort:'صعوبة',
    chalViewPos:'عرض الموقف', chalPtsWin:'نقطة', chalPtsDone:'خلصت نقط الفترة', chalPickSide:'اختار جانبك', chalSideOwn:'الجانب اللي التحدي بيطلبه', chalSideOther:'نفس الموقف من الجانب التاني', chalStart:'ابدأ', chalTier_easy:'سهل', chalTier_med:'متوسط', chalTier_hard:'صعب',
  chalWinWhite:'اكسب الموقف بالأبيض', chalWinBlack:'اكسب الموقف بالأسود', chalGoalDraw:'اقبض التعادل',
  chalSideSwap:'بدّل الجانب', chalPlayAgain:'العب تاني', chalSolved:'حلّيت التحدي', chalFailed:'التحدي محلولش',
  achG6:'التحديات',
  endMateWord:'شطر مات', endStatMoves:'النقلات', endStatBlunders:'أخطاء فادحة', endStatTime:'المدة',
  a_pz1:'أول لغز', a_pz1_c:'حل أول تحدي', a_pz10:'عشر ألغاز', a_pz10_c:'حل 10 تحديات',
  a_pzst3:'تلات أيام ورا بعض', a_pzst3_c:'حل تحدي اليوم 3 أيام متتالية',
  a_pzweek:'تحدي الأسبوع', a_pzweek_c:'حل التحدي الأسبوعي',
  a_pzseason:'تحدي الموسم', a_pzseason_c:'حل تحدي الموسم',
  a_pzhigh:'لغز عالي', a_pzhigh_c:'حل لغز تقييمه 1500 أو أكتر'
});
Object.assign(I18N.en, {
  chalTitle:'Challenges', hmNavChal:'Challenges',
  chalTabDay:'Daily', chalTabWeek:'Weekly', chalTabSeason:'This season',
  chalDailyT:'Daily challenge', chalWeekT:'Weekly challenge', chalSeasonT:'Season challenge',
  chalGoal:'Win {n} matches', chalLeft:'Ends in', chalPlay:'Play now',
  chalRewards:'Past rewards', chalAll:'All rewards',
  chalR_crown:'First crown', chalR_coin:'Perseverance coin', chalR_gem:'Week gem', chalR_medal:'Season medal',
  chalC_crown:'Finish the daily challenge once', chalC_coin:'Finish the daily challenge 3 times',
  chalC_gem:'Finish the weekly challenge once', chalC_medal:'Finish the season challenge once',
  chalLocked:'Locked', chalGot:'Unlocked',
  chalRating:'Puzzle rating', chalRatingShort:'Your rating', chalDiffShort:'Difficulty',
    chalViewPos:'Show position', chalPtsWin:'pts', chalPtsDone:'Points already earned', chalPickSide:'Pick your side', chalSideOwn:'The side the puzzle asks for', chalSideOther:'Same position, other side', chalStart:'Start', chalTier_easy:'Easy', chalTier_med:'Medium', chalTier_hard:'Hard',
  chalWinWhite:'Win the position as White', chalWinBlack:'Win the position as Black', chalGoalDraw:'Hold the draw',
  chalSideSwap:'Swap side', chalPlayAgain:'Play again', chalSolved:'Challenge solved', chalFailed:'Challenge failed',
  achG6:'Challenges',
  endMateWord:'Checkmate', endStatMoves:'Moves', endStatBlunders:'Blunders', endStatTime:'Time',
  a_pz1:'First puzzle', a_pz1_c:'Solve your first challenge', a_pz10:'Ten puzzles', a_pz10_c:'Solve 10 challenges',
  a_pzst3:'Three days running', a_pzst3_c:'Solve the daily challenge 3 days in a row',
  a_pzweek:'The weekly', a_pzweek_c:'Solve the weekly challenge',
  a_pzseason:'The season', a_pzseason_c:'Solve the season challenge',
  a_pzhigh:'A hard one', a_pzhigh_c:'Solve a puzzle rated 1500 or more'
});

/* ---- end screen: the reason line under the emblem (v30) ---- */
Object.assign(I18N.ar, {
  subMateWin: 'شطر مات', subMateYou: 'شطر مات عليك',
  subThreefold: 'تكرار ثلاث مرات', subFivefold: 'تكرار خمس مرات',
  subFifty: 'قاعدة الـ٥٠ نقلة', subSeventyFive: 'قاعدة الـ٧٥ نقلة',
  subMaterial: 'عتاد غير كافٍ'
});
Object.assign(I18N.en, {
  subMateWin: 'Checkmate', subMateYou: 'Checkmate — you lost',
  subThreefold: 'Threefold repetition', subFivefold: 'Fivefold repetition',
  subFifty: 'Fifty-move rule', subSeventyFive: 'Seventy-five-move rule',
  subMaterial: 'Insufficient material'
});

;
/* Sound system: pack.js file list + per-browser custom files + synth fallback. */
const SoundSystem = (function () {
  const EVENTS = [
    'start',
    'move', 'capture',
    'move.p','move.n','move.b','move.r','move.q','move.k',
    'capture.p','capture.n','capture.b','capture.r','capture.q','capture.k',
    'castle','promotion','check','checkmate','win','lose','draw','lowtime'
  ];
  const KEY = 'cc_sounds_v1';
  const MAX_BYTES = 300 * 1024;

  let pack = { base: 'sounds/', events: {} };
  let custom = {};
  let enabled = true;

  let inited = false;
  function init(packObj) {
    if (packObj && typeof packObj === 'object') pack = Object.assign({ base: 'sounds/', events: {} }, packObj);
    try { custom = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { custom = {}; }
    if (typeof custom !== 'object' || Array.isArray(custom)) custom = {};
    inited = true;
  }
  /* the pack lives in the page as inert text; parse it the first time a sound
     is actually needed instead of during the cold start */
  function ensure() {
    if (inited) return;
    try {
      if (!document.getElementById('sndpack')) return; /* not parsed yet, retry next time */
      const p = window.SOUND_PACK;
      if (!p || !p.events || !Object.keys(p.events).length) return; /* still arriving */
      init(p);
    } catch (e) { return; }
    inited = true;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(custom)); return true; }
    catch (e) { return false; }
  }

  function resolve(f) {
    if (/^(data:|blob:|https?:|file:)/i.test(f)) return f;
    const base = pack.base || 'sounds/';
    try { return new URL(base.replace(/\/?$/, '/') + f, location.href).href; }
    catch (e) { return base + f; }
  }

  function files(event) {
    ensure();
    const ev = pack.events || {};
    let names = ev[event] || [];
    /* a group entry covers every member: one move sound serves all six pieces */
    if (!names.length && event.indexOf('.') > 0) names = ev[event.split('.')[0]] || [];
    const fromPack = names.map(function (f) {
      return { kind: 'file', url: resolve(f), name: f };
    });
    const fromCustom = (custom[event] || []).map(function (c) {
      return { kind: 'custom', url: c.d, name: c.n };
    });
    return fromPack.concat(fromCustom);
  }

  function count(event) { return files(event).length; }

  function play(event) {
    if (!enabled) return false;
    const list = files(event);
    if (!list.length) return false;
    const pick = list[Math.floor(Math.random() * list.length)];
    try {
      const a = new Audio(pick.url);
      a.volume = 0.85;
      const p = a.play();
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  /* --- temporary synth, clearly replaceable --- */
  let ctx = null;
  function audioCtx() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) ctx = new C();
    }
    return ctx;
  }
  function blip(freq, dur, type, gain, delay) {
    const c = audioCtx();
    if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.09, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  /* --- the win / lose themes: generated here, no audio files ------------
     Both are built from the same three primitives: a bell (a fundamental
     plus inharmonic partials with a long decay), a dark tone (a filtered
     triangle that closes down as it fades) and one echo bus shared by the
     whole phrase so the notes sit in the same room. */
  function echoBus(c, time, feedback, wet, cut) {
    const input = c.createGain();
    const dl = c.createDelay(1.2);
    const fb = c.createGain();
    const lp = c.createBiquadFilter();
    const wetG = c.createGain();
    dl.delayTime.value = time;
    fb.gain.value = feedback;
    lp.type = 'lowpass';
    lp.frequency.value = cut || 2400;
    wetG.gain.value = wet;
    input.connect(c.destination);
    input.connect(dl);
    dl.connect(lp); lp.connect(fb); fb.connect(dl);
    lp.connect(wetG); wetG.connect(c.destination);
    return input;
  }
  function bellTo(dest, freq, dur, gain, delay) {
    const c = audioCtx();
    if (!c || !dest) return;
    const t0 = c.currentTime + (delay || 0);
    const parts = [[1, 1], [2.01, 0.42], [3.02, 0.17], [4.08, 0.08]];
    parts.forEach(function (p) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * p[0], t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime((gain || 0.08) * p[1], t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * (1 - 0.14 * (p[0] - 1)));
      o.connect(g); g.connect(dest);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    });
  }
  function toneTo(dest, freq, dur, type, gain, delay, cut) {
    const c = audioCtx();
    if (!c || !dest) return;
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq, t0);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cut || 900, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(160, (cut || 900) * 0.42), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.07, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(f); f.connect(g); g.connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function synth(event) {
    if (!enabled) return;
    if (event.indexOf('capture') === 0) { blip(150, 0.09, 'triangle', 0.11); blip(90, 0.12, 'sine', 0.09, 0.01); return; }
    if (event.indexOf('move') === 0) { blip(210, 0.05, 'triangle', 0.07); return; }
    if (event === 'castle') { blip(180, 0.06, 'triangle', 0.08); blip(240, 0.06, 'triangle', 0.07, 0.07); return; }
    if (event === 'promotion') { blip(520, 0.09, 'sine', 0.08); blip(700, 0.11, 'sine', 0.07, 0.09); return; }
    if (event === 'check') { blip(660, 0.1, 'square', 0.06); blip(880, 0.1, 'square', 0.05, 0.1); return; }
    if (event === 'checkmate') { blip(330, 0.16, 'sawtooth', 0.07); blip(247, 0.2, 'sawtooth', 0.06, 0.14); return; }
    if (event === 'win') {
      const c = audioCtx();
      if (!c) return;
      const bus = echoBus(c, 0.22, 0.32, 0.22, 2800);
      /* the arpeggio climbs: C5 E5 G5 C6 */
      [523.25, 659.25, 783.99, 1046.50].forEach(function (f, i) {
        bellTo(bus, f, 0.62, 0.085, i * 0.135);
      });
      /* the chord lands under it and holds */
      [261.63, 329.63, 392.00, 523.25].forEach(function (f) {
        toneTo(bus, f, 1.45, 'sine', 0.045, 0.44, 1800);
      });
      /* two sparks on top */
      bellTo(bus, 1567.98, 0.50, 0.050, 0.62);
      bellTo(bus, 2093.00, 0.45, 0.038, 0.76);
      return;
    }
    if (event === 'lose') {
      const c = audioCtx();
      if (!c) return;
      const bus = echoBus(c, 0.30, 0.38, 0.28, 1200);
      /* it falls: A3 F3 D3 A2, each one heavier than the last */
      [[220.00, 0], [174.61, 0.34], [146.83, 0.70], [110.00, 1.06]].forEach(function (p) {
        toneTo(bus, p[0], 0.95, 'triangle', 0.075, p[1], 900);
      });
      /* a low drone underneath holds the floor */
      toneTo(bus, 73.42, 2.00, 'sine', 0.050, 0.06, 400);
      /* one distant bell, a memory of the win */
      bellTo(bus, 329.63, 0.50, 0.035, 0.18);
      return;
    }
    if (event === 'draw') {
      /* a draw is not a win and not a loss: two even voices that meet and
         settle on the same note, soft, no fanfare */
      const c = audioCtx();
      if (!c) return;
      const bus = echoBus(c, 0.26, 0.24, 0.16, 2000);
      toneTo(bus, 392.00, 0.95, 'sine', 0.055, 0.00, 1500);
      toneTo(bus, 329.63, 1.25, 'sine', 0.048, 0.10, 1200);
      toneTo(bus, 261.63, 1.55, 'sine', 0.042, 0.24, 1000);
      bellTo(bus, 523.25, 0.55, 0.030, 0.20);
      bellTo(bus, 523.25, 0.55, 0.024, 0.46);
      return;
    }
    if (event === 'lowtime') { blip(880, 0.07, 'square', 0.05); return; }
  }

  function fire(event) {
    if (!enabled) return;
    /* the three endings are generated here so they sound designed, not borrowed */
    if (event === 'win' || event === 'lose' || event === 'draw') { synth(event); return; }
    if (!play(event)) synth(event);
  }
  function preview(event) {
    if (event === 'win' || event === 'lose' || event === 'draw') { synth(event); return; }
    if (!play(event)) synth(event);
  }

  function addCustom(event, name, dataUrl) {
    if (!custom[event]) custom[event] = [];
    custom[event].push({ n: name, d: dataUrl });
    return save();
  }
  function removeLastCustom(event) {
    if (!custom[event] || !custom[event].length) return false;
    custom[event].pop();
    if (!custom[event].length) delete custom[event];
    return save();
  }
  function customCount(event) { return (custom[event] || []).length; }
  function usageBytes() {
    let total = 0;
    Object.keys(custom).forEach(function (k) {
      (custom[k] || []).forEach(function (c) { total += (c.d || '').length; });
    });
    return total;
  }

  /* ---------------- background music ---------------- */
  const Music = (function () {
    const KEY = 'cc_music_v1';
    const MAX_BYTES = 2 * 1024 * 1024;
    let tracks = [], custom = [], enabled = true, vol = 0.35;
    let want = false, idx = 0, bound = false, armed = false;
    let notBefore = 0, rampMs = 1400;
    let ctx = null, master = null, buf = null, src = null, loading = null;
    const prep = {};
    const dbg = { attempts: [], mode: 'idle', track: '' };

    function visible() {
      try { return typeof document === 'undefined' || document.visibilityState !== 'hidden'; }
      catch (e) { return true; }
    }
    function AudioCtor() {
      return (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;
    }
    function bindVisibility() {
      if (bound || typeof document === 'undefined') return;
      bound = true;
      /* the theme file is not fetched and no audio context is created until the user has
         actually touched the page: browsers block autoplay before that anyway, so there is
         nothing to gain by downloading half a megabyte on first paint */
      const GESTURES = ['pointerdown', 'touchstart', 'mousedown', 'keydown'];
      GESTURES.forEach(function (ev) {
        try { document.addEventListener(ev, armMusic, false); } catch (e) {}
      });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') stop(400);
        else if (want) play();
      });
      window.addEventListener('pagehide', function () { stop(150); });
      window.addEventListener('pageshow', function (e) { if (e && e.persisted && want) play(); });
    }
    /* the first real gesture: from here on music may load and play */
    function armMusic() {
      if (armed) return;
      armed = true;
      ['pointerdown', 'touchstart', 'mousedown', 'keydown'].forEach(function (ev) {
        try { document.removeEventListener(ev, armMusic, false); } catch (e) {}
      });
      if (want && enabled) play();
    }

    /* a data URL becomes a blob URL once, so a track is decoded from memory */
    function prepare(f) {
      if (typeof f !== 'string' || f.indexOf('data:') !== 0) return Promise.resolve(f);
      if (prep[f]) return Promise.resolve(prep[f]);
      if (!prep['p:' + f]) {
        prep['p:' + f] = (typeof fetch === 'function'
          ? fetch(f).then(function (r) { return r.blob(); })
              .then(function (b) { const u = URL.createObjectURL(b); prep[f] = u; return u; })
              .catch(function () { return f; })
          : Promise.resolve(f));
      }
      return prep['p:' + f];
    }

    function init(packObj) {
      tracks = (packObj && Array.isArray(packObj.music)) ? packObj.music.slice() : [];
      try { custom = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { custom = []; }
      if (!Array.isArray(custom)) custom = [];
      bindVisibility();
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(custom)); return true; } catch (e) { return false; } }
    function resolve(f) {
      if (/^(data:|blob:|https?:|file:)/i.test(f)) return f;
      const base = (pack && pack.base) || 'sounds/';
      try { return new URL(base.replace(/\/?$/, '/') + f, location.href).href; } catch (e) { return base + f; }
    }
    function label(f, i) {
      if (typeof f === 'string') {
        const m = f.match(/^data:audio\/([a-z0-9.+-]+)/i);
        if (m) return 'default-' + (i + 1) + '.' + m[1];
      }
      return 'track-' + (i + 1);
    }
    function files() {
      const out = [];
      tracks.forEach(function (f, i) {
        out.push({ kind: 'file', url: prep[f] || resolve(f), raw: f, name: label(f, i) });
      });
      custom.forEach(function (c) { out.push({ kind: 'custom', url: prep[c.d] || c.d, raw: c.d, name: c.n }); });
      return out;
    }
    function count() { return files().length; }
    function customCount() { return custom.length; }

    /* ---- web audio: one buffer, looped sample-accurately, so the loop has no seam ---- */
    function ensureCtx() {
      if (ctx) return ctx;
      const C = AudioCtor();
      if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      return ctx;
    }
    function fadeTo(v, ms) {
      if (!master || !ctx) return;
      const t = ctx.currentTime;
      const d = Math.max(0.03, (ms || 900) / 1000);
      const target = Math.max(0, Math.min(1, v));
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(target, t + d);
      } catch (e) { master.gain.value = target; }
    }
    function ensureBuf() {
      if (buf) return Promise.resolve(buf);
      if (loading) return loading;
      const list = files();
      if (!list.length) return Promise.resolve(null);
      const step = function (i) {
        if (i >= list.length) { dbg.mode = 'none'; return Promise.resolve(null); }
        const f = list[i];
        const url = prep[f.raw] || f.url;
        return fetch(url).then(function (r) { return r.arrayBuffer(); })
          .then(function (ab) {
            return new Promise(function (res, rej) {
              try { ctx.decodeAudioData(ab, res, rej); } catch (e) { rej(e); }
            });
          })
          .then(function (b) {
            buf = b; dbg.mode = 'webaudio'; dbg.track = f.name;
            return b;
          })
          .catch(function (e) {
            dbg.attempts.push('decode:' + ((e && e.name) || 'err'));
            return step(i + 1);
          });
      };
      loading = step(0);
      return loading;
    }
    function startLoop() {
      if (!buf || !ctx || src) return;
      try {
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = buf.duration;
        src.connect(master);
        src.start(0);
        fadeTo(vol, rampMs);
        dbg.attempts.push('loop');
      } catch (e) {
        src = null;
        dbg.attempts.push('looperr');
      }
    }
    function stop(ms) {
      if (!src) { fadeTo(0, 60); return; }
      const s = src;
      src = null;
      const d = ms || 600;
      fadeTo(0, d);
      setTimeout(function () { try { s.stop(0); } catch (e) {} }, d + 120);
    }
    function kick() {
      if (!ctx || !want || !enabled || !visible()) return;
      /* the opening video owns the screen and the sound while it plays */
      if (window.__introHold) { setTimeout(kick, 250); return; }
      /* the intro holds the music back, then the loop rises slowly instead of cutting in */
      const wait = notBefore - Date.now();
      if (wait > 0) { setTimeout(kick, wait + 40); return; }
      ensureBuf().then(function () { if (want && enabled && visible()) startLoop(); });
    }
    /* gate(ms, ramp): no music for ms, then fade in over ramp ms */
    function gate(ms, ramp) {
      notBefore = Date.now() + Math.max(0, ms || 0);
      if (ramp) rampMs = Math.max(200, ramp | 0);
    }
    function play() {
      want = true;
      if (!enabled || !visible()) return false;
      if (!armed) return true;   /* nothing is downloaded until the first gesture */
      if (!files().length) return false;
      if (!ensureCtx()) return false;
      if (ctx.state === 'running') { kick(); return true; }
      try {
        const p = ctx.resume();
        if (p && p.then) p.then(function () { dbg.attempts.push('resumed'); kick(); },
                                function () { dbg.attempts.push('blocked'); });
      } catch (e) { dbg.attempts.push('resumeerr'); }
      return true;
    }
    function pause() { want = false; stop(500); }
    function setEnabled(v) { enabled = !!v; if (!enabled) stop(500); else if (want) play(); }
    function setVolume(v) {
      vol = Math.max(0, Math.min(1, Number(v) || 0));
      if (src) fadeTo(vol, 260);
    }
    /* every tap resumes the audio context, so a blocked autoplay starts on the first touch */
    function unlock() {
      armMusic();
      if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
      if (want && enabled) kick();
    }
    function addCustom(name, dataUrl) { custom.push({ n: name, d: dataUrl }); return save(); }
    function removeLastCustom() { if (!custom.length) return false; custom.pop(); return save(); }
    function usageBytes() { let t = 0; custom.forEach(function (c) { t += (c.d || '').length; }); return t; }
    function next() { idx++; pause(); play(); }

    return {
      init: init, files: files, count: count, customCount: customCount, play: play, pause: pause, gate: gate,
      setEnabled: setEnabled, setVolume: setVolume, unlock: unlock, addCustom: addCustom,
      removeLastCustom: removeLastCustom, usageBytes: usageBytes, next: next,
      isEnabled: function () { return enabled; }, volume: function () { return vol; },
      gain: function () { return master ? master.gain.value : 0; },
      debug: dbg,
      isPlaying: function () { return !!(src && master && master.gain.value > 0.004); },
      armed: function () { return armed; },
      trackUrl: function () { const l = files(); return l.length ? l[0].url : ''; },
      duration: function () { return buf ? buf.duration : 0; },
      MAX_BYTES: MAX_BYTES
    };
  })();
  if (typeof window !== 'undefined') window.Music = Music;

  return {
    EVENTS: EVENTS, init: init, files: files, count: count, play: play, fire: fire, preview: preview,
    synth: synth, addCustom: addCustom, removeLastCustom: removeLastCustom, customCount: customCount,
    usageBytes: usageBytes, MAX_BYTES: MAX_BYTES,
    setEnabled: function (v) { enabled = !!v; }, isEnabled: function () { return enabled; }
  };
})();

;
/* =======================================================================
   matchcore.js — the one place that decides what is legal in an online
   match. Pure logic: no DOM, no network, no storage.

   It is loaded by three runtimes from this single source of truth:
     · the app (browser, classic script -> global MatchCore)
     · the node tests (require)
     · the edge function that owns the authoritative match (side-effect
       import + globalThis.MatchCore)

   The server is the only writer of match state; the client uses the same
   functions to predict and to pre-check, never to decide.
   ======================================================================= */
const MatchCore = (function () {
  'use strict';

  let E = (typeof window !== 'undefined' && window.Chess)
    || (typeof globalThis !== 'undefined' && globalThis.Chess)
    || null;
  if (!E && typeof require === 'function') {
    try { E = require('./engine.js'); } catch (e) { E = require('../engine.js'); }
  }
  if (!E) throw new Error('matchcore: engine.js must load first');

  /* Room codes: 8 characters from an alphabet without look-alikes
     (no I, O, 0, 1). 32^8 = 1.1e12 codes; the server also binds every
     code to a single match row, so a guessed code cannot reach someone
     else's game. */
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CODE_LEN = 8;
  const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

  const START_FEN = E.START;

  function newCode() {
    const a = new Uint32Array(CODE_LEN);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < CODE_LEN; i++) a[i] = Math.floor(Math.random() * 4294967296);
    let out = '';
    for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET.charAt(a[i] % CODE_ALPHABET.length);
    return out;
  }
  function validCode(c) { return typeof c === 'string' && CODE_RE.test(c); }

  /* ---------- state helpers ---------- */
  function toFen(s) {
    let board = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = s.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { board += empty; empty = 0; }
        board += p;
      }
      if (empty) board += empty;
      if (r < 7) board += '/';
    }
    let cast = '';
    if (s.castling.wk) cast += 'K';
    if (s.castling.wq) cast += 'Q';
    if (s.castling.bk) cast += 'k';
    if (s.castling.bq) cast += 'q';
    const ep = (s.ep === null || s.ep === undefined) ? '-' : E.nameOf(s.ep);
    return board + ' ' + s.turn + ' ' + (cast || '-') + ' ' + ep + ' ' + (s.halfmove || 0) + ' ' + (s.fullmove || 1);
  }
  function fromFen(fen) { return E.parseFen(fen); }

  /* Position identity for repetition: pieces, side to move, castling
     rights and a live en-passant square. */
  function posKey(s) {
    let b = '';
    for (let i = 0; i < 64; i++) b += (s.board[i] || '.');
    let c = (s.castling.wk ? 'K' : '') + (s.castling.wq ? 'Q' : '') + (s.castling.bk ? 'k' : '') + (s.castling.bq ? 'q' : '');
    return b + '|' + s.turn + '|' + (c || '-') + '|' + (s.ep === null || s.ep === undefined ? '-' : s.ep);
  }

  function uciOf(m) { return E.nameOf(m.from) + E.nameOf(m.to) + (m.promotion ? String(m.promotion).toLowerCase() : ''); }

  function moveFromUci(state, uci) {
    if (typeof uci !== 'string') return null;
    const u = uci.trim().toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) return null;
    const from = E.sqFromName(u.slice(0, 2));
    const to = E.sqFromName(u.slice(2, 4));
    const promo = u.length > 4 ? u.slice(4) : null;
    const legal = E.legalMoves(state).filter(function (m) {
      if (m.from !== from || m.to !== to) return false;
      if (!promo) return !m.promotion;
      return String(m.promotion).toLowerCase() === promo;
    });
    return legal.length ? legal[0] : null;
  }

  /* ---------- draw and end rules ---------- */

  /* Dead positions where mate cannot be forced by either side. */
  function insufficientMaterial(s) {
    const w = [], b = [];
    for (let i = 0; i < 64; i++) {
      const p = s.board[i];
      if (!p) continue;
      const lower = p.toLowerCase();
      if (lower === 'k') continue;
      (p === p.toUpperCase() ? w : b).push({ t: lower, sq: i });
    }
    const lightSq = function (i) { return (Math.floor(i / 8) + (i % 8)) % 2 === 0; };
    if (!w.length && !b.length) return true;                        // K vs K
    if (w.length === 1 && !b.length) return w[0].t === 'b' || w[0].t === 'n';   // K+minor vs K
    if (b.length === 1 && !w.length) return b[0].t === 'b' || b[0].t === 'n';
    if (w.length === 1 && b.length === 1 && w[0].t === 'b' && b[0].t === 'b') {
      return lightSq(w[0].sq) === lightSq(b[0].sq);                // K+B vs K+B, same colour
    }
    return false;
  }

  /* keys: position keys of every position so far, oldest first, ending
     with the current one. */
  function repetitionOf(keys, key) {
    let n = 0;
    for (let i = 0; i < keys.length; i++) if (keys[i] === key) n++;
    return n;
  }

  /* Judge a position. `keys` is optional; without it repetition rules
     cannot fire (local single-position checks still work). */
  function judge(state, keys) {
    const moves = E.legalMoves(state);
    const check = E.inCheck(state, state.turn);
    if (!moves.length) {
      return check
        ? { over: true, result: state.turn === 'w' ? 'black' : 'white', reason: 'checkmate', check: true, moves, claim: null }
        : { over: true, result: 'draw', reason: 'stalemate', check: false, moves, claim: null };
    }
    if (insufficientMaterial(state)) {
      return { over: true, result: 'draw', reason: 'material', check, moves, claim: null };
    }
    if (state.halfmove >= 150) {
      return { over: true, result: 'draw', reason: 'seventyfive', check, moves, claim: null };
    }
    const reps = keys && keys.length ? repetitionOf(keys, posKey(state)) : 0;
    if (reps >= 5) {
      return { over: true, result: 'draw', reason: 'fivefold', check, moves, claim: null };
    }
    return {
      over: false, result: null, reason: null, check, moves,
      claim: { threefold: reps >= 3, fifty: state.halfmove >= 100 }
    };
  }

  /* Replay a UCI move list from the start position.
     Returns { state, keys, moves, verdict } or { error }. */
  function replay(movesUci) {
    let state = fromFen(START_FEN);
    const keys = [posKey(state)];
    const applied = [];
    const list = movesUci || [];
    for (let i = 0; i < list.length; i++) {
      const mv = moveFromUci(state, list[i]);
      if (!mv) return { error: 'illegal_history', at: i };
      const before = judge(state, keys);
      if (before.over) return { error: 'history_after_end', at: i };
      state = E.applyMove(state, mv);
      keys.push(posKey(state));
      applied.push(mv);
    }
    return { state, keys, moves: applied, verdict: judge(state, keys) };
  }

  /* ---------- clock rules ---------- */
  /* Remaining seconds for the side to move, given when the turn started. */
  function liveClock(clocks, turn, turnStartedAt, nowMs) {
    const c = { w: Number(clocks && clocks.w) || 0, b: Number(clocks && clocks.b) || 0 };
    const started = turnStartedAt ? new Date(turnStartedAt).getTime() : null;
    if (started !== null && started !== undefined && nowMs) {
      const spent = Math.max(0, (nowMs - started) / 1000);
      c[turn] = Math.max(0, c[turn] - spent);
    }
    return c;
  }
  function flagged(clocks, turn, turnStartedAt, nowMs) {
    if (!turnStartedAt) return null;
    const c = liveClock(clocks, turn, turnStartedAt, nowMs);
    return c[turn] <= 0 ? turn : null;
  }

  /* ---------- the authoritative move check ----------
     match: { white_id, black_id, status, seq, moves_uci, clock_min }
     env:   { seq, move_id, uci }
     Returns { ok:true, ... } or { ok:false, code }
     Codes: not_player, not_active, out_of_turn, stale, gap, duplicate,
            bad_envelope, illegal, after_end
  */
  function checkMove(match, env, userId) {
    if (!match || !env) return { ok: false, code: 'bad_envelope' };
    if (match.status !== 'active') return { ok: false, code: 'not_active' };
    const isWhite = userId === match.white_id;
    const isBlack = userId === match.black_id;
    if (!isWhite && !isBlack) return { ok: false, code: 'not_player' };

    const seq = Number(env.seq);
    const mine = Number(match.seq);
    if (!Number.isInteger(seq) || seq < 0) return { ok: false, code: 'bad_envelope' };
    if (typeof env.move_id !== 'string' || !env.move_id || env.move_id.length > 64) return { ok: false, code: 'bad_envelope' };
    if (seq < mine) return { ok: false, code: 'stale', seq: mine };
    if (seq > mine) return { ok: false, code: 'gap', seq: mine };

    const replayed = replay(match.moves_uci);
    if (replayed.error) return { ok: false, code: 'corrupt_history' };
    if (replayed.verdict.over) return { ok: false, code: 'after_end' };

    const color = isWhite ? 'w' : 'b';
    if (replayed.state.turn !== color) return { ok: false, code: 'out_of_turn', seq: mine };

    const mv = moveFromUci(replayed.state, env.uci);
    if (!mv) return { ok: false, code: 'illegal', seq: mine };

    const nextState = E.applyMove(replayed.state, mv);
    const keys = replayed.keys.concat([posKey(nextState)]);
    const verdict = judge(nextState, keys);
    return {
      ok: true,
      color,
      move: mv,
      uci: uciOf(mv),
      state: nextState,
      keys,
      fen: toFen(nextState),
      verdict
    };
  }

  /* ---------- shapes shared by client and server ---------- */
  function emptyClocks(clockMin) {
    const base = Math.max(0, Number(clockMin) || 0) * 60;
    return { w: base, b: base };
  }

  /* Public snapshot of a match: everything a client needs to draw the
     board and nothing it can use to cheat. */
  function snapshot(m, moves) {
    const replayed = replay(m.moves_uci || []);
    const verdict = replayed.error ? { over: false, result: null, reason: null } : replayed.verdict;
    return {
      id: m.id,
      code: m.room_code,
      white: m.white_id,
      black: m.black_id,
      white_name: m.white_name || '',
      black_name: m.black_name || '',
      clock_min: m.clock_min,
      status: m.status,
      seq: m.seq,
      turn: replayed.error ? 'w' : replayed.state.turn,
      fen: m.fen,
      moves: (m.moves_uci || []).slice(),
      clocks: m.clocks || emptyClocks(m.clock_min),
      turn_started_at: m.turn_started_at || null,
      draw_offer_by: m.draw_offer_by || null,
      rematch_offer_by: m.rematch_offer_by || null,
      result: m.result || null,
      reason: m.reason || (verdict && verdict.over ? verdict.reason : null),
      ended_at: m.ended_at || null,
      claim: verdict && verdict.claim ? verdict.claim : { threefold: false, fifty: false },
      can_claim: !!(verdict && !verdict.over && verdict.claim && (verdict.claim.threefold || verdict.claim.fifty))
    };
  }

  return {
    CODE_RE, CODE_LEN, newCode, validCode, START_FEN,
    toFen, fromFen, posKey, uciOf, moveFromUci,
    insufficientMaterial, repetitionOf, judge, replay,
    liveClock, flagged, checkMove, emptyClocks, snapshot
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = MatchCore;
if (typeof globalThis !== 'undefined') globalThis.MatchCore = MatchCore;

;
/* =======================================================================
   rt.js — a very small Supabase Realtime client (Phoenix channels over a
   WebSocket), used as a doorbell: "something changed on my match row".

   No SDK, no build step, ~100 lines. If the project has Realtime off, or
   the socket cannot join, the app keeps working through the timed refresh
   in online.js — this only makes an opponent's move arrive sooner.
   ======================================================================= */
const RealtimeChannel = (function () {
  'use strict';

  const HEARTBEAT_MS = 25000;

  function open(opts) {
    const url = String(opts.url || '').replace(/\/+$/, '') +
      '/realtime/v1/websocket?apikey=' + encodeURIComponent(opts.apikey || '') + '&vsn=1.0.0';
    const channel = opts.channel || ('match-' + Math.random().toString(36).slice(2, 10));
    let ws = null, ref = 0, hb = null, closed = false, joined = false, tries = 0;

    function send(topic, event, payload) {
      if (!ws || ws.readyState !== 1) return false;
      ref += 1;
      try {
        ws.send(JSON.stringify({ topic: topic, event: event, payload: payload || {}, ref: String(ref) }));
        return true;
      } catch (e) { return false; }
    }

    function join() {
      const cfg = { broadcast: { self: false }, presence: { key: '' } };
      if (opts.table) {
        cfg.postgres_changes = [{
          event: '*', schema: 'public', table: opts.table, filter: opts.filter || undefined
        }];
      }
      send('realtime:' + channel, 'phx_join', {
        config: cfg,
        access_token: opts.token || opts.apikey || ''
      });
    }

    function connect() {
      if (closed) return;
      try { ws = new WebSocket(url); } catch (e) { retry(); return; }
      ws.onopen = function () {
        tries = 0;
        join();
        clearInterval(hb);
        hb = setInterval(function () { send('phoenix', 'heartbeat', {}); }, HEARTBEAT_MS);
      };
      ws.onmessage = function (ev) {
        let msg = null;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg || !msg.event) return;
        if (msg.event === 'phx_reply') {
          const st = msg.payload && msg.payload.status;
          if (st === 'ok') {
            if (!joined) { joined = true; if (opts.onState) opts.onState('joined'); }
          } else if (st === 'error') {
            if (opts.onState) opts.onState('error');
            close();
          }
          return;
        }
        if (msg.event === 'postgres_changes' || msg.event === 'broadcast') {
          if (opts.onEvent) { try { opts.onEvent(msg.payload); } catch (e) {} }
        }
        if (msg.event === 'broadcast' && opts.onBroadcast) {
          try { opts.onBroadcast(msg.payload); } catch (e) {}
        }
        if (msg.event === 'system' && msg.payload && msg.payload.status === 'error') {
          if (opts.onState) opts.onState('error');
        }
      };
      ws.onerror = function () { if (opts.onState) opts.onState('error'); };
      ws.onclose = function () {
        clearInterval(hb);
        joined = false;
        if (!closed) retry();
      };
    }

    function retry() {
      tries += 1;
      if (tries > 6) { closed = true; if (opts.onState) opts.onState('closed'); return; }
      setTimeout(connect, Math.min(15000, 800 * Math.pow(2, tries)));
    }

    function close() {
      closed = true;
      clearInterval(hb);
      try { if (ws && ws.readyState === 1) send('realtime:' + channel, 'phx_leave', {}); } catch (e) {}
      try { if (ws) ws.close(); } catch (e) {}
      ws = null;
    }

    connect();
    function broadcast(event, payload) {
      return send('realtime:' + channel, 'broadcast', { type: 'broadcast', event: event, payload: payload || {} });
    }
    return { close: close, isJoined: function () { return joined; }, topic: 'realtime:' + channel, send: broadcast };
  }

  return { open: open };
})();

if (typeof globalThis !== 'undefined') globalThis.RealtimeChannel = RealtimeChannel;

;
/* =======================================================================
   online.js — the client side of online play.

   The server owns the match. This module only:
     · sends intents (create / join / move / resign / draw / rematch)
     · receives the authoritative snapshot and hands it to the app
     · keeps a fresh snapshot on hand three ways, cheapest first:
         1. Supabase Realtime as a doorbell (a row change wakes us)
         2. a direct read of the match row over REST (~200ms, no function)
         3. the match function's `state` action as the fallback
       Realtime and REST are read-only paths to the same row the function
       writes, so a missed event or a dropped read costs nothing.
     · remembers which match this device was in so a refresh can resume

   It never decides legality, never stores a board of its own and never
   treats localStorage as the match state: the stored value is only a
   pointer to a match id the server knows about.
   ======================================================================= */
const Match = (function () {
  'use strict';

  const POINTER_KEY = 'cc_match_v1';
  /* 450ms while the opponent's move is the thing we are waiting for:
     the read itself costs ~200ms, so a move lands in well under a second
     instead of the two seconds the old 1200ms poll cost. */
  const POLL_FAST = 450;
  const POLL_IDLE = 1500;       // my turn: only resign / draw / rematch arrive
  const POLL_SLOW = 4000;       // finished, nothing pending
  const POLL_HIDDEN = 15000;    // tab in the background

  const ROW_FIELDS = 'id,room_code,white_id,black_id,white_name,black_name,clock_min,status,seq,turn,fen,moves_uci,clocks,turn_started_at,draw_offer_by,rematch_offer_by,result,reason,ended_at';

  let cfg = { fnUrl: '', key: '', realtimeUrl: '' };
  let snapshot = null;          // last authoritative snapshot
  let listeners = [];
  let timer = null;
  let queue = Promise.resolve();
  let lastSeq = -1;
  let lastStatus = '';
  let errors = 0;
  let rt = null;                // realtime doorbell
  let chatRt = null;
  let rtTries = 0;

  function on(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; }
  function emit(ev) { listeners.slice().forEach(function (fn) { try { fn(ev); } catch (e) {} }); }

  function configure(opts) {
    opts = opts || {};
    if (opts.fnUrl) cfg.fnUrl = String(opts.fnUrl).replace(/\/+$/, '');
    if (opts.key) cfg.key = opts.key;
    if (opts.realtimeUrl) cfg.realtimeUrl = String(opts.realtimeUrl).replace(/\/+$/, '');
    return cfg;
  }

  function ready() { return !!cfg.fnUrl; }

  /* the endpoint the app talks to: the project's edge function unless a
     test build points somewhere else */
  function resolveEndpoint() {
    try {
      const q = new URLSearchParams(String(location.search || ''));
      const api = q.get('api') || window.__MATCH_URL__;
      if (api) return String(api);
    } catch (e) {}
    return cfg.fnUrl;
  }

  /* the project root: REST lives next to /functions/v1/match */
  function restBase() {
    const u = String(resolveEndpoint() || cfg.fnUrl || '');
    return u.replace(/\/functions\/v1\/.*$/, '').replace(/\/+$/, '');
  }
  function token() {
    try { return (typeof Cloud !== 'undefined' && Cloud.token) ? Cloud.token() : ''; } catch (e) { return ''; }
  }
  function apiKey() {
    try { return (typeof Cloud !== 'undefined' && Cloud.key) ? Cloud.key() : cfg.key; } catch (e) { return cfg.key; }
  }

  async function call(action, body) {
    const url = resolveEndpoint();
    if (!url) throw new Error('no_backend');
    const tok = token();
    if (!tok) throw new Error('no_session');
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: apiKey(),
        authorization: 'Bearer ' + tok
      },
      body: JSON.stringify(Object.assign({ action: action }, body || {}))
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!data) throw new Error('bad_response');
    if (res.status === 401) { errors++; throw new Error('no_session'); }
    return data;
  }

  function pointer() {
    try { return JSON.parse(localStorage.getItem(POINTER_KEY) || 'null'); } catch (e) { return null; }
  }
  function setPointer(p) {
    try {
      const now = p ? JSON.stringify(p) : '';
      if ((localStorage.getItem(POINTER_KEY) || '') === now) return;
      if (p) localStorage.setItem(POINTER_KEY, now);
      else localStorage.removeItem(POINTER_KEY);
    } catch (e) {}
  }

  /* a match row read straight from the database, in the shape the app
     already consumes from the function */
  function snapOf(row) {
    if (!row) return null;
    const moves = Array.isArray(row.moves_uci) ? row.moves_uci.slice() : [];
    let claim = { threefold: false, fifty: false };
    if (row.status === 'active' && typeof MatchCore !== 'undefined') {
      try {
        const r = MatchCore.replay(moves);
        if (r && r.verdict && r.verdict.claim) claim = r.verdict.claim;
      } catch (e) {}
    }
    let me = null;
    try { me = (typeof Cloud !== 'undefined' && Cloud.uid) ? Cloud.uid() : null; } catch (e) { me = null; }
    return {
      id: row.id,
      you: me ? (row.white_id === me ? 'w' : (row.black_id === me ? 'b' : null)) : null,
      code: row.room_code,
      white: row.white_id,
      black: row.black_id,
      white_name: row.white_name || '',
      black_name: row.black_name || '',
      clock_min: row.clock_min,
      status: row.status,
      seq: row.seq,
      turn: row.turn,
      fen: row.fen,
      moves: moves,
      clocks: row.clocks || { w: 0, b: 0 },
      turn_started_at: row.turn_started_at || null,
      draw_offer_by: row.draw_offer_by || null,
      rematch_offer_by: row.rematch_offer_by || null,
      result: row.result || null,
      reason: row.reason || null,
      ended_at: row.ended_at || null,
      claim: claim,
      can_claim: !!(row.status === 'active' && (claim.threefold || claim.fifty))
    };
  }

  /* hand a fresh snapshot to the app once */
  function accept(match) {
    if (!match) return null;
    const changed = !snapshot || match.id !== snapshot.id || match.seq !== snapshot.seq ||
      match.status !== snapshot.status ||
      match.draw_offer_by !== snapshot.draw_offer_by || match.rematch_offer_by !== snapshot.rematch_offer_by ||
      (match.black !== snapshot.black) || (match.white !== snapshot.white);
    snapshot = match;
    setPointer({ id: match.id, code: match.code });
    if (changed) {
      lastSeq = match.seq; lastStatus = match.status;
      emit({ type: 'sync', match: match, seqChanged: true });
    }
    return match;
  }

  function current() { return snapshot; }
  function colorOf(userId) {
    if (!snapshot || !userId) return null;
    if (snapshot.white === userId) return 'w';
    if (snapshot.black === userId) return 'b';
    return null;
  }

  /* ---------- intents ---------- */
  async function create(opts) {
    opts = opts || {};
    const out = await call('create', { clockMin: opts.clockMin, color: opts.color, name: opts.name });
    if (!out.ok) throw new Error(out.code || 'create_failed');
    accept(out.match);
    emit({ type: 'room', code: out.code, match: out.match });
    startPolling(); startRealtime();
    return out;
  }

  async function join(code, opts) {
    const out = await call('join', { code: code, name: (opts && opts.name) || '' });
    if (!out.ok) throw new Error(out.code || 'join_failed');
    accept(out.match);
    emit({ type: 'room', code: out.match.code, match: out.match, rejoin: !!out.rejoin });
    startPolling(); startRealtime();
    return out;
  }

  /* a test build points the actions at another server; the fast read path
     only makes sense against the project itself */
  function usingOverride() {
    try { return resolveEndpoint() !== cfg.fnUrl; } catch (e) { return true; }
  }

  /* the cheap path: read the match row over REST (~200ms, one round trip) */
  async function pull() {
    if (usingOverride()) return null;
    const p = pointer();
    if (!p || !p.id) return null;
    const base = restBase();
    if (!base) return null;
    const res = await fetch(base + '/rest/v1/matches?id=eq.' + encodeURIComponent(p.id) +
      '&select=' + ROW_FIELDS, {
      headers: { apikey: apiKey(), authorization: 'Bearer ' + (token() || apiKey()) }
    });
    if (!res.ok) throw new Error('pull_' + res.status);
    const rows = await res.json();
    /* an empty answer is not proof the match is gone (RLS, a cold cache);
       let the function decide that, it is the one that owns the rule */
    if (!Array.isArray(rows) || !rows.length) throw new Error('pull_empty');
    return accept(snapOf(rows[0]));
  }

  async function sync() {
    const p = pointer();
    if (!p || !p.id) return null;
    const out = await call('state', { matchId: p.id });
    if (!out.ok) { if (out.code === 'not_found' || out.code === 'not_player') setPointer(null); return null; }
    accept(out.match);
    startPolling(); startRealtime();
    return out.match;
  }

  /* a rematch creates a NEW match row in the same room. The player who
     accepted already holds it; the player who offered finds it here. */
  async function findRematch() {
    if (usingOverride()) return null;
    const p = pointer();
    if (!p || !p.id || !snapshot || snapshot.status !== 'finished') return null;
    const base = restBase();
    if (!base) return null;
    const url = base + '/rest/v1/matches?room_code=eq.' + encodeURIComponent(p.code || snapshot.code) +
      '&status=eq.active&id=neq.' + encodeURIComponent(p.id) + '&select=' + ROW_FIELDS +
      '&order=created_at.desc&limit=1';
    const res = await fetch(url, { headers: { apikey: apiKey(), authorization: 'Bearer ' + (token() || apiKey()) } });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return null;
    const m = snapOf(rows[0]);
    lastSeq = -1;
    accept(m);
    startRealtime();
    return m;
  }

  /* ---------- the move ---------- */
  async function doSubmit(uci, clocks) {
    if (!snapshot) return { ok: false, code: 'no_match' };
    const moveId = 'mv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const seq = snapshot.seq;
    try {
      const out = await call('move', {
        matchId: snapshot.id, seq: seq, moveId: moveId, uci: uci, clocks: clocks
      });
      if (out.match) accept(out.match);
      if (!out.ok) {
        emit({ type: 'rejected', code: out.code, match: out.match });
        return { ok: false, code: out.code, match: out.match };
      }
      return { ok: true, match: out.match, duplicate: !!out.duplicate };
    } catch (e) {
      emit({ type: 'error', code: String(e.message || e) });
      return { ok: false, code: 'network' };
    }
  }

  /* moves go out one at a time and in order: a premove that fires while
     the previous request is still in flight must not be dropped */
  function submit(uci, clocks) {
    const p = queue.then(function () { return doSubmit(uci, clocks); },
      function () { return doSubmit(uci, clocks); });
    queue = p.catch(function () {});
    return p;
  }

  async function simple(action, extra) {
    if (!snapshot) return { ok: false, code: 'no_match' };
    try {
      const out = await call(action, Object.assign({ matchId: snapshot.id }, extra || {}));
      if (out.match) accept(out.match);
      return out;
    } catch (e) {
      emit({ type: 'error', code: String(e.message || e) });
      return { ok: false, code: 'network' };
    }
  }

  const resign = function () { return simple('resign'); };

  /* A draw offer is a column on the match row (draw_offer_by) and only the
     server role may write it. The function's own `draw` action cannot carry
     the sub-action, so the three intents go through lc_draw_client, an RPC
     that takes the caller from the token and never from the body. */
  async function drawAction(sub) {
    if (!snapshot) return { ok: false, code: 'no_match' };
    const base = restBase();
    const tok = token();
    if (!base || !tok) return { ok: false, code: 'no_session' };
    try {
      const res = await fetch(base + '/rest/v1/rpc/lc_draw_client', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: apiKey(),
          authorization: 'Bearer ' + tok
        },
        body: JSON.stringify({ p_match: snapshot.id, p_action: sub })
      });
      let out = null;
      try { out = await res.json(); } catch (e) { out = null; }
      if (!res.ok || !out || !out.ok) {
        const missing = res.status === 404 || (out && (out.code === 'PGRST202' || out.code === '42883'));
        /* the offer is the one intent the function can still carry on its own */
        if (missing && sub === 'offer') {
          const alt = await simple('draw');
          if (alt && alt.ok) return { ok: true, match: alt.match || snapshot };
        }
        const code = (out && out.code) || ('draw_' + res.status);
        emit({ type: 'error', code: code });
        return { ok: false, code: code, match: snapshot };
      }
      let m = null;
      try { m = await pull(); } catch (e) { m = null; }
      if (!m) { try { m = await sync(); } catch (e) { m = null; } }
      return { ok: true, match: m || snapshot };
    } catch (e) {
      emit({ type: 'error', code: String(e.message || e) });
      return { ok: false, code: 'network' };
    }
  }
  const offerDraw = function () { return drawAction('offer'); };
  const acceptDraw = function () { return drawAction('accept'); };
  const declineDraw = function () { return drawAction('decline'); };
  const claimDraw = function () { return simple('claim'); };
  const rematch = function () { return simple('rematch'); };

  async function leave() {
    const p = pointer();
    stopPolling();
    if (rt) { try { rt.close(); } catch (e) {} rt = null; }
    setPointer(null);
    snapshot = null;
    lastSeq = -1; lastStatus = '';
    if (p && p.id) {
      try { await call('leave', { matchId: p.id }); } catch (e) {}
    }
    emit({ type: 'left' });
    return true;
  }

  /* ---------- keeping the snapshot fresh ---------- */
  function pollDelay() {
    if (typeof document !== 'undefined' && document.hidden) return POLL_HIDDEN;
    if (!snapshot) return POLL_SLOW;
    /* with the doorbell joined the poll is only a safety net, so it can be
       lazy; without it the poll IS the delivery path */
    const bell = !!(rt && rt.isJoined && rt.isJoined());
    if (snapshot.status === 'waiting') return bell ? POLL_IDLE : POLL_FAST;
    if (snapshot.status === 'active') {
      if (snapshot.turn === snapshot.you) return POLL_IDLE;
      return bell ? POLL_IDLE : POLL_FAST;
    }
    return POLL_SLOW;
  }

  let offlineSent = false;
  async function tick() {
    if (!pointer()) { stopPolling(); stopRealtime(); return; }
    try {
      let got = null;
      try { got = await pull(); } catch (e) { got = null; }
      if (!got) await sync();                       // REST path unavailable → the function
      if (snapshot && snapshot.status === 'finished' && snapshot.rematch_offer_by) await findRematch();
      errors = 0; offlineSent = false;
    } catch (e) {
      errors++;
      /* one notice per outage: a retry loop must not surface UI on every tick */
      if (errors >= 4 && !offlineSent) { offlineSent = true; emit({ type: 'offline' }); }
    }
    if (timer !== null) schedule();
  }

  function schedule() {
    stopTimer();
    timer = setTimeout(tick, pollDelay());
  }
  function stopTimer() { if (timer !== null) { clearTimeout(timer); timer = null; } }
  function startPolling() { if (timer === null) schedule(); }
  function stopPolling() { stopTimer(); }

  /* Realtime is a doorbell: any change on our match row means "read the row
     now". The snapshot stays the only truth, so a missed or duplicated
     event costs nothing. */
  function startRealtime() {
    if (!cfg.realtimeUrl || typeof RealtimeChannel === 'undefined') return;
    if (usingOverride()) return;
    const p = pointer();
    if (!p || !p.id) return;
    const tok = token();
    if (!tok) return;
    /* two channels, because they need different things: the doorbell watches the match
       row (postgres_changes) and can fail on a row it is not allowed to see, while chat
       is pure broadcast and must not care whether that row exists at all. sharing one
       topic meant a failed subscription took the chat down with it. */
    if (!rt) {
      try {
        rt = RealtimeChannel.open({
          url: cfg.realtimeUrl,
          apikey: apiKey(),
          token: tok,
          channel: 'match:' + p.id,
          table: 'matches',
          filter: 'id=eq.' + p.id,
          onEvent: function () { pull().catch(function () {}); },
          onState: function (st) {
            /* only a closed socket is fatal: a rejected subscription must not stop the app */
            if (st === 'closed') { rt = null; rtTries++; }
          }
        });
      } catch (e) { rt = null; }
    }
    if (!chatRt) {
      try {
        chatRt = RealtimeChannel.open({
          url: cfg.realtimeUrl,
          apikey: apiKey(),
          token: tok,
          channel: 'chat:' + p.id,
          onBroadcast: function (pl) {
            if (!pl || pl.event !== 'chat') return;
            chatHandlers.forEach(function (cb) { try { cb(pl.payload); } catch (e) {} });
          },
          onState: function (st) { if (st === 'closed') chatRt = null; }
        });
      } catch (e) { chatRt = null; }
    }
  }
  /* live chat: a broadcast on chat:<match id>. Nothing is stored, so there is
     no history and no delivery to someone who is not connected right now. */
  let chatHandlers = [];
  function onChat(cb) { if (typeof cb === 'function') chatHandlers.push(cb); }
  function chatReady() { return !!(chatRt && chatRt.isJoined()); }
  function chatSend(payload) {
    if (!chatRt || !chatRt.isJoined()) return false;
    try { return chatRt.send('chat', payload || {}); } catch (e) { return false; }
  }
  function stopRealtime() {
    if (rt) { try { rt.close(); } catch (e) {} rt = null; }
    if (chatRt) { try { chatRt.close(); } catch (e) {} chatRt = null; }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      /* only resume work that was already running: a stopped loop stays stopped */
      if (!document.hidden && timer !== null) { pull().catch(function () { sync().catch(function () {}); }); schedule(); }
    });
  }

  return {
    configure: configure, ready: ready, resolveEndpoint: resolveEndpoint,
    on: on, create: create, join: join, sync: sync, pull: pull, submit: submit,
    resign: resign, offerDraw: offerDraw, acceptDraw: acceptDraw, declineDraw: declineDraw,
    claimDraw: claimDraw, rematch: rematch, leave: leave, findRematch: findRematch,
    current: current, colorOf: colorOf, pointer: pointer, setPointer: setPointer,
    startPolling: startPolling, stopPolling: stopPolling,
    startRealtime: startRealtime, stopRealtime: stopRealtime,
    onChat: onChat, chatReady: chatReady, chatSend: chatSend
  };
})();

if (typeof globalThis !== 'undefined') globalThis.Match = Match;

;
/* =======================================================================
   Cloud: optional accounts + game history on Supabase.
   Talks to the REST API directly with fetch (no SDK) so the app stays one
   file. Everything here is inactive until CONF.url and CONF.key are set.
   ======================================================================= */
const Cloud = (function () {
  const CONF = { url: 'https://mywoiqqlloatxgtdsvgl.supabase.co', key: 'sb_publishable_TCGwwui-jD-_hkKy7laBnQ_BdZt1eB6' };
  const KEY = 'cc_cloud_v1';
  let ses = null;

  function ready() {
    return !!CONF.url && CONF.url.indexOf('http') === 0 && !!CONF.key && CONF.key.indexOf('__') !== 0;
  }
  function base(p) { return String(CONF.url).replace(/\/+$/, '') + p; }
  function uid() { return ses && ses.user ? ses.user.id : null; }
  function mail() { return ses && ses.user ? (ses.user.email || '') : ''; }
  function signedIn() { return !!ses; }
  function store() {
    try { if (ses) localStorage.setItem(KEY, JSON.stringify(ses)); else localStorage.removeItem(KEY); } catch (e) {}
  }
  function load() {
    try { const r = localStorage.getItem(KEY); ses = r ? JSON.parse(r) : null; } catch (e) { ses = null; }
    return ses;
  }
  function b64json(s) {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function setSession(r) {
    if (!r || !r.access_token) return null;
    let u = null;
    if (r.user && r.user.id) u = { id: r.user.id, email: r.user.email || '' };
    else {
      try { const p = b64json(r.access_token.split('.')[1]); u = { id: p.sub, email: p.email || '' }; } catch (e) { u = null; }
    }
    ses = {
      access_token: r.access_token,
      refresh_token: r.refresh_token || '',
      exp: Date.now() + ((Number(r.expires_in) || 3600) * 1000),
      user: u
    };
    store();
    return ses;
  }

  async function req(method, path, body, extra) {
    const h = { apikey: CONF.key, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (ses && ses.access_token ? ses.access_token : CONF.key);
    if (extra) { for (const k in extra) h[k] = extra[k]; }
    const res = await fetch(base(path), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const txt = await res.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (!res.ok) {
      const m = (data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + res.status);
      const err = new Error(m);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function signUp(m, p) {
    const r = await req('POST', '/auth/v1/signup', { email: m, password: p });
    if (r && r.access_token) { setSession(r); return { session: true }; }
    return { session: false };
  }
  async function signIn(m, p) {
    const r = await req('POST', '/auth/v1/token?grant_type=password', { email: m, password: p });
    return setSession(r);
  }
  async function refresh() {
    if (!ses || !ses.refresh_token) return false;
    try {
      const r = await req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: ses.refresh_token });
      setSession(r);
      return true;
    } catch (e) {
      if (e.status === 400 || e.status === 401 || e.status === 403) { ses = null; store(); }
      return false;
    }
  }
  async function ensure() {
    if (!ses) return false;
    if (Date.now() < ses.exp - 60000) return true;
    return refresh();
  }
  function signOut() { ses = null; store(); }
  async function updatePassword(pw) {
    await ensure();
    return req('PUT', '/auth/v1/user', { password: pw });
  }
  const PLAYER_COLS = 'id,username,public_id,country,avatar,rating,stats';
  async function searchPlayers(q) {
    await ensure();
    const raw = String(q || '').trim();
    if (!raw) return [];
    const esc = encodeURIComponent(raw.replace(/[*,()]/g, ''));
    const id = encodeURIComponent(raw.toUpperCase());
    return (await req('GET', '/rest/v1/profiles?select=' + PLAYER_COLS +
      '&or=(username.ilike.*' + esc + '*,public_id.eq.' + id + ')&limit=20')) || [];
  }
  async function profilesByIds(ids) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return [];
    await ensure();
    return (await req('GET', '/rest/v1/profiles?select=' + PLAYER_COLS + '&id=in.(' + list.join(',') + ')')) || [];
  }
  async function friendsList() {
    await ensure();
    return (await req('GET', '/rest/v1/friends?select=id,requester,addressee,status,created_at&order=created_at.desc')) || [];
  }
  async function addFriend(uid) {
    await ensure();
    return req('POST', '/rest/v1/friends', { requester: ses.user.id, addressee: uid }, { Prefer: 'return=representation' });
  }
  async function respondFriend(fid, status) {
    await ensure();
    return req('PATCH', '/rest/v1/friends?id=eq.' + fid, { status: status }, { Prefer: 'return=minimal' });
  }
  /* ---- friend challenges: one row per invite, answered by the addressee ---- */
  async function challengeSend(o) {
    const row = {
      from_id: uid(), to_id: o.toId,
      from_name: String(o.name || '').slice(0, 24),
      match_id: o.matchId || null,
      room_code: String(o.code || ''),
      color: o.color === 'b' ? 'b' : 'w',
      clock_min: Number(o.clockMin) || 10,
      status: 'pending'
    };
    return req('POST', '/rest/v1/challenges', row, { Prefer: 'return=representation' });
  }
  async function challengesIn() {
    if (!uid()) return [];
    return (await req('GET', '/rest/v1/challenges?select=*&to_id=eq.' + uid() +
      '&status=eq.pending&order=created_at.desc&limit=5')) || [];
  }
  async function challengesOut(code) {
    if (!uid()) return [];
    return (await req('GET', '/rest/v1/challenges?select=*&from_id=eq.' + uid() +
      '&room_code=eq.' + encodeURIComponent(String(code || '')) +
      '&order=created_at.desc&limit=1')) || [];
  }
  async function challengeAnswer(id, status) {
    return req('PATCH', '/rest/v1/challenges?id=eq.' + id,
      { status: status, answered_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
  }
  async function challengeCancel(id) {
    return req('PATCH', '/rest/v1/challenges?id=eq.' + id, { status: 'canceled' }, { Prefer: 'return=minimal' });
  }

  async function removeFriend(fid) {
    await ensure();
    return req('DELETE', '/rest/v1/friends?id=eq.' + fid, null, { Prefer: 'return=minimal' });
  }
  async function updateEmail(m) {
    await ensure();
    return req('PUT', '/auth/v1/user', { email: m });
  }
  function google() {
    const back = String(location.href).split('#')[0];
    location.href = base('/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(back));
  }
  function fromHash() {
    const h = String(location.hash || '').replace(/^#/, '');
    if (h.indexOf('access_token=') < 0) return false;
    const q = {};
    h.split('&').forEach(function (kv) {
      const i = kv.indexOf('=');
      if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
    if (!q.access_token) return false;
    setSession({ access_token: q.access_token, refresh_token: q.refresh_token, expires_in: Number(q.expires_in || 3600) });
    try { history.replaceState(null, '', String(location.href).split('#')[0]); } catch (e) {}
    return true;
  }

  async function getProfile() {
    if (!ses) return null;
    await ensure();
    const rows = await req('GET', '/rest/v1/profiles?select=*&id=eq.' + uid());
    return rows && rows[0] ? rows[0] : null;
  }
  async function saveProfile(p) {
    if (!ses) return false;
    await ensure();
    await req('POST', '/rest/v1/profiles', Object.assign({ id: uid() }, p), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    return true;
  }
  async function pushGame(g) {
    if (!ses) return false;
    await ensure();
    await req('POST', '/rest/v1/games', g, { Prefer: 'return=minimal' });
    return true;
  }
  async function lastSeen(ids) {
    if (!ses || !ids || !ids.length) return {};
    await ensure();
    try {
      const rows = await req('GET', '/rest/v1/profiles?select=id,last_seen&id=in.(' + ids.join(',') + ')');
      const out = {};
      (rows || []).forEach(function (r) { out[r.id] = r.last_seen; });
      return out;
    } catch (e) { return {}; }
  }
  /* presence: idle / waiting / game, published on profiles.state with state_at.
     both calls fail quietly when the columns are not there yet, so the app keeps
     working on last_seen alone until the migration runs. */
  async function presence(ids) {
    if (!ses || !ids || !ids.length) return {};
    await ensure();
    const out = {};
    try {
      const rows = await req('GET', '/rest/v1/profiles?select=id,last_seen,state,state_at&id=in.(' + ids.join(',') + ')');
      (rows || []).forEach(function (r) { out[r.id] = { seen: r.last_seen, state: r.state || '', at: r.state_at || null }; });
      return out;
    } catch (e) {
      try {
        const rows = await req('GET', '/rest/v1/profiles?select=id,last_seen&id=in.(' + ids.join(',') + ')');
        (rows || []).forEach(function (r) { out[r.id] = { seen: r.last_seen, state: '', at: null }; });
      } catch (e2) { return {}; }
      return out;
    }
  }
  async function setPresence(st) {
    if (!ses) return false;
    await ensure();
    try {
      await req('POST', '/rest/v1/profiles', { id: uid(), state: String(st || 'idle'), state_at: new Date().toISOString() },
        { Prefer: 'resolution=merge-duplicates,return=minimal' });
      return true;
    } catch (e) { return false; }
  }
  async function touchSeen() {
    if (!ses) return false;
    await ensure();
    try {
      await req('POST', '/rest/v1/profiles', { id: uid(), last_seen: new Date().toISOString() },
        { Prefer: 'resolution=merge-duplicates,return=minimal' });
      return true;
    } catch (e) { return false; }
  }

  async function myGames(limit) {
    if (!ses) return [];
    await ensure();
    const me = uid();
    return req('GET', '/rest/v1/games?or=(white_id.eq.' + me + ',black_id.eq.' + me + ')&order=created_at.desc&limit=' + (limit || 60));
  }

  function token() { return ses && ses.access_token ? ses.access_token : ''; }
  function key() { return CONF.key; }
  function functionsUrl() { return ready() ? base('/functions/v1/match') : ''; }
  function realtimeUrl() { return ready() ? String(CONF.url).replace(/\/+$/, '') : ''; }

  return {
    ready: ready, load: load, signedIn: signedIn, uid: uid, mail: mail,
    token: token, key: key, functionsUrl: functionsUrl, realtimeUrl: realtimeUrl,
    signUp: signUp, signIn: signIn, signOut: signOut, google: google, fromHash: fromHash,
    getProfile: getProfile, saveProfile: saveProfile, pushGame: pushGame, myGames: myGames,
    updatePassword: updatePassword, updateEmail: updateEmail,
    searchPlayers: searchPlayers, profilesByIds: profilesByIds, friendsList: friendsList,
    lastSeen: lastSeen, touchSeen: touchSeen, presence: presence, setPresence: setPresence,
    addFriend: addFriend, respondFriend: respondFriend, removeFriend: removeFriend,
    challengeSend: challengeSend, challengesIn: challengesIn, challengesOut: challengesOut,
    challengeAnswer: challengeAnswer, challengeCancel: challengeCancel
  };
})();

;
/* icons: game-icons.net (CC BY 3.0) - see CREDITS.txt for author + source */
window.ENDICONS = {"scales":["M254.47 53.094s-4.808 37.12-49.5 49.5c-44.695 12.38-129.282 0-129.282 0L61.343 115.78l8.187 9.157-1.093 2.876-51.843 137.312L16 266.72v1.717c0 18.897 8.253 34.243 20.344 44 12.09 9.758 27.563 14.31 42.937 14.313 15.376.003 30.878-4.556 42.97-14.313 12.092-9.756 20.344-25.094 20.344-44v-1.843l-.688-1.688L86.97 130.28c23.946-3.003 80.866-8.54 115.5 1.532 23.064 6.71 36.151 20.345 43.436 31.97L210.78 354.468l21.407 30.31c-17.75 7.75-32.593 24.84-37.562 51.345-56.076 6.195-95.47 20.74-95.47 37.688h311.876c0-16.947-39.392-31.493-95.467-37.688-4.91-26.6-19.57-44.112-37.188-51.906l21-29.75L264 162.28c7.457-11.275 20.388-24.045 42.47-30.468 34.955-10.167 92.615-4.42 116.155-1.437l-50.875 134.75-.625 1.594v1.717c0 18.897 8.253 34.243 20.344 44 12.09 9.758 27.593 14.31 42.967 14.313 15.375.003 30.877-4.556 42.97-14.313 12.09-9.756 20.343-25.094 20.343-44v-1.843l-.688-1.688L441 127.562l-.938-2.28 8.782-8.438-15.594-14.25s-84.556 12.38-129.25 0-49.53-49.5-49.53-49.5zM77.53 156.656l44.22 108.375H36.594L77.53 156.657zm355.158 0 44.218 108.375H391.72l40.967-108.374z"],"laurels":["M234.7 18.05c-21 .2-38.8 2.5-62 10.2-4.1 2-8.2 4.1-12.2 6.2.8 5.26 3.2 10.77 5.5 14.7-4.9 4.2-9.6 8.4-14.1 12.8-3.7-5.5-6.6-11.4-8.3-17.4-14.2 9.2-27.7 19.6-40.1 31.4 1.9 9.5 9.2 18.21 15.2 24.15-3.7 5.2-7.2 10.4-10.5 15.7-8.22-7.2-15.12-15.5-19.32-24.65C74.97 108.1 61.92 126 53.08 142.3c5.29 13 19.01 22.7 29.8 28.4-2 6.1-3.7 12.2-5.1 18.4-13.5-6.4-26.3-15.7-34.5-26.6-8.7 20.1-14.7 40.7-18.2 61.4 9.63 15.5 30.57 22.9 46 25.9.1 6.4.4 12.8.9 19.2-17.79-2.7-37.26-9.6-49.9-20.4-1.6 22.3-.5 44.5 3.4 66.2 15.25 13.7 41.14 15.3 58.6 13.7 2 6.1 4.1 12.2 6.5 18.1-18.61 4.5-43.29 1.1-59.3-6.2 6.6 23.7 16.4 46.4 29.2 67.4 19.33 8.6 44.52 3.6 61.72-2.5 3.7 5.3 7.6 10.5 11.6 15.5-17.8 9.5-39.9 11.5-57.52 10.1 12.3 16.3 26.62 31.2 42.72 44.4 4.9 1.1 10.5 1.1 16.7.3 11.7-1.7 25.2-7 37.9-14.7 16.7 13.5 34.9 24.7 54.1 33.1l7.5-17.2c-16-6.9-31.3-16.2-45.6-27.3 13.3-10.9 24.3-24 30.2-36.5 4.7-9.7 6.3-18.4 4.5-26.3-10.7-5.7-20.6-12.5-29.5-20.3-7.8 20.8-26.4 36.1-43.5 46-4-4.9-7.9-9.9-11.6-15 16.8-9.8 39.9-27.5 39.1-47.1-8.9-10.3-16.6-21.8-22.9-34.1-12 14-30.7 22.5-46.5 26.7-2.4-5.8-4.6-11.6-6.6-17.6 16.8-5.2 37.9-13 44.1-29.7-4.3-11.5-7.5-23.6-9.7-36-13.8 8.4-32 11.1-46.32 10.9-.6-6.2-1-12.4-1.2-18.7 15.52-.6 33.92-2.5 44.92-14.3-.8-12.6-.5-25.5.9-38.5-13.4 2.8-29 .3-40.42-3.2 1.3-6 2.9-12.1 4.8-18.1 12.82 3.2 27.12 6.7 38.82.8 2.7-13.6 6.7-27.3 12-40.8-9.9-1.8-20.2-6.3-27.7-10.7 3.3-5.3 6.8-10.5 10.5-15.7 8.1 4.2 16.3 8.8 25.2 8.4 5.7-11.6 12.3-22.65 19.5-32.75-5.1-2.7-10-6.4-14.4-10.6 4.4-4.3 9.1-8.5 13.9-12.7 3.8 3.54 8 6.18 12.3 8.2 15.9-18.6 35.9-36.23 49-53.8zm38.4 0c15.4 20.75 33.8 35.63 48.9 53.7 4.6-1.76 9.1-5.23 12.3-8.1 4.9 4.2 9.5 8.4 13.9 12.7-4.4 4.2-9.2 7.9-14.4 10.6 7.3 10.1 13.9 21.05 19.6 32.65 9-.1 18.4-4.4 25.2-8.4 3.7 5.2 7.2 10.4 10.4 15.7-8.8 5.9-18.2 9.6-27.6 10.7 5.3 13.5 9.3 27.2 12 40.8 12.3 5.4 27.3 2.7 38.7-.8 1.9 6 3.5 12.1 4.9 18.1-14.2 3.4-27.3 6.2-40.4 3.3 1.4 12.9 1.6 25.8.8 38.5 11.4 12.3 30.2 14.4 44.9 14.2-.2 6.3-.5 12.5-1.2 18.7-17.1-.5-32.8-2.5-46.3-10.9-2.1 12.4-5.3 24.5-9.6 36.1 8.2 17.4 27.8 25.3 44.1 29.6-2 6-4.2 11.8-6.6 17.6-18.5-5.6-34.9-13-46.6-26.7-6.3 12.4-13.9 23.8-22.9 34.1 1.5 22.4 22.4 37.8 39.2 47.1-3.7 5.1-7.6 10.1-11.6 15-19-11.8-36.6-25.8-43.5-46-9 7.8-18.8 14.6-29.6 20.3-1.8 7.9-.1 16.6 4.5 26.3 6 12.5 17 25.6 30.3 36.5-14.3 11.1-29.6 20.4-45.6 27.3l7.4 17.2c19.3-8.4 37.4-19.6 54.1-33.2 12.7 7.8 26.2 13.1 38 14.8 6.2.8 11.8.8 16.7-.3 16.1-13.2 30.4-28.1 42.7-44.4-18 1.7-37.9-2.3-56.5-9.7-.3-.1-.7-.3-1.1-.4 4.1-5 7.9-10.2 11.7-15.5 18.2 7.8 43.7 11.7 61.6 2.5 12.8-21 22.6-43.7 29.2-67.4-.4.2-.8.4-1.2.5-20.5 6.4-40.1 7.6-58.1 5.7 2.4-5.9 4.5-12 6.5-18 19.1 1.7 45.2.1 58.6-13.8 3.9-21.7 5.1-43.9 3.4-66.2-14.4 10.7-34.9 17.9-49.9 20.4.5-6.4.9-12.8 1-19.2 16.8-4.8 37.9-10 45.9-25.9-3.5-20.7-9.5-41.3-18.2-61.4-9.4 11.6-23.1 21-34.4 26.5-1.5-6.1-3.2-12.2-5.2-18.3 12-7.4 25.1-15.3 29.9-28.4-10.1-18.7-22.2-35.8-35.9-51.05-4.2 9.05-11.1 17.45-19.2 24.65-3.3-5.3-6.8-10.5-10.6-15.7 6.2-7.17 14.2-14.71 15.2-24.15-12.4-11.8-25.8-22.2-40-31.4-1.8 6-4.7 11.9-8.3 17.4-4.5-4.4-9.2-8.6-14.1-12.8 2.7-4.82 4.7-9.62 5.4-14.7-4-2.1-8.1-4.2-12.2-6.2-24.7-8.2-43.3-10.3-66.2-10.2z"],"crown":["m408.256 119.46-37.7 52.165 19.57 44.426 34.8-37.214-16.67-59.375zm86.074 12.513L384.44 249.498 334.01 135.02l-75.162 132.947-86.948-131.78-33.334 114.122L17.922 132.83l39.3 127.6c1.945-.348 3.94-.54 5.98-.54 18.812 0 34.26 15.452 34.26 34.262 0 13.823-8.346 25.822-20.235 31.22l5.337 17.33c12.425 25.466 71.863 45.152 176.582 47.206 110.805 2.174 178.12-17.54 189.854-47.207h-.002l4.357-20.26c-16.836-2.114-30.02-16.612-30.02-33.986 0-18.81 15.45-34.262 34.263-34.262 3.513 0 6.91.54 10.11 1.54l26.622-123.762zm-391.77 2.04 1.22 56.337 25.56 24.89 9.592-32.842-36.37-48.386zm150.585 2.91-24.483 51.36 28.955 43.885 24.922-44.08-29.395-51.166zm204.453 135.962c-8.712 0-15.575 6.862-15.575 15.572 0 8.71 6.863 15.574 15.575 15.574s15.572-6.863 15.572-15.573-6.86-15.572-15.572-15.572zM63.2 278.58c-8.71 0-15.573 6.864-15.573 15.574s6.862 15.573 15.574 15.573c8.713 0 15.573-6.862 15.573-15.573 0-8.71-6.86-15.574-15.572-15.574zm130.33 17.842c18.812 0 34.26 15.45 34.26 34.262 0 18.81-15.448 34.26-34.26 34.26-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.26-34.262zm131.234 0c18.812 0 34.26 15.45 34.26 34.262 0 18.81-15.448 34.26-34.26 34.26-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.262-34.262zm-131.235 18.69c-8.713 0-15.573 6.86-15.573 15.572 0 8.71 6.86 15.574 15.572 15.574 8.71 0 15.572-6.864 15.572-15.574s-6.86-15.573-15.573-15.573zm131.234 0c-8.712 0-15.573 6.86-15.573 15.572 0 8.71 6.862 15.574 15.574 15.574s15.574-6.864 15.574-15.574-6.862-15.573-15.574-15.573z"],"broken":["M53.156 25.78c30.55 26.034 52.813 95.137 52.813 176.47 0 44.36-6.922 84.657-17.814 116.688 31.134 71.43 85.946 122.39 179.906 175.28 91.558-48.747 144.024-96.565 173.75-167.593-12.5-33.06-20.28-76.47-20.28-124.375 0-81.333 22.262-150.436 52.812-176.47-41.924 9.324-83.858 16.318-125.78 20.595L277.904 181.72l46.47 20.655L209.312 391.72l41.468-169.595-22.53-10.25-71.375 19.938 59.406-50.22L259.938 51.22c-68.92.347-137.86-7.508-206.78-25.44z"],"king":["M405.995 477.15h-300v-60h300v60zm-10.3-107.13h-279.4a96.88 96.88 0 0 1 6.65 31.12h266.1a96.88 96.88 0 0 1 6.65-31.12zm-139.7-241.06a35.76 35.76 0 0 0-35.76 35.76c0 50.16 35.76 99.34 35.76 99.34s35.76-49.18 35.76-99.34a35.76 35.76 0 0 0-35.76-35.76zm8-15.38V94.24h18.36v-16h-18.36V54.85h-16v23.39h-18.36v16h18.36v19.38a51.9 51.9 0 0 1 16-.04zm81.64 51.36a98.74 98.74 0 0 0-38.13 7.61c-3.23 51.75-37.07 98.85-38.58 100.93l-4.93 6.76V354h140c16.57-26.15 40.78-42.41 40.78-90a99.13 99.13 0 0 0-99.14-99.07zm-141.16 7.61a99.16 99.16 0 0 0-137.25 91.51c0 47.55 24.21 63.82 40.78 90h139.99v-73.82l-4.94-6.79c-1.51-2.05-35.34-49.15-38.58-100.9z"],"pawn":["M312.07 194.46A56.07 56.07 0 1 1 256 138.39a56.07 56.07 0 0 1 56.07 56.07zM406 418.01H106v60h300v-60zM282.33 261.52a71.81 71.81 0 0 1-52.15.2c-.73 58.91-62.35 114.06-96.75 140.28H378.9c-34.09-26.33-95.44-81.78-96.57-140.48z"],"target":["M310.537 18.758 295.6 74.506a185.297 185.297 0 0 0-39.067-4.156v18.662c11.306.01 22.76 1.187 34.217 3.59l-14.488 54.066c2.972.543 5.946 1.206 8.916 2.002 3.11.834 6.152 1.798 9.127 2.873l14.502-54.123a167.198 167.198 0 0 1 31.425 14.006l9.338-16.174a185.293 185.293 0 0 0-35.918-15.912l16.235-60.582h-19.35zM208.4 76.756a187.145 187.145 0 0 0-83.328 48.181l13.15 13.15c8.15-8.16 17.1-15.426 26.684-21.704l27.936 48.387a111.967 111.967 0 0 1 16.19-9.334l-27.948-48.41a167.646 167.646 0 0 1 32.133-12.297L208.4 76.755zm179.668 48.105-13.154 13.156a167.476 167.476 0 0 1 21.69 26.722l-48.692 28.114a111.887 111.887 0 0 1 9.31 16.205l48.725-28.13a167.382 167.382 0 0 1 12.278 32.147l17.97-4.816a187.19 187.19 0 0 0-48.127-83.397zm-292.55 38.574a185.204 185.204 0 0 0-15.885 35.888l-60.737-16.275v19.348L74.8 217.373a185.118 185.118 0 0 0-4.122 39.025H89.33a167.267 167.267 0 0 1 3.553-34.18l53.847 14.428a113.015 113.015 0 0 1 2.057-9.232 112.784 112.784 0 0 1 2.762-8.822l-53.843-14.428a167.309 167.309 0 0 1 13.973-31.398l-16.162-9.332zm162.023 20.484a68.33 68.33 0 0 0-2.68.06c-30.888 1.26-58.825 22.36-67.23 53.73-10.347 38.61 12.708 78.54 51.317 88.886 38.61 10.345 78.54-12.71 88.885-51.32 10.345-38.607-12.708-78.538-51.316-88.883a72.272 72.272 0 0 0-18.975-2.472zm-.01 18.658c1.287 0 2.582.045 3.88.137l-5.498 20.377c.9-.072 1.806-.12 2.725-.12a33.43 33.43 0 0 1 15.623 3.856l5.293-19.617c21.288 9.357 34.11 31.358 31.818 54.456l-19.15-5.168c0 .018.003.036.003.055a33.423 33.423 0 0 1-5.178 17.906l19.332 5.214c-9.793 20.695-31.702 32.98-54.574 30.39l5.385-19.96a33.394 33.394 0 0 1-17.74-5.995l-5.59 20.706c-19.83-9.728-31.712-30.68-29.83-52.753l21.054 5.68c-.014-.396-.03-.79-.03-1.19 0-6.18 1.675-11.964 4.587-16.938l-20.882-5.633c8.495-18.616 26.727-30.598 46.777-31.367a57.512 57.512 0 0 1 1.994-.04zm166.353 53.822c-.02 11.3-1.186 22.75-3.598 34.2l-54.342-14.56a112.533 112.533 0 0 1-2.02 9.024 112.352 112.352 0 0 1-2.833 9.02l54.346 14.563a167.322 167.322 0 0 1-14.024 31.398l16.172 9.338a185.273 185.273 0 0 0 15.936-35.89l60.654 16.252v-19.346l-55.805-14.953a185.294 185.294 0 0 0 4.17-39.045h-18.657zM95.027 299.672l-17.97 4.814a187.203 187.203 0 0 0 48.11 83.278l13.157-13.155a167.643 167.643 0 0 1-21.664-26.67L165.057 320a112.022 112.022 0 0 1-9.377-16.168l-48.37 27.928a167.422 167.422 0 0 1-12.283-32.088zm224.965 47.95a112.087 112.087 0 0 1-16.178 9.355l28.112 48.69a167.432 167.432 0 0 1-32.112 12.255l4.815 17.965a187.158 187.158 0 0 0 83.34-48.053l-13.152-13.15a167.394 167.394 0 0 1-26.7 21.652l-28.126-48.715zM218.81 361.08l-14.49 54.07a167.112 167.112 0 0 1-31.363-13.992l-9.338 16.174a185.226 185.226 0 0 0 35.855 15.9l-16.293 60.8h19.35l14.993-55.96a185.32 185.32 0 0 0 39.01 4.178v-18.674a167.296 167.296 0 0 1-34.164-3.584l14.5-54.11a113.728 113.728 0 0 1-9.34-2.077c-2.97-.796-5.875-1.71-8.72-2.725z"],"timer":["M179.594 20.688v41.406h143.25V20.687h-143.25zM256.03 82C143.04 82 51.25 173.727 51.25 286.656c0 112.93 91.788 204.656 204.78 204.656 112.994 0 204.75-91.728 204.75-204.656C460.78 173.73 369.025 82 256.03 82zm0 35.625c93.42 0 169.126 75.665 169.126 169.03 0 93.368-75.706 169.564-169.125 169.564-93.417 0-169.155-76.197-169.155-169.564 0-93.366 75.736-169.03 169.156-169.03zm76.19 20.28-72.47 107.5c10.67 1.036 20.516 6.045 27.625 13.814l44.844-121.314zm-85.533 1.064v45.31c3.077-.275 6.196-.405 9.344-.405 3.155 0 6.263.13 9.345.406v-45.31h-18.688zm-88.53 36.655-13.22 13.22L177 220.874a103.591 103.591 0 0 1 13.22-13.188l-32.064-32.062zm195.75 0-32.063 32.063a103.39 103.39 0 0 1 13.187 13.187l32.064-32.03-13.188-13.22zm-98.344 81.22c-2.08.01-4.195.243-6.313.686a31.117 31.117 0 0 0-24.156 36.94c3.544 16.932 20.02 27.698 36.97 24.155a31.115 31.115 0 0 0 24.155-36.938c-3.102-14.816-16.104-24.925-30.658-24.843zM108.28 277.31V296h45.314c-.278-3.08-.406-6.192-.406-9.344 0-3.146.13-6.27.406-9.344H108.28zm250.157 0c.277 3.075.438 6.197.438 9.344 0 3.153-.16 6.264-.438 9.344h45.344V277.31H358.44zm-60.062 6.72c.993 10.522-1.968 20.742-7.813 28.937l124 19.092-116.187-48.03zM176.97 352.405l-32.032 32.03 13.218 13.22 32.063-32.03c-4.798-4-9.253-8.424-13.25-13.22zm158.093 0c-4 4.796-8.423 9.22-13.22 13.22l32.063 32.03 13.188-13.22-32.03-32.03zM246.688 389v45.313h18.687V389c-3.082.278-6.19.438-9.344.438-3.147 0-6.266-.16-9.342-.438z"],"warn":["M254.97 34.75c-30.48-.167-59.02 22.12-79.532 62.156-.075.146-.176.26-.25.406L43.063 326.783l-.22.343C18.5 365.413 13.377 401.515 28.47 428.03c15.08 26.498 48.627 40.126 93.5 37.908h265.093c44.887 2.227 78.445-11.404 93.53-37.907 15.09-26.51 9.956-62.595-14.375-100.874l-.22-.375L335.28 98.064c-.06-.12-.124-.225-.186-.344-20.948-40.263-49.626-62.803-80.125-62.97zm.06 18.844c13.576.13 26.453 6.93 38.126 18.343 11.606 11.347 22.554 27.453 33.406 48.344.063.122.125.224.188.345l115.22 201.563c.033.053.058.102.092.156l.125.22c12.92 20.274 21.395 38.06 25.282 53.967 3.91 16.01 3.063 30.648-3.845 42.408-6.908 11.76-19.222 19.533-34.78 23.906-15.444 4.34-34.508 5.656-57.408 4.5H137.625c-24.845 1.258-44.73-.32-60.405-5.125-15.78-4.84-27.68-13.45-33.72-25.69-6.04-12.237-5.862-26.797-1.5-42.436 4.333-15.535 12.815-32.608 24.875-51.53l.22-.377L183.562 120c.08-.157.17-.28.25-.438C194.51 98.644 205.32 82.6 216.875 71.376c11.642-11.307 24.58-17.913 38.156-17.78zm47.657 62.093-28.53 224.032h-41.844L204.438 120.5a293.035 293.035 0 0 0-4.22 7.97l-.093.218-.125.218-116.938 202.97-.093.187-.126.187C71.28 350.346 63.598 366.226 60 379.125c-3.598 12.9-3.108 22.322.25 29.125 3.358 6.803 9.925 12.28 22.47 16.125 12.542 3.845 30.67 5.547 54.405 4.313l.25-.032h234.313l.25.03c21.85 1.138 39.308-.28 51.875-3.81 12.566-3.533 19.822-8.827 23.687-15.407 3.865-6.58 4.978-15.545 1.813-28.5-3.166-12.958-10.732-29.374-23.094-48.72l-.126-.188-.125-.218-115.658-202.28-.093-.158-.064-.187c-2.5-4.828-4.99-9.326-7.47-13.532zM231.28 361.875h43.907v43.906H231.28v-43.905z"],"search":["M333.78 20.188c-39.97 0-79.96 15.212-110.405 45.656-58.667 58.667-60.796 152.72-6.406 213.97l-15.782 15.748 13.25 13.25 15.75-15.78c61.248 54.39 155.3 52.26 213.968-6.407 60.887-60.886 60.888-159.894 0-220.78C413.713 35.4 373.753 20.187 333.78 20.187zm0 18.562c35.15 0 70.285 13.44 97.158 40.313 53.745 53.745 53.744 140.6 0 194.343-51.526 51.526-133.46 53.643-187.5 6.375l.218-.217c-2.35-2.05-4.668-4.17-6.906-6.407-2.207-2.206-4.288-4.496-6.313-6.812l-.218.22c-47.27-54.04-45.152-135.976 6.374-187.502C263.467 52.19 298.63 38.75 333.78 38.75zm0 18.813c-30.31 0-60.63 11.6-83.81 34.78-46.362 46.362-46.362 121.234 0 167.594 10.14 10.142 21.632 18.077 33.905 23.782-24.91-19.087-40.97-49.133-40.97-82.94 0-15.323 3.292-29.888 9.22-43-4.165 20.485.44 40.88 14.47 54.907 24.583 24.585 68.744 20.318 98.624-9.562 29.88-29.88 34.146-74.04 9.56-98.625a52.379 52.379 0 0 0-7.655-6.313c45.13 8.648 79.954 46.345 84.25 92.876 4.44-35.07-6.82-71.726-33.813-98.72-23.18-23.18-53.47-34.78-83.78-34.78zM176.907 297.688 42.094 432.5l34.562 34.563L211.47 332.25l-34.564-34.563zM40 456.813 24 472.78 37.22 486l15.968-16L40 456.812z"],"cycle":["M252.314 19.957c-72.036.363-142.99 33.534-189.18 95.97-69.83 94.39-59.125 223.32 19.85 304.993l-37.238 50.332 151.22-22.613L174.35 297.42l-43.137 58.308c-44.08-54.382-47.723-133.646-4.16-192.53 30.676-41.466 77.863-63.504 125.758-63.753a156.808 156.808 0 0 1 48.645 7.467l-6.963-46.55a191.054 191.054 0 0 0-71.017-.997c-59.232 7.322-113.994 39.918-148.157 91.215 35.65-65.89 103.774-105.918 176.043-107.744a204.322 204.322 0 0 1 49.62 4.84l48.608-7.268c-31.14-13.906-64.32-20.62-97.274-20.453zm212.93 22.055-151.217 22.61 22.614 151.22 41.126-55.588c42.204 54.29 45.092 132.048 2.187 190.043-40.22 54.367-108.82 75.32-170.19 57.566l6.522 43.598a192.699 192.699 0 0 0 86.203-3.07c37.448-5.957 73.34-22.05 103.16-47.728-49.196 54.65-122.615 77.514-191.744 64.34l-55.8 8.344c99.03 43.7 218.402 14.77 285.51-75.938 69.13-93.445 59.34-220.743-17.483-302.53l39.114-52.866z"],"rotate":["M248.91 50a205.9 205.9 0 0 1 35.857 3.13c85.207 15.025 152.077 81.895 167.102 167.102 15.023 85.208-24.944 170.917-99.874 214.178-32.782 18.927-69.254 27.996-105.463 27.553-46.555-.57-92.675-16.865-129.957-48.15l30.855-36.768a157.846 157.846 0 0 0 180.566 15.797 157.846 157.846 0 0 0 76.603-164.274A157.848 157.848 0 0 0 276.429 100.4a157.84 157.84 0 0 0-139.17 43.862L185 192H57V64l46.34 46.342C141.758 71.962 194.17 50.03 248.91 50z"],"home":["M256 19.27 25.637 249.638 19.27 256 32 268.73l6.363-6.367L256 44.727l217.637 217.636L480 268.73 492.73 256l-6.367-6.363zM96 48v107.273l64-64.002V48zm160 20.727-192 192V486h64V320h96v166h224V260.727zM288 320h96v80h-96z"],"trophy":["M256.156 21.625c-45.605 0-86.876 2.852-117.22 7.563-15.17 2.355-27.554 5.11-36.874 8.53-4.66 1.71-8.568 3.515-11.968 6.094-3.238 2.457-6.65 6.36-6.97 11.75h-.75c0 10.08.362 20.022 1.064 29.813H57.53c-.12-7.952.003-15.922.376-23.875l-26.812-6.28C22.55 161.892 64.1 265.716 140.564 339.655l15.655-29.594a250.817 250.817 0 0 1-12.157-10.75 143.483 143.483 0 0 1 19.28-16.843c13.468 13.172 28.182 23.565 43.813 30.655 22.114 17.744 8.053 29.368-23.5 36.25 58.863 10.6 38.948 62.267-14.125 92.313-2.14.27-4.256.523-6.28.812-12.047 1.718-21.876 3.71-29.406 6.25-3.765 1.27-6.958 2.6-9.906 4.656-2.95 2.055-6.626 5.705-6.626 11.406 0 5.702 3.677 9.32 6.626 11.375 2.948 2.055 6.14 3.387 9.906 4.657 7.53 2.54 17.36 4.532 29.406 6.25 24.094 3.436 56.784 5.53 92.906 5.53 36.123 0 68.812-2.094 92.906-5.53 12.048-1.718 21.877-3.71 29.407-6.25 3.764-1.27 6.957-2.602 9.905-4.656 2.948-2.055 6.625-5.674 6.625-11.375 0-5.702-3.677-9.352-6.625-11.407-2.948-2.055-6.14-3.387-9.906-4.656-7.53-2.54-17.36-4.532-29.408-6.25-2.013-.287-4.12-.544-6.25-.813-53.076-30.045-72.99-81.71-14.125-92.312-31.568-6.886-45.63-18.522-23.468-36.28 15.74-7.15 30.547-17.655 44.092-30.97 6.648 4.773 12.84 10.038 18.47 15.72a300.791 300.791 0 0 1-12.72 12.217l16.188 29.594c79.118-71.955 116.195-179.53 110.03-285l-27.342 7.97c.45 7.61.64 15.19.562 22.75h-25.594a416.913 416.913 0 0 0 1.063-29.814h-.75c-.323-5.39-3.763-9.293-7-11.75-3.402-2.58-7.31-4.383-11.97-6.093-9.32-3.422-21.704-6.177-36.875-8.532-30.342-4.71-71.613-7.563-117.22-7.563zm0 18.688c44.822 0 85.426 2.854 114.344 7.343 14.46 2.245 26.06 4.932 33.313 7.594 1.04.382 1.775.75 2.625 1.125-.85.375-1.58.742-2.625 1.125-7.252 2.662-18.854 5.38-33.313 7.625-28.918 4.49-69.522 7.344-114.344 7.344-44.82 0-85.425-2.855-114.344-7.345-14.46-2.245-26.06-4.963-33.312-7.625-1.05-.386-1.77-.748-2.625-1.125.853-.376 1.577-.74 2.625-1.125 7.252-2.662 18.853-5.35 33.313-7.594 28.918-4.49 69.522-7.343 114.343-7.343zm-197.25 71.874H86.25c8.057 57.878 28.23 108.83 56.188 146.25-6.974 5.74-13.407 11.968-19.188 18.688-38.648-46.456-59.042-104.647-64.344-164.938zm367.188 0h27C447.51 171.82 425.336 228.34 388.03 275a158.506 158.506 0 0 0-17.842-16.97c27.81-37.38 47.873-88.175 55.906-145.842z"]};
window.endIcon = function (n, cls, fill) {
  var p = (window.ENDICONS || {})[n];
  if (!p) return '';
  var f = fill || 'currentColor';
  var s = '<svg viewBox="0 0 512 512" aria-hidden="true" focusable="false"' + (cls ? ' class="' + cls + '"' : '') + '>';
  for (var i = 0; i < p.length; i++) s += '<path fill="' + f + '" d="' + p[i] + '"/>';
  return s + '</svg>';
};

;
/* Home-screen icons: drawn for this project (see CREDITS.txt).
   24x24 stroke paths, colour comes from `color`. */
window.HM_ICONS = {
  "arrow-up": {v:"0 0 24 24", d:"<path d=\"M12 20V5M6 11l6-6 6 6\"/>"},
  "bell": {v:"0 0 24 24", d:"<path d=\"M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM9 21h6\"/>"},
  "calendar": {v:"0 0 24 24", d:"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 3v4M17 3v4M3 10h18M7 14h3M14 14h3M7 17h3\"/>"},
  "chevron": {v:"0 0 24 24", d:"<path d=\"m9 5 7 7-7 7\"/>"},
  "chevron-back": {v:"0 0 24 24", d:"<path d=\"m9 5 7 7-7 7\"/>"},
  "clock": {v:"0 0 24 24", d:"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.5 2\"/>"},
  "edit": {v:"0 0 24 24", d:"<path d=\"m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5zM14.5 6l3.5 3.5\"/>"},
  "friends": {v:"0 0 24 24", d:"<path d=\"M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20v-1.2c0-2.6 2.2-4.6 5-4.6h3c2.8 0 5 2 5 4.6V20M16.5 4.9a3.6 3.6 0 0 1 0 6.8M18.4 14.4c2 .6 3.1 2.2 3.1 4.2V20\"/>"},
  "home": {v:"0 0 24 24", d:"<path d=\"M3 10.8 12 3l9 7.8v9.7a.5.5 0 0 1-.5.5h-6v-6h-5v6h-6a.5.5 0 0 1-.5-.5z\"/>"},
  "level": {v:"0 0 24 24", d:"<path d=\"M12 2 21 7v10l-9 5-9-5V7z\"/><path d=\"m12 6 1.8 3.7 4.1.6-3 2.9.7 4.1-3.6-1.9-3.6 1.9.7-4.1-3-2.9 4.1-.6z\"/>"},
  "matches": {v:"0 0 24 24", d:"<path d=\"m5 3 5 5-2 2 3 3-2 2-3-3-2 2-2-2 3-3-2-2zM19 3l-5 5 2 2-3 3 2 2 3-3 2 2 2-2-3-3 2-2zM8 20l8-8 2 2-8 8H8z\"/>"},
  "play": {v:"0 0 24 24", d:"<path d=\"M7 4.8c0-.8.9-1.3 1.6-.9l11 7.1a1.2 1.2 0 0 1 0 2L8.6 20.1c-.7.4-1.6-.1-1.6-.9z\"/>"},
  "plus": {v:"0 0 24 24", d:"<path d=\"M12 5v14M5 12h14\"/>"},
  "profile": {v:"0 0 24 24", d:"<path d=\"M12 11.6a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-3.6 3.4-6.5 7.5-6.5s7.5 2.9 7.5 6.5\"/>"},
  "rook": {v:"0 0 24 24", d:"<path d=\"M6 4h3v2h2V4h2v2h2V4h3v6l-2 2v6h2v2H6v-2h2v-6L6 10z\"/>"},
  "settings": {v:"0 0 24 24", d:"<path d=\"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>"},
  "star": {v:"0 0 24 24", d:"<path d=\"m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z\"/>"},
  "trophy": {v:"0 0 24 24", d:"<path d=\"M8 3.5h8V9a4 4 0 0 1-8 0zM8 5.6H4.6v1.5a3.6 3.6 0 0 0 3.5 3.6M16 5.6h3.4v1.5a3.6 3.6 0 0 1-3.5 3.6M12 13v4.5M8.5 20.5h7\"/>"},
  "crown": {v:"0 0 24 24", d:"<path d=\"M3 17h18M4.5 17 3 8l5 3 4-6 4 6 5-3-1.5 9\"/>"},
  "coin": {v:"0 0 24 24", d:"<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"m12 8.6 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z\"/>"},
  "gem": {v:"0 0 24 24", d:"<path d=\"M6 3h12l3 6-9 12L3 9zM3 9h18M9 3 6 9l6 12M15 3l3 6-6 12\"/>"},
  "medal": {v:"0 0 24 24", d:"<path d=\"M12 3a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M8.5 11 6 21l6-3 6 3-2.5-10\"/>"},
  "lock": {v:"0 0 24 24", d:"<rect x=\"6\" y=\"11\" width=\"12\" height=\"9\" rx=\"1.5\"/><path d=\"M9 11V8a3 3 0 0 1 6 0v3\"/>"},
};
window.HM_ALIAS = {"house-fill": "home","users-fill": "friends","users-three-fill": "friends","user-fill": "profile","bell-fill": "bell","gear-six-fill": "settings","calendar-blank-fill": "calendar","clock-fill": "clock","play-fill": "play","trophy-fill": "trophy","star-fill": "star","chart-bar-fill": "level","pencil-simple-fill": "edit","swords": "matches","game-controller-fill": "matches","caret-right": "chevron","caret-left": "chevron-back","add": "plus"};
window.hmi = function (n) {
  n = window.HM_ALIAS[n] || n;
  var o = window.HM_ICONS[n];
  if (!o) return "";
  var flip = n === "chevron-back" ? ' style="transform:scaleX(-1)"' : "";
  return '<svg viewBox="' + o.v + '" aria-hidden="true" fill="none" stroke="currentColor"' +
    ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + flip + '>' + o.d + '</svg>';
};

;
/* Home-screen artwork: the project's own generated images, optimised to the
   box each one is painted in (see web/a/ and CREDITS.txt). */
(function () {
  var s = document.documentElement.style;
  s.setProperty('--hm-header', 'url("home-header.webp")');
  s.setProperty('--hm-art', 'url("home-hero.webp")');
  s.setProperty('--hm-cup', 'url("home-trophy.webp")');
  window.HM_LOGO = 'home-logo.webp';
})();

;
(function () {
  'use strict';
  const E = window.Chess;
  const $ = function (id) { return document.getElementById(id); };

  /* boot must survive a missing node. one absent id used to throw on addEventListener
     and abort everything wired after it, which is how the home came up with empty
     labels: every lookup below goes through one of these instead of a bare $(). */
  function on(id, ev, fn, opts) { const e = $(id); if (e) e.addEventListener(ev, fn, opts); }
  function txt(id, v) { const e = $(id); if (e) e.textContent = v; }
  function htm(id, v) { const e = $(id); if (e) e.innerHTML = v; }

  const DIFF_MS = { easy: 200, mid: 800, hard: 1600 };
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const PREF_KEY = 'cc_prefs_v1';
  const PROF_KEY = 'cc_profile_v1';

  const S = {
    state: null, startState: null,
    history: [], redo: [],
    selected: -1, legal: [], lastMove: null, anim: null,
    over: false, result: null, endReason: null,
    thinking: false, review: -1, reviewGameId: null, reviewIdx: -1, stash: null, cls: null, anProg: 0,
    premoveOn: true, premoveQ: [], premoveSel: -1,
    net: null,
    local: false, autoFlip: false, winner: null,
    flipped: false, playerColor: 'w',
    lang: 'ar', sound: true, haptics: true, coords: true,
    view: 'home', music: false, musicVol: 0.35,
    diff: 'mid', clockMin: 0, clockInc: 0, pieceSet: 'classic',
    clock: { on: false, base: 600, w: 600, b: 600, last: 0, timer: null },
    lowWarned: {},
    statDone: false,
    profile: { name: '', country: 'eg', bio: '', avatar: 'piece:n', games: 0, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, since: 0, rating: 500,
      ach: { mates: 0, castles: 0, promos: 0, clean: 0, fast: 0 } }
  };

  /* ---------------- i18n ---------------- */
  function t(k) { return (I18N[S.lang] && I18N[S.lang][k]) || (I18N.ar[k] || k); }
  function sideLabel(c) { return c === 'b' ? t('black') : t('white'); }
  /* pass and play: two humans on one device, so the side to move is always
     the one allowed to touch the board */
  /* pass and play on one device was removed: a game is against the computer
     or online, nothing else */
  function isLocal() { return false; }
  function mySide() { return isLocal() ? S.state.turn : S.playerColor; }
  function applyLang() {
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    if ($('brandText')) $('brandText').textContent = t('brand');
    txt('langBtn', S.lang === 'ar' ? 'EN' : 'ع');
    txt('histTitle', t('moveHistory'));
    if (S.view === 'profile') renderProfile();
    if ($('moreTitle')) $('moreTitle').textContent = t('moreTitle');
    if ($('moreDangerLbl')) $('moreDangerLbl').textContent = t('dangerZone');
    if ($('moreClose')) $('moreClose').innerHTML = icon('close');
    toolLabels();
    txt('reviewText', t('reviewing'));
    txt('liveBtn', t('backToLive'));
    if ($('revPrev')) {
      $('revPrev').textContent = S.lang === 'ar' ? '›' : '‹';
      $('revNext').textContent = S.lang === 'ar' ? '‹' : '›';
    }
    if ($('homeView')) {
      if ($('authView')) paintAuth();
      applyGate();
      if ($('homeMark')) $('homeMark').src = (window.HM_LOGO || LOGO_SRC);
      if ($('brandMark')) $('brandMark').src = (window.HM_LOGO || LOGO_SRC);
      try { Home.refresh(); } catch (e) {}
    }
  }

  /* ---------------- views ---------------- */
  function setMore(on, fromNav) {
    const s = $('moreSheet'), b = $('moreBtn');
    if (!s) return;
    const was = s.classList.contains('show');
    /* the sheet is a level of its own: back closes it before anything else */
    if (!fromNav) {
      if (on && !was) Nav.push(function () { setMore(false, true); });
      else if (!on && was) Nav.drop();
    }
    s.classList.toggle('show', !!on);
    s.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (b) {
      b.classList.toggle('on', !!on);
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    }
  }
  function toolLabels() {
    [['undoBtn', 'undo', 'undo'], ['redoBtn', 'redo', 'redo'], ['flipBtn', 'flip', 'flipShort'], ['moreBtn', 'more', 'more']]
      .forEach(function (x) {
        const el = $(x[0]);
        if (el) el.innerHTML = icon(x[1]) + '<span class="tlbl">' + t(x[2]) + '</span>';
      });
    [['newBtn', 'newgame', 'newShort'], ['drawBtn', 'draw', S.local ? 'drawAgree' : 'offerDraw'], ['settingsBtn', 'settings', 'setShort'], ['resignBtn', 'resign', 'resign']]
      .forEach(function (x) {
        const el = $(x[0]);
        if (el) el.innerHTML = '<span class="mico">' + icon(x[1]) + '</span><span class="tlbl">' + t(x[2]) + '</span>';
      });
    chatPaintBadge();
  }

  /* ---------------- system back: one screen at a time ----------------
     every sheet, and every screen away from home, owns one history entry, so the
     phone's back button closes the top sheet or returns home and only leaves the
     app when home is all that is left. */
  const Nav = (function () {
    const stack = [];
    let busy = false, quiet = 0, dropPending = false;
    function add(fn, replace) {
      stack.push(fn);
      try {
        if (replace) history.replaceState({ lc: stack.length }, '');
        else history.pushState({ lc: stack.length }, '');
      } catch (e) {}
    }
    function push(fn) {
      /* a sheet that closes and a screen that opens in the same tap share one entry */
      if (dropPending) { dropPending = false; add(fn, true); return; }
      /* never push while a back traversal is still landing */
      if (quiet > 0) { setTimeout(function () { push(fn); }, 60); return; }
      add(fn, false);
    }
    function replaceTop(fn) { if (stack.length) stack[stack.length - 1] = fn; else push(fn); }
    /* the screen closed on its own (✕, «تم», a button): give its history entry back,
       one tick later so a screen opening in the same turn can reuse it instead */
    function drop() {
      if (busy || !stack.length) return;
      stack.pop();
      dropPending = true;
      setTimeout(function () {
        if (!dropPending) return;
        dropPending = false;
        quiet++;
        try { history.back(); } catch (e) { quiet--; }
      }, 0);
    }
    window.addEventListener('popstate', function () {
      if (quiet) { quiet--; return; }
      const fn = stack.pop();
      if (!fn) return;
      busy = true;
      try { fn(); } catch (e) {} finally { busy = false; }
    });
    /* pop one level without touching history: used when the entry is already gone
       (the wrapper consumed the back itself) or when history and the stack disagree */
    function back() {
      const fn = stack.pop();
      if (!fn) return false;
      busy = true;
      try { fn(); } catch (e) {} finally { busy = false; }
      return true;
    }
    return { push: push, replaceTop: replaceTop, drop: drop, back: back,
             depth: function () { return stack.length; } };
  })();

  function showView(v) {
    const prevView = S.view;
    S.view = v;
    setMore(false);
    const home = $('homeView'), game = $('gameView'), auth = $('authView'), prof = $('profileView'), chat = $('chatView'), ach = $('achView'), frd = $('friendsView'), chz = $('chalView');
    if (!home || !game) return;
    home.classList.toggle('active', v === 'home');
    game.classList.toggle('active', v === 'game');
    if (auth) auth.classList.toggle('active', v === 'auth');
    if (prof) prof.classList.toggle('active', v === 'profile');
    if (chat) chat.classList.toggle('active', v === 'chat');
    if (ach) ach.classList.toggle('active', v === 'ach');
    if (frd) frd.classList.toggle('active', v === 'friends');
    if (chz) chz.classList.toggle('active', v === 'chal');
    if (v === 'profile') renderProfile();
    if (v === 'ach') renderAchPage();
    if (v === 'friends') renderFriends();
    if (v === 'chal') renderChalPage();
    if (v !== 'chal') { clearInterval(chzTimer); chzTimer = null; }
    const liveView = v === 'game' ? game
      : (v === 'auth' && auth ? auth : (v === 'profile' && prof ? prof
        : (v === 'ach' && ach ? ach : (v === 'friends' && frd ? frd : (v === 'chal' && chz ? chz : home)))));
    liveView.classList.remove('v-in');
    void liveView.offsetWidth;
    liveView.classList.add('v-in');
    $('homeBtn').classList.toggle('hidden', v !== 'game');
    document.body.classList.toggle('chrome-off', v !== 'home');
    const brand = document.querySelector('.brand');
    if (brand) brand.classList.toggle('hidden', v === 'home' || v === 'profile' || v === 'friends' || v === 'chal');
    if (v === 'game') {
      Music.pause();
      FX.stop();
      render();
      if (S.clock.on && !S.over) startClock();
    } else {
      stopClock();
      refreshHome();
      Music.play();
      /* no floating particles on the profile page */
      if (v === 'profile' || v === 'friends' || v === 'chal') FX.stop(); else FX.start();
    }
    /* leaving a screen opens the next one; back returns to the screen it came from */
    if (v !== prevView) {
      if (v === 'home') Nav.drop();
      else {
        const back = prevView || 'home';
        Nav.push(function () {
          if (back === 'chat') { S.view = 'game'; openChat(); }
          else showView(back);
        });
      }
    }
  }

  function refreshHome() {
    applyGate();
    /* coming back from a game must show the new numbers, not the ones from boot */
    try { Home.refresh(); } catch (e) {}
  }

  /* ---------------- prefs ---------------- */
  /* the chosen piece set is a global the drawing code reads, so a piece can be
     swapped in anywhere (board, theme chips, avatars) without threading state */
  function applyPieceSet() {
    window.PIECE_SET_ID = S.pieceSet || 'classic';
    if (S.pieceSet && S.pieceSet !== 'classic' && typeof pieceSetDefs === 'function') pieceSetDefs();
  }
  function setPieceSet(id) {
    S.pieceSet = (typeof PIECE_SETS !== 'undefined' && PIECE_SETS.ids.indexOf(id) >= 0) ? id : 'classic';
    applyPieceSet();
    savePrefs();
    /* pieces already on the board keep their own element, so repaint them in place */
    if (typeof pieceNodes !== 'undefined' && pieceNodes) {
      pieceNodes.forEach(function (n) {
        if (!n || !n.el || !n.ch) return;
        n.el.innerHTML = pieceMarkup(n.ch.toLowerCase(), n.ch === n.ch.toUpperCase() ? 'w' : 'b');
      });
    }
  }
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
      if (p.lang === 'ar' || p.lang === 'en') S.lang = p.lang;
      if (typeof p.sound === 'boolean') S.sound = p.sound;
      if (typeof p.haptics === 'boolean') S.haptics = p.haptics;
      if (typeof p.coords === 'boolean') S.coords = p.coords;
      if (typeof p.premove === 'boolean') S.premoveOn = p.premove;
      if (typeof p.music === 'boolean') S.music = p.music;
      if (typeof p.musicVol === 'number') S.musicVol = p.musicVol;
      if (p.diff) S.diff = p.diff;
      if (typeof p.clockMin === 'number') S.clockMin = p.clockMin;
      if (typeof p.clockInc === 'number') S.clockInc = p.clockInc;
      if (p.ng && typeof p.ng === 'object') S.ngSaved = p.ng;
      if (typeof p.pieceSet === 'string' && ((typeof PIECE_SETS !== 'undefined' && PIECE_SETS.ids.indexOf(p.pieceSet) >= 0) || p.pieceSet === 'classic')) S.pieceSet = p.pieceSet;
    } catch (e) {}
    SoundSystem.setEnabled(S.sound);
    applyPieceSet();
  }
  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({
        lang: S.lang, sound: S.sound, haptics: S.haptics, coords: S.coords, premove: S.premoveOn,
        music: S.music, musicVol: S.musicVol, diff: S.diff, clockMin: S.clockMin, clockInc: S.clockInc,
        ng: S.ngSaved || null, pieceSet: S.pieceSet
      }));
    } catch (e) {}
  }

  /* ---------------- helpers ---------------- */
  const files = 'abcdefgh';
  function sqName(i) { return files[i % 8] + (8 - Math.floor(i / 8)); }
  function cellSize() { return $('board').clientWidth / 8; }
  function viewPos(i) {
    return S.flipped ? { r: 7 - Math.floor(i / 8), c: 7 - (i % 8) } : { r: Math.floor(i / 8), c: i % 8 };
  }
  function sqFromRC(r, c) { return S.flipped ? (7 - r) * 8 + (7 - c) : r * 8 + c; }
  function livePos() { return S.review >= 0 ? (S.review === 0 ? S.startState : S.history[S.review - 1].stateAfter) : S.state; }

  /* ---------------- board ---------------- */
  let builtFlipped = null;
  let lastCheckKey = '';
  let aiToken = 0;
  let pieceNodes = [];   // { el, sq, ch } — the pieces on the board layer
  function buildBoard() {
    const board = $('board');
    board.innerHTML = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const i = sqFromRC(r, c);
        const d = document.createElement('div');
        d.className = 'sq ' + (((Math.floor(i / 8) + (i % 8)) % 2 === 1) ? 'd' : 'l');
        d.dataset.sq = i;
        board.appendChild(d);
      }
    }
    const wrap = $('wrap');
    wrap.querySelectorAll('.gut').forEach(function (n) { n.remove(); });
    const gf = document.createElement('div'); gf.className = 'gut files';
    const gr = document.createElement('div'); gr.className = 'gut ranks';
    const fOrder = S.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const rOrder = S.flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    fOrder.forEach(function (c) { const s = document.createElement('span'); s.textContent = files[c]; gf.appendChild(s); });
    rOrder.forEach(function (v) { const s = document.createElement('span'); s.textContent = String(v); gr.appendChild(s); });
    wrap.appendChild(gf); wrap.appendChild(gr);
    const layer = document.createElement('div');
    layer.className = 'pcs';
    layer.id = 'pcs';
    board.appendChild(layer);
    pieceNodes = [];
    builtFlipped = S.flipped;
  }

  function render() {
    if (builtFlipped !== S.flipped) buildBoard();
    const pos = livePos();
    const board = $('board');
    const cells = board.children;
    const cs = cellSize();
    let lmFrom = -1, lmTo = -1;
    if (S.review > 0 && S.history[S.review - 1]) {
      lmFrom = S.history[S.review - 1].move.from; lmTo = S.history[S.review - 1].move.to;
    } else if (S.lastMove && S.review < 0) {
      lmFrom = S.lastMove.from; lmTo = S.lastMove.to;
    }
    for (let k = 0; k < cells.length; k++) {
      const el = cells[k];
      const i = Number(el.dataset.sq);
      el.classList.toggle('lm', i === lmFrom || i === lmTo);
    }
    renderPieces(pos);
    S.anim = null; S.ghost = null;
    drawOverlay(pos);
    renderPlayers();
    renderStatus();
    paintPremove();
    renderHistory();
    renderToolbar();
    renderReviewBar();
  }

  /* ---- pieces: their own layer, so a move glides instead of jumping ----
     A piece keeps its element while it moves; only the transform changes,
     and CSS animates it. Everything else (capture, undo, review, resync)
     falls out of the same matching. */
  function pct(n) { return (n * 100) + '%'; }

  function placeNode(n) {
    const v = viewPos(n.sq);
    n.el.dataset.sq = n.sq;
    n.el.style.transform = 'translate(' + pct(v.c) + ',' + pct(v.r) + ')';
  }

  function newNode(ch, sq) {
    const el = document.createElement('div');
    el.className = 'pc';
    const color = ch === ch.toUpperCase() ? 'w' : 'b';
    el.innerHTML = pieceMarkup(ch.toLowerCase(), color);
    const n = { el: el, sq: sq, ch: ch, dying: false };
    el._node = n;
    placeNode(n);
    const layer = $('pcs');
    if (layer) layer.appendChild(el);
    return n;
  }

  function killNode(n) {
    n.dying = true;
    const el = n.el;
    if (!el || !el.parentNode) return;
    el.classList.add('ghost');
    setTimeout(function () { if (n.dying && el.parentNode) el.remove(); }, 260);
  }

  function reviveNode(n) {
    if (!n.dying) return;
    n.dying = false;
    if (n.el) n.el.classList.remove('ghost');
  }

  function renderPieces(pos) {
    if (!$('pcs')) return;
    const taken = {};
    const free = [];
    pieceNodes.forEach(function (n) {
      if (n.dying) { free.push(n); return; }
      if (pos.board[n.sq] === n.ch && !taken[n.sq]) taken[n.sq] = n;
      else free.push(n);
    });
    const need = [];
    for (let i = 0; i < 64; i++) if (pos.board[i] && !taken[i]) need.push(i);
    need.forEach(function (sq) {
      const ch = pos.board[sq];
      let best = -1, bestD = 1e9;
      for (let k = 0; k < free.length; k++) {
        const n = free[k];
        if (n.ch !== ch) continue;
        const d = Math.abs((n.sq % 8) - (sq % 8)) + Math.abs(Math.floor(n.sq / 8) - Math.floor(sq / 8));
        if (d < bestD) { bestD = d; best = k; }
      }
      if (best >= 0) {
        const n = free.splice(best, 1)[0];
        reviveNode(n);
        n.sq = sq;
        placeNode(n);
        taken[sq] = n;
      } else {
        taken[sq] = newNode(ch, sq);
      }
    });
    free.forEach(function (n) { killNode(n); });
    pieceNodes = [];
    for (const k in taken) pieceNodes.push(taken[k]);
  }

  /* the other player's name, from the match the server handed us */
  /* the opponent's display name: the name the match row carries, and if the
     row has none (an older row, or a player who never set a username) their
     profile, then their id. Never a bare "your friend". */
  const oppNames = {};
  function oppId() {
    const m = (typeof Match !== 'undefined') ? Match.current() : null;
    if (!m) return null;
    let u = null;
    try { u = Cloud.uid(); } catch (e) { u = null; }
    if (!u) return null;
    return (m.white === u) ? m.black : (m.black === u ? m.white : null);
  }
  function idTag(id) { return id ? '#' + String(id).slice(0, 6) : ''; }
  function opponentName() {
    const m = (typeof Match !== 'undefined') ? Match.current() : null;
    if (!m) return '';
    let u = null;
    try { u = Cloud.uid(); } catch (e) { u = null; }
    const nm = (m.white === u) ? m.black_name : m.white_name;
    const raw = String(nm || '').trim();
    if (raw) return raw;
    const id = oppId();
    if (!id) return '';
    if (oppNames[id] === undefined) {
      oppNames[id] = '';
      try {
        Cloud.profilesByIds([id]).then(function (ps) {
          const p = (ps || [])[0];
          oppNames[id] = String((p && (p.username || p.public_id)) || idTag(id));
          try { render(); } catch (e) {}
        }).catch(function () { oppNames[id] = idTag(id); });
      } catch (e) { oppNames[id] = idTag(id); }
      return idTag(id);
    }
    return oppNames[id] || idTag(id);
  }

  function uciSq(uci) {
    if (!uci || uci.length < 2) return -1;
    const f = 'abcdefgh'.indexOf(uci[0]), r = 8 - Number(uci[1]);
    if (f < 0 || !(r >= 0 && r < 8)) return -1;
    return r * 8 + f;
  }
  function drawOverlay(pos) {
    const ov = $('ov');
    ov.innerHTML = '';
    const cs = cellSize();
    function put(cls, i, extra) {
      const v = viewPos(i);
      const d = document.createElement('div');
      const par = ((Math.floor(i / 8) + (i % 8)) % 2 === 1) ? 'd' : 'l';
      d.className = cls + (extra ? ' ' + extra : '') + ' ' + par;
      d.style.left = (v.c * cs) + 'px'; d.style.top = (v.r * cs) + 'px';
      d.style.width = cs + 'px'; d.style.height = cs + 'px';
      ov.appendChild(d);
      return d;
    }
    if (S.selected >= 0) put('ring', S.selected);
    if (S.premoveSel >= 0) put('ring', S.premoveSel);
    if (S.premoveQ && S.premoveQ.length) {
      for (let pk = 0; pk < S.premoveQ.length; pk++) {
        put('premove', S.premoveQ[pk].from);
        put('premove', S.premoveQ[pk].to, 'to');
      }
    }
    if (S.legal.length) {
      S.legal.forEach(function (m) {
        const isCap = !!pos.board[m.to] || m.ep;
        const d = put('target', m.to, isCap ? 'cap' : '');
        const i = document.createElement('i');
        d.appendChild(i);
      });
    }
    if (E.inCheck(pos, pos.turn)) {
      let k = -1;
      for (let i = 0; i < 64; i++) if (pos.board[i] === (pos.turn === 'w' ? 'K' : 'k')) k = i;
      if (k >= 0) {
        const key = k + ':' + S.history.length;
        put('check', k, key !== lastCheckKey ? 'pulse' : '');
        lastCheckKey = key;
      }
    } else { lastCheckKey = ''; }
    if (S.review > 0 && S.cls && S.history[S.review - 1]) {
      const k = S.review - 1;
      const c = S.cls[k];
      if (c) {
        const v = viewPos(S.history[k].move.to);
        const b = document.createElement('div');
        b.className = 'clsmark ' + c;
        b.style.left = (v.c * cs + cs - 17) + 'px';
        b.style.top = (v.r * cs - 2) + 'px';
        b.textContent = clsGlyph(c);
        ov.appendChild(b);
      }
    }
  }

  /* ---------------- players / clocks ---------------- */
  function capturedBy(color) {
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const cur = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    S.state.board.forEach(function (p) {
      if (!p) return;
      const c = p === p.toUpperCase() ? 'w' : 'b';
      if (c === color) cur[p.toLowerCase()]++;
    });
    const out = [];
    Object.keys(start).forEach(function (k) {
      const missing = Math.max(0, start[k] - (cur[k] || 0));
      for (let i = 0; i < missing; i++) out.push(k);
    });
    return out;
  }
  function materialAdvantage() {
    let w = 0, b = 0;
    S.state.board.forEach(function (p) {
      if (!p) return;
      const v = VAL[p.toLowerCase()] || 0;
      if (p === p.toUpperCase()) w += v; else b += v;
    });
    return w - b;
  }
  function renderPlayers() {
    const topColor = S.playerColor === 'w' ? 'b' : 'w';
    const bottomColor = S.playerColor;
    const local = isLocal();
    document.body.classList.toggle('localgame', local);

    $('avTop').className = 'avatar ' + topColor;
    if (local) {
      $('avTop').innerHTML = '<span class="av-piece">' + pieceMarkup('k', topColor) + '</span>';
      $('avTop').title = sideLabel(topColor);
    } else if (S.net) {
      const oppLetter = Array.from((opponentName() || '').trim())[0] || '';
      $('avTop').textContent = oppLetter ? oppLetter.toUpperCase() : (S.lang === 'ar' ? 'ص' : 'F');
      $('avTop').title = opponentName() || t('onFriend');
    } else {
      /* the computer is a piece from the set in play, in the colour that stands out
         on the avatar, instead of a letter */
      $('avTop').innerHTML = '<span class="av-piece">' + pieceMarkup('k', topColor === 'b' ? 'w' : 'b') + '</span>';
      $('avTop').title = t('computer');
    }
    if (local) {
      $('avBottom').className = 'avatar ' + bottomColor;
      $('avBottom').innerHTML = '<span class="av-piece">' + pieceMarkup('k', bottomColor) + '</span>';
      $('avBottom').title = sideLabel(bottomColor);
    } else {
      $('avBottom').className = 'avatar ' + bottomColor + ' av-user';
      $('avBottom').innerHTML = avatarInner();
      $('avBottom').title = S.profile.name || t('you');
    }
    $('nameTop').textContent = local ? sideLabel(topColor) : (S.net ? (opponentName() || t('onFriend')) : t('computer'));
    /* the difficulty lives in a small chip next to the name, not in the avatar */
    const lvlTop = $('lvlTop');
    if (lvlTop) {
      const showLvl = !local && !S.net;
      lvlTop.textContent = showLvl ? ngDiffText(S.diff) : '';
      lvlTop.hidden = !showLvl;
    }
    $('nameBottom').textContent = local ? sideLabel(bottomColor) : (S.profile.name || t('you'));

    const adv = materialAdvantage();
    function caps(color, el) {
      const victim = color === 'w' ? 'b' : 'w';
      const list = capturedBy(victim);
      let html = list.map(function (k) { return '<i class="cpi">' + pieceMarkup(k, victim) + '</i>'; }).join('');
      const diff = color === 'w' ? adv : -adv;
      if (diff > 0) html += '<span class="adv">+' + diff + '</span>';
      el.innerHTML = html;
      el.classList.toggle('vb', victim === 'b');
    }
    caps(topColor, $('capTop'));
    caps(bottomColor, $('capBottom'));

    const active = S.over ? null : S.state.turn;
    $('playerTop').classList.toggle('active', active === topColor);
    $('playerBottom').classList.toggle('active', active === bottomColor);
    $('clockTop').classList.toggle('hidden', !S.clock.on);
    $('clockBottom').classList.toggle('hidden', !S.clock.on);
    renderClocks();
  }
  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function renderClocks() {
    if (!S.clock.on) return;
    const topColor = S.playerColor === 'w' ? 'b' : 'w';
    const bottomColor = S.playerColor;
    const ct = $('clockTop'), cb = $('clockBottom');
    ct.textContent = fmt(S.clock[topColor]);
    cb.textContent = fmt(S.clock[bottomColor]);
    const active = S.over ? null : S.state.turn;
    ct.className = 'clock on' + (active === topColor ? ' active' : '') + (S.clock[topColor] <= 20 ? ' low' : '');
    cb.className = 'clock on' + (active === bottomColor ? ' active' : '') + (S.clock[bottomColor] <= 20 ? ' low' : '');
  }

  /* which ply carries the biggest swing: marked in the review bar, never the entry point */
  function swingPly(g, an, color) {
    if (!an || !an.losses || !an.losses.length || !g) return 0;
    const me = color === 'w' ? 0 : 1;
    let worst = -1, at = -1;
    for (let k = me; k < an.losses.length; k += 2) {
      if ((an.cls && an.cls[k]) === 'book') continue;
      if (an.losses[k] > worst) { worst = an.losses[k]; at = k; }
    }
    return (at < 0 || worst < 60) ? 0 : at + 1;
  }

  /* ---------------- status ---------------- */
  function renderStatus() {
    const el = $('statusText');
    if (S.review >= 0 && S.reviewGameId) {
      const g = games[S.reviewIdx];
      const an = g && g.analysis;
      if (an) {
        const my = S.playerColor === 'w' ? an.accW : an.accB;
        const op = S.playerColor === 'w' ? an.accB : an.accW;
        /* a side that never moved has no accuracy to show; 0% would be a claim, not a fact */
        /* the player's own accuracy already sits in the strip above, so this line
           carries the other side only - one number, said once */
        const accParts = [];
        if (typeof op === 'number') accParts.push(t('computer') + ' <b>' + op + '%</b>');
        const accLine = accParts.join(' · ');
        /* he does not want the «أكبر تحوّل» sentence on the analysis screen.
           The accuracy line stays, and the biggest swing is still marked on its
           own ply in the review bar. */
        el.classList.remove('acc-stack');
        el.innerHTML = accLine ? '<span class="acc">' + accLine + '</span>' : '';
      } else if (SF.loading) {
        el.classList.remove('acc-stack');
        el.innerHTML = '<span class="acc">' + t('sfLoading') + '</span>';
      } else {
        el.classList.remove('acc-stack');
        el.innerHTML = '<span class="acc">' + t('analyzing') + ' <b id="anPct2">' +
          Math.round((S.anProg || 0) * 100) + '%</b></span>';
      }
      return;
    }
    el.classList.remove('acc-stack');
    if (S.over) {
      el.innerHTML = '<strong>' + endText() + '</strong>';
      return;
    }
    if (S.net && S.net.playing && !(typeof Match !== 'undefined' && Match.current())) { el.textContent = t('onReconnecting'); return; }
    if (S.thinking) { el.textContent = t('thinking'); return; }
    if (S.review >= 0) {
      el.textContent = (S.lang === 'ar' ? 'النقلة ' + S.review + ' من ' + S.history.length : 'Move ' + S.review + ' of ' + S.history.length);
      return;
    }
    const side = S.state.turn === 'w' ? t('white') : t('black');
    let txt = (S.lang === 'ar' ? 'دور ' : side + ' ' + t('whiteToMoveBy'));
    if (S.lang === 'ar') txt = t('turnWhite').replace('الأبيض', side);
    const st = judgeNow();
    if (st.check) txt += ' — ' + t('check');
    if (isLocal()) txt = '<span class="side-dot ' + S.state.turn + '"></span>' + txt;
    let opChip = '';
    const opNow = openingName(S.history.map(function (h) { return h.san; }));
    if (opNow) opChip = ' <span class="opchip">' + esc(S.lang === 'en' ? opNow.en : opNow.ar) + '</span>';
    el.innerHTML = (st.check ? '<span class="danger">' : '') + txt + (st.check ? '</span>' : '') + opChip;
  }
  function reasonText() {
    if (S.endReason === 'checkmate') return t('checkmate');
    if (S.endReason === 'time') return t('onClock');
    if (S.endReason === 'resign') return t('resign');
    if (S.endReason === 'stalemate') return t('byStalemate');
    if (S.endReason === 'agreement') return t('byAgreement');
    if (S.endReason === 'threefold') return t('byThreefold');
    if (S.endReason === 'fivefold') return t('byFivefold');
    if (S.endReason === 'fifty') return t('fifty');
    if (S.endReason === 'seventyfive') return t('bySeventyFive');
    if (S.endReason === 'material') return t('byMaterial');
    if (S.endReason === 'leave') return t('byLeave');
    return '';
  }
  /* the line under the emblem: the real reason the game ended, told from the
     player's side (a mate against you reads differently from a mate you gave) */
  function endSubLabel() {
    const r = S.endReason, res = S.result;
    if (r === 'checkmate') return res === 'lose' ? t('subMateYou') : t('subMateWin');
    if (r === 'time') return res === 'win' ? t('winByTime') : (res === 'lose' ? t('loseByTime') : t('onClock'));
    if (r === 'resign') return res === 'lose' ? t('youResigned') : (S.net ? t('onResigned') : t('computerResigned'));
    if (r === 'leave') return res === 'win' ? t('byLeave') : t('onBye');
    if (r === 'stalemate') return t('byStalemate');
    if (r === 'agreement') return t('byAgreement');
    if (r === 'threefold') return t('subThreefold');
    if (r === 'fivefold') return t('subFivefold');
    if (r === 'fifty') return t('subFifty');
    if (r === 'seventyfive') return t('subSeventyFive');
    if (r === 'material') return t('subMaterial');
    return endText();
  }
  function endText() {
    if (!S.result) return t('gameOver');
    if (isLocal()) {
      if (S.result === 'draw') return t('drawResult') + (reasonText() ? ' — ' + reasonText() : '');
      return S.winner ? sideLabel(S.winner) + ' ' + t('wonWord') : t('gameOver');
    }
    if (S.endReason === 'resign') return S.result === 'lose' ? t('youResigned') : (S.net ? t('onResigned') : t('computerResigned'));
    if (S.endReason === 'leave') return S.result === 'win' ? t('byLeave') : t('onBye');
    if (S.endReason === 'time') return S.result === 'win' ? t('winByTime') : t('loseByTime');
    if (S.result === 'draw') return reasonText() || (S.endReason === 'stalemate' ? t('stalemate') : t('drawResult'));
    if (S.result === 'win') return t('youWin');
    if (S.net) return (opponentName() || t('onFriend')) + ' ' + t('wonWord');
    return t('youLose');
  }

  /* ---------------- SAN ---------------- */
  function toSAN(move, pos) {
    pos = pos || S.state;
    const p = pos.board[move.from];
    const lower = p.toLowerCase();
    const target = pos.board[move.to];
    const isCap = !!target || move.ep;
    if (move.castle) return move.castle === 'k' ? 'O-O' : 'O-O-O';
    const to = sqName(move.to);
    let s = '';
    if (lower !== 'p') {
      s += lower.toUpperCase();
      const others = E.legalMoves(pos).filter(function (m) {
        if (m.from === move.from || m.to !== move.to) return false;
        const q = pos.board[m.from];
        return q && q.toLowerCase() === lower && (q === q.toUpperCase()) === (p === p.toUpperCase());
      });
      if (others.length) {
        const sameFile = others.some(function (o) { return o.from % 8 === move.from % 8; });
        const sameRank = others.some(function (o) { return Math.floor(o.from / 8) === Math.floor(move.from / 8); });
        if (!sameFile) s += files[move.from % 8];
        else if (!sameRank) s += String(8 - Math.floor(move.from / 8));
        else s += files[move.from % 8] + String(8 - Math.floor(move.from / 8));
      }
    } else if (isCap) s += files[move.from % 8];
    if (isCap) s += 'x';
    s += to;
    if (move.promotion) s += '=' + move.promotion.toUpperCase();
    const after = E.applyMove(pos, move);
    const st = E.status(after);
    if (st.over && st.reason === 'checkmate') s += '#';
    else if (st.check) s += '+';
    return s;
  }

  /* ---------------- game flow ---------------- */
  function pgnDate(ts) {
    const d = new Date(ts || Date.now());
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate());
  }
  function levelWord(diff) {
    return diff === 'easy' ? t('easy') : diff === 'hard' ? t('hard') : t('medium');
  }
  function pgnOf(g) {
    const me = (S.profile && S.profile.name) ? S.profile.name : t('you');
    const cpu = t('computer') + ' (' + levelWord(g.diff) + ')';
    const white = g.color === 'b' ? cpu : me;
    const black = g.color === 'b' ? me : cpu;
    const res = g.result === 'win' ? (g.color === 'b' ? '0-1' : '1-0')
      : g.result === 'lose' ? (g.color === 'b' ? '1-0' : '0-1') : '1/2-1/2';
    let body = '', line = '';
    for (let i = 0; i < g.plies.length; i++) {
      const tok = (i % 2 === 0 ? ((i / 2) + 1) + '. ' : '') + g.plies[i].san + ' ';
      if ((line + tok).length > 74) { body += line.replace(/\s+$/, '') + '\n'; line = ''; }
      line += tok;
    }
    body += line + res;
    return '[Event "Legend Chess"]\n[Site "Local"]\n[Date "' + pgnDate(g.ts) + '"]\n[Round "-"]\n' +
      '[White "' + white + '"]\n[Black "' + black + '"]\n[Result "' + res + '"]\n' +
      (g.clockMin ? '[TimeControl "' + (g.clockMin * 60) + '"]\n' : '') +
      '[Termination "' + (g.endReason || 'normal') + '"]\n\n' + body.replace(/\s+$/, '') + '\n';
  }
  function showPgn() {
    const g = games[S.reviewIdx];
    if (!g) return;
    const txt = pgnOf(g);
    openModal(t('pgnTitle'),
      '<textarea class="pgnbox" id="pgnBox" readonly dir="ltr" spellcheck="false"></textarea>' +
      '',
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
      '<button class="btn primary" id="pgnCopy" type="button">' + t('copy') + '</button>',
      function (root) {
        root.querySelector('#pgnBox').value = txt;
        root.querySelector('#pgnCopy').addEventListener('click', function () {
          const box = root.querySelector('#pgnBox');
          let ok = false;
          try { box.focus(); box.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
          if (!ok && navigator.clipboard) {
            navigator.clipboard.writeText(txt).then(function () { toast(t('copied')); }, function () {});
            return;
          }
          toast(ok ? t('copied') : t('copy'));
        });
      });
  }
  document.addEventListener('click', function (e) {
    const b = e.target && e.target.closest ? e.target.closest('#pgnBtn') : null;
    if (b) showPgn();
  });

  function newGame(opts) {
    S.reviewGameId = null; S.stash = null; S.cls = null; S.reviewIdx = -1;
    document.querySelector('.app').classList.remove('review');
    opts = opts || {};
    clearLive();
    S.pz = opts.pzData || null;
    endOrigin = opts.pzData ? 'chal' : 'game';
    S.local = !!opts.local;
    /* local and computer games have nothing to talk to: no socket, no polling */
    if (S.local) S.net = null;
    if (!S.net && typeof Match !== 'undefined') { try { Match.stopPolling(); Match.stopRealtime(); } catch (e) {} }
    S.autoFlip = S.local ? !!opts.autoFlip : false;
    document.body.classList.toggle('localgame', S.local);
    const startFen = opts.fen || E.START;
    const startPos = E.parseFen(startFen);
    /* a retry starts from a mid-game position: the human takes the side to move */
    const color = S.local ? 'w' : (opts.color || (startPos.turn === 'b' ? 'b' : 'w'));
    S.playerColor = color;
    S.diff = opts.diff || S.diff;
    S.clockMin = (opts.clockMin === undefined) ? S.clockMin : opts.clockMin;
    S.clockInc = (opts.clockInc === undefined) ? (S.clockInc || 0) : opts.clockInc;
    S.state = startPos;
    S.startState = E.parseFen(startFen);
    S.history = []; S.redo = [];
    /* opening of the day: the line is played into the history before the game starts */
    if (opts.preload && opts.preload.length) {
      for (let pi = 0; pi < opts.preload.length; pi++) {
        const want = opts.preload[pi];
        const legal = E.legalMoves(S.state);
        for (let lk = 0; lk < legal.length; lk++) {
          if (toSAN(legal[lk], S.state) !== want) continue;
          const after = E.applyMove(S.state, legal[lk]);
          S.history.push({ move: legal[lk], san: want, stateAfter: after, byAI: false });
          S.state = after;
          S.lastMove = { from: legal[lk].from, to: legal[lk].to };
          break;
        }
      }
    }
    S.selected = -1; S.legal = []; S.lastMove = null; S.anim = null;
    S.over = false; S.result = null; S.endReason = null; S.thinking = false;
    S.review = -1; S.lowWarned = {}; S.statDone = false; S.recorded = false; S.t0 = Date.now(); chatReset();
    achReset();
    S.premoveQ = []; S.premoveSel = -1;
    S.winner = null;
    S.flipped = color === 'b';
    S.clock.on = S.clockMin > 0;
    S.clock.base = S.clockMin * 60;
    S.clock.w = S.clock.base; S.clock.b = S.clock.base;
    S.clock.last = Date.now();
    stopClock();
    if (S.clock.on) startClock();
    savePrefs();
    S.started = true;
    /* the game is live from here: the bell rings as the clock starts */
    SoundSystem.fire('start');
    aiToken++;
    SF.token++; sfCancel();
    hideEnd();
    showView('game');
    toolLabels();
    render();
    if (!isLocal() && !S.net && S.state.turn !== S.playerColor) aiTurn();
  }

  /* one judge for local and online play: matchcore adds the rules the bare
     engine does not have (threefold, dead positions, 75-move). */
  const MC = (typeof MatchCore !== 'undefined') ? MatchCore : null;
  function judgeNow() {
    if (!MC) return E.status(S.state);
    const keys = [MC.posKey(S.startState || E.parseFen(E.START))];
    for (let i = 0; i < S.history.length; i++) keys.push(MC.posKey(S.history[i].stateAfter));
    return MC.judge(S.state, keys);
  }

  function isCapture(pos, move) { return !!pos.board[move.to] || !!move.ep; }

  function playMoveSounds(move, before, st) {
    const piece = before.board[move.from];
    const type = piece.toLowerCase();
    if (isCapture(before, move)) SoundSystem.fire('capture.' + type);
    else SoundSystem.fire('move.' + type);
    if (move.castle) setTimeout(function () { SoundSystem.fire('castle'); }, 90);
    if (move.promotion) setTimeout(function () { SoundSystem.fire('promotion'); }, 140);
    if (st.over && st.reason === 'checkmate') setTimeout(function () { SoundSystem.fire('checkmate'); }, 200);
    else if (st.check) setTimeout(function () { SoundSystem.fire('check'); }, 120);
    if (st.over && st.reason === 'checkmate') {
      const wr = $('wrap');
      if (wr) {
        wr.classList.remove('mateflash'); void wr.offsetWidth; wr.classList.add('mateflash');
        setTimeout(function () { wr.classList.remove('mateflash'); }, 950);
      }
    }
    if (S.haptics && navigator.vibrate) { try { navigator.vibrate(isCapture(before, move) ? [12, 20, 12] : 10); } catch (e) {} }
  }

  function moveUci(m) { return sqName(m.from) + sqName(m.to) + (m.promotion || ''); }

  function applyMove(move, byAI, remote) {
    /* online: the board moves at once and the server confirms it in the
       background. A rejected move comes back through onSync and the board
       is rebuilt from the server's own copy. */
    const optimistic = !!(S.net && S.net.playing && !remote && !S.net.replay);
    const before = S.state;
    const san = toSAN(move, before);
    S.state = E.applyMove(before, move);
    /* increment: the side that just moved collects its bonus before the other one starts */
    if (S.clock.on && S.clockInc > 0) S.clock[before.turn] += S.clockInc;
    S.history.push({ move: move, san: san, stateAfter: S.state, byAI: !!byAI });
    if (S.pz && !byAI && before.turn === S.playerColor) S.pz.moves++;
    S.redo.length = 0;
    S.lastMove = { from: move.from, to: move.to };
    S.anim = { from: move.from, to: move.to };
    S.ghost = null;
    if (before.board[move.to]) {
      const cp = before.board[move.to];
      S.ghost = { sq: move.to, type: cp.toLowerCase(), color: cp === cp.toUpperCase() ? 'w' : 'b' };
    } else if (move.ep) {
      const mv = before.board[move.from];
      const white = mv === mv.toUpperCase();
      S.ghost = { sq: white ? move.to + 8 : move.to - 8, type: 'p', color: white ? 'b' : 'w' };
    }
    S.selected = -1; S.legal = [];
    const st = judgeNow();
    achTrack(before, move, st);
    if (!(S.net && S.net.replay)) playMoveSounds(move, before, st);
    render();
    if (S.net && S.net.playing) S.net.moves.push(moveUci(move));
    saveLive();
    if (st.over && !(S.net && S.net.playing)) { finishGame(st); return; }
    if (optimistic) {
      Online.submitMove(move);
      if (S.premoveQ.length && S.state.turn === mySide()) { runPremove(); return; }
      return;
    }
    if (S.net && S.net.playing) {
      if (S.premoveQ.length && S.state.turn === mySide()) { runPremove(); return; }
      return;
    }
    if (isLocal()) {
      /* pass and play: hand the board over. Optionally turn it so the player
         to move always sits at the bottom */
      if (S.autoFlip) {
        S.flipped = S.state.turn === 'b';
        S.playerColor = S.state.turn;
        render();
      }
      return;
    }
    if (S.premoveQ.length && S.state.turn === mySide()) { runPremove(); return; }
    if (!S.net && S.state.turn !== S.playerColor) aiTurn();
  }

  /* the judge names the winning side in words ('white'/'black'); the rest of the
     app thinks in 'w'/'b'. Normalise once, here, so a mate the player delivers
     reads as a win and one the computer delivers reads as a loss. */
  function winSide(r) { return r === 'white' ? 'w' : (r === 'black' ? 'b' : r); }
  /* every ending goes through here: mate, resign, claim, agreement. One write,
     one place, so the profile numbers and the achievements stay in step. A game
     the player walks out of is cancelled, not finished, and never lands here. */
  function recordFinish() {
    if (S.statDone) return;
    S.statDone = true;
    clearLive();
    if (isLocal()) return;
    /* a challenge is a world of its own: it never moves the normal play numbers,
       the normal achievements or the log. It only writes its own ledger. */
    if (S.pz) {
      if (S.result === 'win') chzWin(Date.now());
      pzFinish();
      return;
    }
    bumpStats();
    recordGame();
    pzFinish();
  }

  function finishGame(st) {
    S.over = true;
    clearPremove();
    if (st && st.result) {
      if (st.result === 'draw') { S.result = 'draw'; S.winner = null; S.endReason = st.reason; }
      else {
        const ws = winSide(st.result);
        S.winner = ws;
        S.result = isLocal() ? 'win' : (ws === S.playerColor ? 'win' : 'lose');
        S.endReason = st.reason;
      }
      /* a pass and play match belongs to neither profile: no stats, no log entry */
      recordFinish();
    }
    stopClock();
    render();
    const delay = 260;
    setTimeout(function () {
      if (S.result === 'win') SoundSystem.fire('win');
      else if (S.result === 'lose') SoundSystem.fire('lose');
      else SoundSystem.fire('draw');
    }, delay);
    setTimeout(showGameOver, 420);
  }

  /* how long the computer "thinks": 2s floor, 5s ceiling, longer on busier positions */
  function thinkDelay(pos, res) {
    const legal = E.legalMoves(pos).length;
    const depth = (res && res.depth) ? res.depth : 3;
    const pieces = pos.board.filter(function (p) { return !!p; }).length;
    let score = 0;
    score += Math.min(1, legal / 38) * 0.4;
    score += Math.min(1, depth / 5) * 0.3;
    if (res && res.move) {
      if (pos.board[res.move.to] || res.move.ep) score += 0.16;
      if (res.move.promotion) score += 0.08;
    }
    if (pieces <= 12) score += 0.12;
    if (S.history.length < 6) score *= 0.55;
    score = Math.max(0, Math.min(1, score));
    const level = S.diff === 'hard' ? 1 : (S.diff === 'easy' ? 0.35 : 0.7);
    const span = 2800 * (0.55 + 0.45 * level);
    const ms = 2000 + score * span + (Math.random() * 400 - 200);
    return Math.max(2000, Math.min(5000, Math.round(ms)));
  }

  /* difficulty levels map onto Stockfish's own Skill Level */
  const DIFF_SF = {
    easy: { skill: 0, depth: 3, ms: 250 },
    mid: { skill: 9, depth: 8, ms: 650 },
    hard: { skill: 20, depth: 12, ms: 1200 }
  };

  function uciToMove(pos, uci) {
    if (!uci || uci.length < 4) return null;
    const files = 'abcdefgh';
    const from = (8 - Number(uci[1])) * 8 + files.indexOf(uci[0]);
    const to = (8 - Number(uci[3])) * 8 + files.indexOf(uci[2]);
    if (from < 0 || to < 0) return null;
    const legal = E.legalMoves(pos).filter(function (m) { return m.from === from && m.to === to; });
    if (!legal.length) return null;
    const promo = uci.length > 4 ? uci[4] : '';
    if (promo) {
      const q = legal.filter(function (m) { return m.promotion === promo; })[0];
      if (q) return q;
    }
    return legal.filter(function (m) { return !m.promotion; })[0] || legal[0];
  }

  /* the computer: real Stockfish, hand-rolled search only if it cannot load */
  function aiTurn() {
    if (S.over) return;
    const token = ++aiToken;
    S.thinking = true;
    renderStatus();
    const started = Date.now();
    const pos = S.state;
    const lv = DIFF_SF[S.diff] || DIFF_SF.mid;
    setTimeout(function () {
      if (token !== aiToken || S.over) return;
      sfBoot(function (ok) {
        if (token !== aiToken || S.over) return;
        if (!ok) { aiFallback(pos, token, started); return; }
        let settled = false;
        const settle = function (info, bm) {
          if (settled) return;
          settled = true;
          const mv = uciToMove(pos, ((bm || '').split(' ')[1]) || '');
          if (!mv) { aiFallback(pos, token, started); return; }
          const wait = Math.max(0, thinkDelay(pos, { move: mv, depth: lv.depth }) - (Date.now() - started));
          setTimeout(function () {
            if (token !== aiToken || S.over) return;
            S.thinking = false;
            applyMove(mv, true);
          }, wait);
        };
        const wd = setTimeout(function () {
          if (SF.cur && SF.cur.cb === settle) SF.cur = null;
          SF.searching = false;
          SF.eng = null; SF.ready = false; SF.loading = false; SF.failed = false;
          settle('', '');
        }, 12000);
        sfCancel();
        setTimeout(function () {
          if (token !== aiToken || S.over) return;
          SF.stream = '';
          SF.cur = { info: '', until: 'bestmove', cb: settle };
          SF.searching = true;
          sfSend('setoption name Skill Level value ' + lv.skill);
          sfSend('position fen ' + fenOf(pos));
          sfSend('go depth ' + lv.depth + ' movetime ' + lv.ms);
        }, 90);
      });
    }, 180);
  }

  function aiFallback(pos, token, started) {
    let res = null;
    try { res = E.think(pos, DIFF_MS[S.diff] || 800); } catch (e) { res = null; }
    if (token !== aiToken || S.over) return;
    const wait = Math.max(0, thinkDelay(pos, res) - (Date.now() - started));
    setTimeout(function () {
      if (token !== aiToken || S.over) return;
      S.thinking = false;
      if (res && res.move) applyMove(res.move, true);
      else { render(); const st = judgeNow(); if (st.over) finishGame(st); }
    }, wait);
  }

  /* ---------------- clocks ---------------- */
  function startClock() {
    stopClock();
    S.clock.last = Date.now();
    S.clock.timer = setInterval(tick, 200);
  }
  function stopClock() {
    if (S.clock.timer) { clearInterval(S.clock.timer); S.clock.timer = null; }
  }
  function tick() {
    if (!S.clock.on || S.over || S.review >= 0) { S.clock.last = Date.now(); return; }
    const now = Date.now();
    const dt = (now - S.clock.last) / 1000;
    S.clock.last = now;
    const side = S.state.turn;
    S.clock[side] = Math.max(0, S.clock[side] - dt);
    if (S.clock[side] <= 20 && !S.lowWarned[side]) {
      S.lowWarned[side] = true;
      SoundSystem.fire('lowtime');
      if (S.haptics && navigator.vibrate) { try { navigator.vibrate([20, 40, 20]); } catch (e) {} }
    }
    renderClocks();
    if (S.clock[side] <= 0) flag(side);
  }
  function flag(side) {
    if (S.over) return;
    if (S.net && S.net.playing) {
      stopClock();
      try { Match.sync().catch(function () {}); } catch (e) {}
      return;
    }
    S.over = true;
    S.winner = side === 'w' ? 'b' : 'w';
    S.result = isLocal() ? 'win' : (side === S.playerColor ? 'lose' : 'win');
    S.endReason = 'time';
    stopClock();
    render();
    if (!isLocal()) recordGame();
    setTimeout(function () { SoundSystem.fire(S.result === 'win' ? 'win' : 'lose'); }, 200);
    setTimeout(showGameOver, 400);
  }

  /* ---------------- history ---------------- */
  function renderHistory() {
    const body = $('histBody');
    const cnt = $('histCount');
    if (cnt) cnt.textContent = S.history.length ? String(Math.ceil(S.history.length / 2)) : '';
    if (!S.history.length) {
      body.innerHTML = '<div class="hist-empty">' + t('noMoves') + '</div>';
      return;
    }
    let html = '';
    for (let i = 0; i < S.history.length; i += 2) {
      const n = (i / 2) + 1;
      const w = S.history[i], b = S.history[i + 1];
      const wSel = S.review === i + 1 ? ' sel' : '';
      const bSel = S.review === i + 2 ? ' sel' : '';
      const wLast = (i === S.history.length - 1 && S.review < 0) ? ' last' : '';
      const bLast = (i + 1 === S.history.length - 1 && S.review < 0) ? ' last' : '';
      const wc = plyClass(i), bc = plyClass(i + 1);
      html += '<div class="hrow"><span class="num">' + n + '.</span>' +
        '<span class="hmove' + wSel + wLast + (wc ? ' c-' + wc : '') + '" data-ply="' + (i + 1) + '">' +
          (wc ? '<i class="hdot ' + wc + '"></i>' : '') + w.san + '</span>' +
        (b ? '<span class="hmove' + bSel + bLast + (bc ? ' c-' + bc : '') + '" data-ply="' + (i + 2) + '">' +
          (bc ? '<i class="hdot ' + bc + '"></i>' : '') + b.san + '</span>'
           : '<span class="hmove empty">—</span>') +
        '</div>';
    }
    body.innerHTML = html;
    const last = body.querySelector('.hmove.last');
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
  }

  function enterReview(ply) {
    S.review = Math.max(0, Math.min(S.history.length, ply));
    S.selected = -1; S.legal = [];
    document.querySelector('.app').classList.add('review');
    render();
  }
  function exitReview() {
    if (S.reviewGameId) { closeReview(); return; }
    paintRevStats(null);
    S.review = -1;
    document.querySelector('.app').classList.remove('review');
    render();
  }
  function reviewStep(d) {
    const max = S.history.length;
    const cur = S.review < 0 ? max : S.review;
    enterReview(Math.max(0, Math.min(max, cur + d)));
  }
  function plyClass(k) {
    if (!S.cls || k < 0 || k >= S.cls.length) return '';
    return S.cls[k] || '';
  }
  function renderReviewBar() {
    const txt = $('reviewText');
    if (!txt) return;
    const exit = $('liveBtn');
    if (exit) exit.textContent = S.reviewGameId ? t('backToLog') : t('backToLive');
    const pg = $('pgnBtn');
    if (pg) pg.style.display = S.reviewGameId ? '' : 'none';
    const p = S.review, max = S.history.length;
    const prev = $('revPrev'), next = $('revNext');
    if (prev) prev.disabled = p <= 0;
    if (next) next.disabled = p >= max;
    if (p < 0) { txt.textContent = t('reviewing'); return; }
    const k = p - 1;
    const mv = k >= 0 ? S.history[k] : null;
    const c = plyClass(k);
    let html = '<span class="rply">' + p + '/' + max + '</span>';
    if (mv) html += '<span class="rsan">' + esc(mv.san) + '</span>';
    if (c) html += '<span class="rcls ' + c + '">' + clsGlyph(c) + ' ' + clsLabel(c) + '</span>';
    if (S.reviewGameId) {
      const gs = games[S.reviewIdx];
      /* swingPly returns 0 when the game has no swing at all, and ply 0 is the
         starting position: without the > 0 guard the gold chip lands there */
      if (gs && swingPly(gs, gs.analysis, S.playerColor) > 0 &&
          p === swingPly(gs, gs.analysis, S.playerColor)) {
        html += '<span class="rswing">' + t('biggestMistakeMark') + '</span>';
      }
    }
    const sans = S.history.map(function (h) { return h.san; });
    const op = openingName(sans);
    if (op && p <= op.len) html += '<span class="ropen">' + esc(S.lang === 'en' ? op.en : op.ar) + '</span>';
    txt.innerHTML = html;
  }

  /* open a saved game on the board, with the engine annotating every move */
  function askDelete(i) {
    const g = games[i];
    if (!g) return;
    openModal(t('delGame'),
      '<div class="del-body">' + fmtDate(g.ts) + ' · ' + resultWord(g.result) + ' · ' + g.moves + ' ' + t('movesCount') + '</div>',
      '<button class="btn primary" id="delNo" type="button">' + t('cancel') + '</button>' +
      '<button class="btn danger" id="delYes" type="button">' + t('delGame') + '</button>',
      function (root) {
        root.querySelector('#delNo').addEventListener('click', function () { closeModal(); setTimeout(showGames, 120); });
        root.querySelector('#delYes').addEventListener('click', function () {
          games.splice(i, 1); saveGames(); closeModal(); toast(t('cleared'));
          setTimeout(showGames, 140);
        });
      });
  }

  /* the review screen carries the game's numbers: accuracy, moves, blunders, time */
  function paintRevStats(g) {
    const el = $('revStats');
    if (!el) return;
    if (!g) { el.hidden = true; return; }
    const an = g.analysis || {};
    const mine = (g.plies || []).filter(function (p, i) {
      return (i % 2 === 0) === (g.color === 'w');
    }).length;
    const accN = g.color === 'w' ? an.accW : an.accB;
    const acc = (typeof accN === 'number') ? accN + '%' : '—';
    const bl = an.cls ? an.cls.filter(function (c, i) {
      return c === 'blunder' && (i % 2 === 0) === (g.color === 'w');
    }).length : '—';
    const secs = g.secs || 0;
    const dur = secs ? (Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2)) : '—';
    el.innerHTML = '<span class="rs"><b>' + acc + '</b><i>' + t('accuracy') + '</i></span>' +
      '<span class="rs"><b>' + mine + '</b><i>' + t('endStatMoves') + '</i></span>' +
      '<span class="rs"><b>' + bl + '</b><i>' + t('endStatBlunders') + '</i></span>' +
      '<span class="rs"><b>' + dur + '</b><i>' + t('endStatTime') + '</i></span>';
    el.hidden = false;
  }

  function openSavedGame(i) {
    const g = games[i];
    if (!g) return;
    const posList = buildPositions(g.plies);
    if (posList.length < 2) { toast(t('gamesEmpty')); return; }
    if (!S.reviewGameId) {
      S.stash = {
        history: S.history, redo: S.redo, state: S.state, startState: S.startState,
        over: S.over, result: S.result, endReason: S.endReason, lastMove: S.lastMove,
        playerColor: S.playerColor, diff: S.diff, clockMin: S.clockMin,
        recorded: S.recorded, started: S.started, flipped: S.flipped, t0: S.t0,
        clock: { on: S.clock.on, base: S.clock.base, w: S.clock.w, b: S.clock.b }
      };
    }
    stopClock();
    hideEnd();
    const hist = [];
    for (let k = 0; k < g.plies.length && k + 1 < posList.length; k++) {
      hist.push({ move: { from: g.plies[k].f, to: g.plies[k].t }, san: g.plies[k].san, stateAfter: posList[k + 1] });
    }
    S.reviewGameId = g.id;
    S.reviewIdx = i;
    clearPremove();
    S.history = hist;
    S.redo = [];
    S.startState = posList[0];
    S.state = posList[hist.length];
    S.playerColor = g.color === 'b' ? 'b' : 'w';
    S.diff = g.diff || 'mid';
    S.clockMin = g.clockMin || 0;
    S.clock = { on: false, base: 600, w: 600, b: 600, last: 0, timer: null };
    S.over = true; S.result = g.result; S.endReason = g.reason;
    S.recorded = true; S.started = true;
    S.flipped = (g.color === 'b');
    S.lastMove = null;
    S.cls = (g.analysis && g.analysis.cls) ? g.analysis.cls : null;
    S.anProg = 0;
    S.selected = -1; S.legal = [];
    closeModal();
    showView('game');
    document.getElementById('history').classList.add('open');
    /* start the analysis at the beginning of the game, not at the biggest swing */
    enterReview(0);
    paintRevStats(g);
    ensureAnalysis(i, function () { render(); paintRevStats(games[i]); });
  }

  function closeReview() {
    paintRevStats(null);
    const st = S.stash;
    S.stash = null;
    S.reviewGameId = null; S.reviewIdx = -1; S.cls = null; S.review = -1; S.anProg = 0;
    document.querySelector('.app').classList.remove('review');
    if (st) {
      S.history = st.history; S.redo = st.redo; S.state = st.state; S.startState = st.startState;
      S.over = st.over; S.result = st.result; S.endReason = st.endReason; S.lastMove = st.lastMove;
      S.playerColor = st.playerColor; S.diff = st.diff; S.clockMin = st.clockMin;
      S.recorded = st.recorded; S.started = st.started; S.flipped = st.flipped; S.t0 = st.t0;
      S.clock = { on: st.clock.on, base: st.clock.base, w: st.clock.w, b: st.clock.b, last: 0, timer: null };
    }
    render();
    showGames();
  }

  function ensureAnalysis(i, done) {
    const g = games[i];
    if (!g) { if (done) done(); return; }
    if (S.anFor === g.id && S.anRunning) { if (done) done(); return; }
    S.anFor = g.id; S.anRunning = true;
    if (g.analysis && g.analysis.cls) {
      if (S.reviewGameId === g.id) { S.cls = g.analysis.cls; }
      if (done) done();
      return;
    }
    S.cls = null; S.anProg = 0;
    runAnalysis(g, function (p) {
      S.anProg = p;
      const el = document.getElementById('anPct2');
      if (el) el.textContent = Math.round(p * 100) + '%';
    }, function (vals, posList) {
      S.anRunning = false;
      g.analysis = computeAnalysis(g, vals, posList);
      saveGames();
      if (S.reviewGameId === g.id) { S.cls = g.analysis.cls; render(); }
      if (done) done();
    });
  }

  /* ---------------- toolbar ---------------- */
  function renderToolbar() {
    const ro = !!S.reviewGameId;
    $('undoBtn').disabled = ro || !!S.net || !S.history.length || S.thinking;
    $('redoBtn').disabled = ro || !!S.net || !S.redo.length || S.thinking;
    $('drawBtn').disabled = ro || S.over || S.thinking;
    $('resignBtn').disabled = ro || S.over || S.thinking;
    $('flipBtn').disabled = false;
    chatPaintBadge();
  }
  function undo() {
    if (S.reviewGameId) return;
    if (S.net) return;                 /* never rewrite a live online match */

    if (S.thinking || !S.history.length) return;
    if (S.review >= 0) exitReview();
    let n = 1;
    if (!isLocal() && S.history.length >= 2 && S.state.turn === S.playerColor) n = 2;
    for (let i = 0; i < n && S.history.length; i++) S.redo.push(S.history.pop());
    S.state = S.history.length ? S.history[S.history.length - 1].stateAfter : E.parseFen(E.START);
    S.over = false; S.result = null; S.endReason = null;
    S.lastMove = S.history.length ? { from: S.history[S.history.length - 1].move.from, to: S.history[S.history.length - 1].move.to } : null;
    S.selected = -1; S.legal = [];
    closeModal();
    render();
  }
  function redo() {
    if (S.reviewGameId) return;
    if (S.net) return;                 /* never rewrite a live online match */

    if (S.thinking || !S.redo.length) return;
    const h = S.redo.pop();
    S.state = h.stateAfter;
    S.history.push(h);
    S.lastMove = { from: h.move.from, to: h.move.to };
    S.selected = -1; S.legal = [];
    const st = judgeNow();
    render();
    if (st.over) finishGame(st);
  }

  /* ---------------- chat ---------------- */
  const CHAT = { msgs: [], unread: 0, open: false, last: 0, lastRecv: 0 };
  const CHAT_EMOJI = ['\u{1F44F}', '\u{1F525}', '\u{1F605}', '\u{1F914}', '\u{1F451}', '\u{1F602}'];

  /* chat exists against the computer and against a friend online;
     two players on one device have nothing to say to each other */
  function chatOn() { return !isLocal() && !S.reviewGameId; }
  function chatLive() { return !!(S.net && typeof Match !== 'undefined' && Match.chatReady && Match.chatReady()); }
  function chatReset() { CHAT.msgs = []; CHAT.unread = 0; CHAT.last = 0; CHAT.lastRecv = 0; chatPaintBadge(); }

  function chatPaintBadge() {
    const b = $('chatBtn');
    if (!b) return;
    const n = CHAT.unread;
    b.innerHTML = icon('chat') + '<span class="tlbl">' + t('chatShort') + '</span>' +
      (n ? '<b class="cdot">' + (n > 9 ? '9+' : n) + '</b>' : '');
    b.disabled = !chatOn();
    b.classList.toggle('off', !!S.net && !chatLive());
  }

  /* one check = sent, two = the other side has it on screen. Nothing is
     stored, so the id rides with the message and comes back in a read event. */
  function chatAdd(m) {
    const id = m.id || ('m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    CHAT.msgs.push({ id: id, mine: !!m.mine, ai: !!m.ai, read: false, text: String(m.text == null ? '' : m.text).slice(0, 140) });
    if (CHAT.msgs.length > 60) CHAT.msgs.shift();
    if (S.view === 'chat') {
      chatPaintList();
      if (!m.mine) chatMarkRead([id]);
    } else if (!m.mine && !m.ai) {
      CHAT.unread++; chatPaintBadge();
    }
    return id;
  }

  function chatTick(m) {
    if (!m.mine || !S.net) return '';
    return '<i class="tick' + (m.read ? ' rd' : '') + '">' + (m.read ? '\u2713\u2713' : '\u2713') + '</i>';
  }

  function chatPaintList() {
    const box = $('chatList');
    if (!box) return;
    if (!CHAT.msgs.length) {
      box.innerHTML = '<div class="cempty"></div>';
      box.firstChild.textContent = t('chatEmpty');
      return;
    }
    box.innerHTML = '<div class="clist-in">' + CHAT.msgs.map(function (m) {
      /* the computer's picture is a chess piece, never a face */
      const cav = m.ai ? '<span class="cav" aria-hidden="true">' + pieceMarkup('k', 'w') + '</span>' : '';
      return '<div class="cmsg' + (m.mine ? ' me' : '') + (m.ai ? ' ai' : '') + '">' + cav +
        '<span class="cbub"><span class="ctxt"></span>' + chatTick(m) + '</span></div>';
    }).join('') + '</div>';
    const txts = box.querySelectorAll('.ctxt');
    CHAT.msgs.forEach(function (m, i) { if (txts[i]) txts[i].textContent = m.text; });
    box.scrollTop = box.scrollHeight;
  }

  function chatStatPaint() {
    const el = $('chatStat');
    if (!el) return;
    if (!S.net) { el.textContent = t('chatAiNote'); el.className = 'cstat ai'; return; }
    const live = chatLive();
    el.textContent = live ? t('chatLiveNote') : t('chatOffline');
    el.className = 'cstat' + (live ? '' : ' off');
  }

  /* the computer's lines. Many per kind, and a line never comes back until its
     whole pool has been used, so two games do not read the same. The board's
     state also colours the answer: a king that is a piece down does not brag. */
  const AI_LINES = {
    ar: {
      greet: [
        'أهلًا 👑 خد راحتك، اللوحة مستنياك.',
        'نورت. يلا نشوف هتعمل إيه النهاردة ♟️',
        'أهلًا بيك. أنا قاعد مكاني ومش هتحرك 😌',
        'يا هلا. القطع جاهزة والوقت بيجري ⏳',
        'أهلًا. أنا مش بحب الكلام الكثير، بس اتفضل ✨'
      ],
      nice: [
        'نقلة كويسة، بس متحمسش 😏',
        'شفتها. اللوحة لسه مفتوحة 👀',
        'تمام، كده بتنطق ♟️',
        'مش وحشة. بس أنا لسه صاحي 😌',
        'إيه الشطارة دي؟ 😄 كمّل بنفس الروح.',
        'نقلة محترمة. بس المات لسه بعيد 👑',
        'عجباني. بس متنساش إن أنا بارد 😎',
        'كويس. خد بالك من الناحية التانية 👀',
        'دي نقلة حد شاطر. خلينا نشوف اللي بعدها 👀',
        'ماشي، سجلتها 📝 كمّل.'
      ],
      gg: [
        'العفو. الكلام بعد المات أحلى 👑',
        'شكرًا ليك. بس أنا مش بوزع مجاملات ♟️',
        'ولا يهمك. ركز على اللوحة ♟️',
        'تمام. شكرًا على الأدب، بس أنا مش هتراجع 😅',
        'الله يكرمك. المباراة لسه فيها كلام ♟️'
      ],
      wait: [
        'مستني. الساعة بتتحرك ⏳',
        'خد وقتك، أنا مش مستعجل 😌',
        'براحتك. أنا مش هزهق 😌',
        'الوقت بتاعك، بس الحساب عندي ⏱️',
        'ماشي. بس متطولش، أنا بفقد صبري ♟️'
      ],
      luck: [
        'الحظ مش بيلعب. أنا بلعب 😏',
        'بالتوفيق، هتحتاجه فعلاً 🍀',
        'شكرًا. بس التوفيق مش هينفعك في الإندجيم 😏',
        'يوفقك، بس النقلات هي اللي بتحكم ♟️',
        'ربنا معاك. أنا معايا اللوحة 😌'
      ],
      bad: [
        'غلطة، وأنا شفتها 👀',
        'دي هتتكلفك غالي 💸',
        'أوه. القطعة دي كانت غالية 😬',
        'شكرًا على الهدية 🎁',
        'لا تعليق. أنا هاخد النقلة دي 😌',
        'غلطة صغيرة، بس كفاية عليّا 😌',
        'معلش، بتحصل. بس أنا مش هسامح فيها 😏'
      ],
      generic: [
        'اتكلم بالشطرنج. الكلام مش بينقذ الملك 👑',
        'ركز على اللوحة 👀',
        'أنا بسمعك، بس النقلات هي اللي بتحكم ♟️',
        'كلام حلو. اللوحة بتقول حاجة تانية ♟️',
        'قول اللي تحبه، أنا مشغول بالبورد 😌',
        'سيبك من الكلام وخد النقلة ♟️',
        'ماشي يا عم، بس الملك مش هيتحرك لوحده 👑',
        'الكلام مجاني. المات مش مجاني 😏',
        'أنا قاعد أسمع، بس عيني على الإيڤال 👀',
        'حاضر. نكمل كلام بعد ما تلعب حاجة ✨'
      ],
      ahead: [
        'الموقف معايا. بتلعب على أمل 😌',
        'خد بالك، أنا مش بحب أطول في المباراة ⏱️',
        'الأرقام في صالحي. مش محتاج أستعجل ⏱️',
        'لو عايز تعادل قولي، أنا سامعك 😏',
        'أنا ماسك اللوحة من نصها. بص حواليك 👑'
      ],
      behind: [
        'ماشي، كسبت دي. بس المباراة لسه طويلة ♟️',
        'استنى، أنا لسه بصحصح 😤',
        'إيه الشطارة دي؟ أنا هظبط الدنيا 😤',
        'مش هسيبها كده. خد بالك ⚔️',
        'أنا متأخر، مش خسران 😌',
        'كمل كده وشوف آخرتها 👀'
      ],
      emoji: [
        'الإيموجي مش هينقذ الملك 👑',
        '😂 ماشي، أنا فاهم.',
        'إيموجي حلو. النقلة أحلى ♟️',
        '👀 أنا شايفك.',
        '😌 تمام، كمّل.',
        '🔥 حماس زيادة عن اللزوم 😄'
      ]
    },
    en: {
      greet: [
        'Welcome 👑 take your time, the board is waiting.',
        'Hey. Let us see what you have today ♟️',
        'Hello. I am sitting still and I am not moving 😌',
        'Hi there. Pieces are set and the clock is running ⏳',
        'Welcome. I am not big on talking, but go ahead ✨'
      ],
      nice: [
        'A fair move. Do not get excited 😏',
        'I saw it. The board is still open 👀',
        'Good, that one had a point ♟️',
        'Not bad. I am still awake though 😌',
        'Where did that come from? 😄 Keep it up.',
        'A respectable move. Mate is still far 👑',
        'I like it. Remember I am the patient one 😎',
        'Fine. Watch the other side of the board 👀',
        'That is a strong player move. Show me the next one 👀',
        'Noted 📝 carry on.'
      ],
      gg: [
        'A game worth playing. Finish it 👑',
        'Talk is better after mate ♟️',
        'No problem. Keep your eyes on the board ♟️',
        'Thanks. I am still not going easy 😅',
        'Appreciated. This game is not over ♟️'
      ],
      wait: [
        'I am waiting. The clock is not ⏳',
        'Take your time. I am not in a hurry 😌',
        'Go ahead. I do not get bored 😌',
        'Your time, my count ⏱️',
        'Fine, but do not take all day ♟️'
      ],
      luck: [
        'Luck does not play. I do 😏',
        'Good luck. You will need it 🍀',
        'Thanks, but luck does not win endgames 😏',
        'All the best. The moves decide ♟️',
        'May the best king win. Mine is closer 😌'
      ],
      bad: [
        'A mistake, and I saw it 👀',
        'That will cost you 💸',
        'Ouch. That piece was expensive 😬',
        'Thank you for the gift 🎁',
        'No comment. I will take the move 😌',
        'A small slip. Enough for me 😌',
        'It happens. I am not forgiving it though 😏'
      ],
      generic: [
        'Speak chess. Words do not save a king 👑',
        'Keep your eyes on the board 👀',
        'I hear you. The moves decide ♟️',
        'Nice words. The board says otherwise ♟️',
        'Say what you like, I am busy with the position 😌',
        'Less talk, take the move ♟️',
        'Sure. Your king will not move by itself 👑',
        'Talk is free. Mate is not 😏',
        'I am listening. My eyes are on the eval 👀',
        'Fine. We can talk after you play something ✨'
      ],
      ahead: [
        'The position is mine. You are playing on hope 😌',
        'Careful, I do not like long games ⏱️',
        'The numbers are on my side. No need to rush ⏱️',
        'If you want a draw, just say it 😏',
        'I hold the middle of this board. Look around 👑'
      ],
      behind: [
        'Fine, you won that one. The game is long ♟️',
        'Wait. I am still waking up 😤',
        'Where did that come from? I will fix it 😤',
        'I am not leaving it like this ⚔️',
        'I am behind, not beaten 😌',
        'Keep going and see how it ends 👀'
      ],
      emoji: [
        'An emoji will not save the king 👑',
        '😂 fair enough.',
        'Nice emoji. A nice move is better ♟️',
        '👀 I see you.',
        '😌 alright, go on.',
        '🔥 a bit too excited 😄'
      ]
    }
  };

  const CHAT_SEEN_KEY = 'cc_chatseen_v1';
  let chatSeen = null;
  function chatSeenList() {
    if (chatSeen) return chatSeen;
    try { chatSeen = JSON.parse(localStorage.getItem(CHAT_SEEN_KEY) || '[]') || []; } catch (e) { chatSeen = []; }
    if (!Array.isArray(chatSeen)) chatSeen = [];
    return chatSeen;
  }
  /* picks a line the computer has not used yet; only when a whole pool is spent
     does it start over, so a short session never hears the same thing twice */
  function aiPick(pool) {
    const seen = chatSeenList();
    const fresh = pool.filter(function (l) { return seen.indexOf(l) < 0; });
    const use = fresh.length ? fresh : pool;
    const line = use[Math.floor(Math.random() * use.length)];
    seen.push(line);
    while (seen.length > 160) seen.shift();
    try { localStorage.setItem(CHAT_SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
    return line;
  }
  function aiMoodKey() {
    /* material from the computer's side of the board */
    const adv = materialAdvantage() * (S.playerColor === 'w' ? -1 : 1);
    if (adv >= 3) return 'ahead';
    if (adv <= -3) return 'behind';
    return '';
  }
  function aiReply(text) {
    const s = String(text || '').toLowerCase();
    const L = AI_LINES[S.lang === 'en' ? 'en' : 'ar'];
    let k = 'generic';
    if (/^(سلام|السلام|هاي|اهلا|أهلا|ازيك|إزيك|hi|hello|hey|salam)/.test(s)) k = 'greet';
    else if (/شكرا|شكراً|thanks|thank/.test(s)) k = 'gg';
    else if (/استنى|استنيني|لحظة|ثانية|wait|sec/.test(s)) k = 'wait';
    else if (/بالتوفيق|luck/.test(s)) k = 'luck';
    else if (/غلط|اسف|آسف|sorry|bad|oops/.test(s)) k = 'bad';
    else if (/حلو|جامد|برافو|جميل|عاش|good|nice|great|well/.test(s)) k = 'nice';
    else if (/^[^a-z\u0621-\u064A0-9]{1,6}$/.test(s)) k = 'emoji';
    let pool = L[k];
    const mood = aiMoodKey();
    if (mood && (k === 'generic' || Math.random() < 0.45)) pool = L[mood].concat(k === 'generic' ? [] : L[k]);
    const line = aiPick(pool);
    setTimeout(function () {
      if (S.over) return;
      chatAdd({ mine: false, ai: true, text: line });
    }, 520 + Math.min(1500, line.length * 26));
  }

  function chatDoSend(text) {
    text = String(text == null ? '' : text).trim().slice(0, 140);
    if (!text) return;
    const now = Date.now();
    if (now - CHAT.last < 350) return;
    CHAT.last = now;
    const id = 'm' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    if (S.net) {
      if (!chatLive()) { chatStatPaint(); toast(t('chatOffline')); return; }
      let ok = false;
      try { ok = Match.chatSend({ t: text, id: id, ts: now }); } catch (e) { ok = false; }
      if (!ok) { chatStatPaint(); toast(t('chatOffline')); return; }
    }
    chatAdd({ mine: true, id: id, text: text });
    if (!S.net) aiReply(text);
  }

  function chatMarkRead(ids) {
    if (!ids || !ids.length || !S.net) return;
    try { if (chatLive()) Match.chatSend({ read: ids }); } catch (e) {}
  }

  function chatReceive(p) {
    if (!p) return;
    if (p.read) {
      let hit = false;
      CHAT.msgs.forEach(function (m) {
        if (m.mine && !m.read && p.read.indexOf(m.id) >= 0) { m.read = true; hit = true; }
      });
      if (hit && S.view === 'chat') chatPaintList();
      return;
    }
    const text = String(p.t == null ? '' : p.t).slice(0, 140).trim();
    if (!text) return;
    const now = Date.now();
    if (now - CHAT.lastRecv < 200) return;
    CHAT.lastRecv = now;
    chatAdd({ mine: false, id: typeof p.id === 'string' ? p.id.slice(0, 40) : '', text: text });
  }

  /* the chat is its own page: the board steps aside while you write */
  function openChat() {
    if (!chatOn()) return;
    if (!CHAT.open) Nav.push(closeChatRaw);
    CHAT.open = true; CHAT.unread = 0; chatPaintBadge();
    /* the chat page overlays the live view instead of switching views: showView()
       stops the match clock for anything that is not 'game', and opening chat
       must never freeze a clock */
    CHAT.prev = S.view;
    S.view = 'chat';
    const cv = $('chatView');
    if (cv) cv.classList.add('active');
    document.body.classList.add('chat-open');
    chatMount();
  }
  function closeChat() {
    Nav.drop();
    closeChatRaw();
  }
  function closeChatRaw() {
    CHAT.open = false;
    const cv = $('chatView');
    if (cv) cv.classList.remove('active');
    document.body.classList.remove('chat-open');
    S.view = CHAT.prev || 'game';
    chatPaintBadge();
  }

  function chatMount() {
    if ($('chatEmoji')) $('chatEmoji').innerHTML = CHAT_EMOJI.map(function (e) {
      return '<button type="button" class="cemo" data-e="' + e + '">' + e + '</button>';
    }).join('');
    if ($('chatTtl')) $('chatTtl').textContent = t('chatTitle');
    if ($('chatBack')) $('chatBack').innerHTML = icon('arrow');
    if ($('chatGo')) $('chatGo').textContent = t('chatSend');
    if ($('chatIn')) $('chatIn').setAttribute('placeholder', t('chatHint'));
    chatStatPaint();
    chatPaintList();
    chatMarkRead(CHAT.msgs.filter(function (m) { return !m.mine && !m.ai; }).map(function (m) { return m.id; }));
    chatKeyboardFit();
    if (S.net) {
      clearInterval(CHAT.poll);
      CHAT.poll = setInterval(function () {
        if (S.view !== 'chat') { clearInterval(CHAT.poll); return; }
        chatStatPaint();
      }, 1500);
    }
    setTimeout(function () { try { if ($('chatIn')) $('chatIn').focus(); } catch (e) {} }, 180);
  }

  /* the composer follows the on-screen keyboard instead of hiding behind it */
  function chatKeyboardFit() {
    const page = $('chatPage');
    if (!page) return;
    const vv = window.visualViewport;
    /* the page always fills the viewport (fixed inset:0); when the on-screen
       keyboard shrinks the visual viewport we lift the composer by the gap
       instead of resizing the page to a value vv may report scaled */
    /* only trust the visual viewport at page scale 1: an emulated/zoomed page
       reports a scaled vv.height that is not an on-screen keyboard */
    const scaled = vv && Math.abs((vv.scale || 1) - 1) > 0.02;
    const gap = (vv && !scaled) ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    page.style.height = '';
    page.style.paddingBottom = gap > 40 ? gap + 'px' : '';
    const l = $('chatList');
    if (l) l.scrollTop = l.scrollHeight;
  }

  function chatBind() {
    if ($('chatBack')) on('chatBack', 'click', function () { closeChat(); });
    const go = function () { const i = $('chatIn'); const v = i ? i.value : ''; if (i) i.value = ''; chatDoSend(v); };
    if ($('chatGo')) on('chatGo', 'click', go);
    if ($('chatIn')) on('chatIn', 'keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    if ($('chatEmoji')) on('chatEmoji', 'click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('.cemo') : null;
      if (b) chatDoSend(b.dataset.e);
    });
    if ($('chatEmoT')) on('chatEmoT', 'click', function () {
      const er = $('chatEmoji');
      if (!er) return;
      er.hidden = !er.hidden;
      this.classList.toggle('on', !er.hidden);
      chatKeyboardFit();
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { if (S.view === 'chat') chatKeyboardFit(); });
      window.visualViewport.addEventListener('scroll', function () { if (S.view === 'chat') chatKeyboardFit(); });
    }
  }

  /* ---------------- modal ---------------- */
  function closeModalRaw() {
    if (CHAT.open) { CHAT.open = false; chatPaintBadge(); window.removeEventListener('resize', chatFit); window.removeEventListener('orientationchange', chatFit); }
    const root = $('modalRoot');
    root.classList.remove('show');
    root.innerHTML = '';
  }
  function closeModal() { Nav.drop(); closeModalRaw(); }
  function openModal(title, bodyHtml, footHtml, onMount, opts) {
    const root = $('modalRoot');
    const wasOpen = root.classList.contains('show');
    const headLogo = (opts && opts.logo) ? '<img class="sheet-logo" src="' + (window.HM_LOGO || LOGO_SRC) + '" alt="">' : '';
    root.innerHTML =
      '<div class="scrim" data-close="1"></div>' +
      '<div class="sheet' + ((opts && opts.logo) ? ' has-logo' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="sheet-head">' + headLogo + '<span class="sheet-title">' + title + '</span>' +
        '<button class="sheet-close" data-close="1" type="button">' + icon('close') + '</button></div>' +
        '<div class="sheet-body">' + bodyHtml + '</div>' +
        (footHtml ? '<div class="sheet-foot">' + footHtml + '</div>' : '') +
      '</div>';
    root.classList.add('show');
    root.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });
    if (onMount) onMount(root);
    if (wasOpen) Nav.replaceTop(closeModalRaw); else Nav.push(closeModalRaw);
    return root;
  }

  function segHtml(id, opts, value) {
    return '<div class="seg" id="' + id + '">' + opts.map(function (o) {
      return '<button type="button" data-v="' + o.v + '" class="' + (String(o.v) === String(value) ? 'on' : '') + '">' + o.l + '</button>';
    }).join('') + '</div>';
  }
  function bindSeg(root, id, cb) {
    const el = root.querySelector('#' + id);
    if (!el) return;
    el.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        el.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        cb(b.dataset.v);
      });
    });
  }

  /* ---------------- dialogs ---------------- */
  /* ---------------- profile ---------------- */
  function loadProfile() {
    try {
      const raw = JSON.parse(localStorage.getItem(PROF_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        ['name','country','bio','avatar'].forEach(function (k) { if (typeof raw[k] === 'string') S.profile[k] = raw[k]; });
        ['games','wins','losses','draws','streak','best','since','rating'].forEach(function (k) { if (typeof raw[k] === 'number') S.profile[k] = raw[k]; });
        if (typeof raw.pid === 'string') S.profile.pid = raw.pid;
        if (Array.isArray(raw.rHist)) {
          S.profile.rHist = raw.rHist.filter(function (o) {
            return o && typeof o.r === 'number' && o.r > 0;
          }).slice(-60);
        }
        if (Array.isArray(raw.wl)) {
          S.profile.wl = raw.wl.filter(function (n) { return typeof n === 'number' && n > 0; }).slice(-400);
        }
        if (raw.chalDone && typeof raw.chalDone === 'object') {
          const cd = {};
          ['day', 'week', 'season'].forEach(function (k) { if (typeof raw.chalDone[k] === 'string') cd[k] = raw.chalDone[k]; });
          S.profile.chalDone = cd;
        }
        if (raw.chalN && typeof raw.chalN === 'object') {
          const cn = { day: 0, week: 0, season: 0 };
          ['day', 'week', 'season'].forEach(function (k) {
            if (typeof raw.chalN[k] === 'number' && raw.chalN[k] > 0) cn[k] = Math.floor(raw.chalN[k]);
          });
          S.profile.chalN = cn;
        }
        if (typeof raw.pzr === 'number' && raw.pzr > 0) S.profile.pzr = Math.round(raw.pzr);
        if (typeof raw.pzn === 'number' && raw.pzn > 0) S.profile.pzn = Math.floor(raw.pzn);
        if (raw.pzs && typeof raw.pzs === 'object') {
          const ps = {};
          Object.keys(raw.pzs).forEach(function (k) { if (typeof raw.pzs[k] === 'string') ps[k] = raw.pzs[k]; });
          S.profile.pzs = ps;
        }
        if (raw.pza && typeof raw.pza === 'object') {
          const pa = {};
          Object.keys(raw.pza).forEach(function (k) { if (raw.pza[k]) pa[k] = 1; });
          S.profile.pza = pa;
        }
        if (raw.pzst && typeof raw.pzst === 'object') {
          const pst = { n: 0, streak: 0, last: '', week: 0, season: 0, high: 0 };
          ['n', 'streak', 'week', 'season', 'high'].forEach(function (k) {
            if (typeof raw.pzst[k] === 'number' && raw.pzst[k] > 0) pst[k] = Math.floor(raw.pzst[k]);
          });
          if (typeof raw.pzst.last === 'string') pst.last = raw.pzst.last;
          S.profile.pzst = pst;
        }
        if (raw.chalGot && typeof raw.chalGot === 'object') {
          const cg = {};
          ['crown', 'coin', 'gem', 'medal'].forEach(function (k) {
            if (typeof raw.chalGot[k] === 'number' && raw.chalGot[k] > 0) cg[k] = raw.chalGot[k];
          });
          S.profile.chalGot = cg;
        }
        if (raw.ach && typeof raw.ach === 'object') {
          achStore();
          ['mates', 'castles', 'promos', 'clean', 'fast'].forEach(function (k) {
            if (typeof raw.ach[k] === 'number' && raw.ach[k] > 0) S.profile.ach[k] = Math.floor(raw.ach[k]);
          });
        }
      }
    } catch (e) {}
  }
  let profTimer = null;
  function cloudSyncProfile() {
    if (typeof Cloud === 'undefined' || !Cloud.ready() || !Cloud.signedIn()) return;
    clearTimeout(profTimer);
    profTimer = setTimeout(function () {
      const av = S.profile.avatar || '';
      const st = S.profile;
      const body = {
        country: st.country || '',
        bio: String(st.bio || '').slice(0, 140),
        avatar: av.indexOf('img:') === 0 ? '' : av,
        stats: {
          games: st.games || 0, wins: st.wins || 0, losses: st.losses || 0,
          draws: st.draws || 0, streak: st.streak || 0, best: st.best || 0
        }
      };
      const nm = String(st.name || '').trim().slice(0, 24);
      if (nm) body.username = nm;
      Cloud.saveProfile(body).catch(function (e) {
        if (/stats/i.test(String((e && e.message) || ''))) {
          const q = Object.assign({}, body);
          delete q.stats;
          Cloud.saveProfile(q).catch(function () {});
        }
      });
    }, 700);
  }
  function saveProfile() {
    try { localStorage.setItem(PROF_KEY, JSON.stringify(S.profile)); } catch (e) {}
    cloudSyncProfile();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function avatarInner() {
    const a = S.profile.avatar || '';
    if (a.indexOf('img:') === 0) return '<img class="av-img" src="' + a.slice(4) + '" alt="">';
    const piece = a.indexOf('piece:') === 0 ? a.slice(6) : 'n';
    return '<span class="av-piece">' + pieceMarkup(piece, 'w') + '</span>';
  }
  function avatarOf(a) {
    const v = String(a || '');
    if (v.indexOf('img:') === 0) return '<img class="av-img" src="' + v.slice(4) + '" alt="" loading="lazy" decoding="async">';
    const piece = v.indexOf('piece:') === 0 ? v.slice(6) : 'n';
    return '<span class="av-piece">' + pieceMarkup(piece, 'w') + '</span>';
  }
  function levelIdx() {
    const w = S.profile.wins || 0;
    if (w >= 50) return 5; if (w >= 25) return 4; if (w >= 10) return 3; if (w >= 3) return 2; return 1;
  }
  function levelName() { return t('lvl' + levelIdx()); }
  const COUNTRIES = [
    ['eg', 'مصر', 'Egypt'], ['sa', 'السعودية', 'Saudi Arabia'], ['ae', 'الإمارات', 'UAE'],
    ['kw', 'الكويت', 'Kuwait'], ['qa', 'قطر', 'Qatar'], ['bh', 'البحرين', 'Bahrain'],
    ['om', 'عُمان', 'Oman'], ['jo', 'الأردن', 'Jordan'], ['lb', 'لبنان', 'Lebanon'],
    ['sy', 'سوريا', 'Syria'], ['ps', 'فلسطين', 'Palestine'], ['iq', 'العراق', 'Iraq'],
    ['ye', 'اليمن', 'Yemen'], ['sd', 'السودان', 'Sudan'], ['ly', 'ليبيا', 'Libya'],
    ['tn', 'تونس', 'Tunisia'], ['dz', 'الجزائر', 'Algeria'], ['ma', 'المغرب', 'Morocco'],
    ['mr', 'موريتانيا', 'Mauritania'], ['so', 'الصومال', 'Somalia'], ['dj', 'جيبوتي', 'Djibouti'],
    ['xx', 'أخرى', 'Other']
  ];
  function countryName(code) {
    const c = COUNTRIES.filter(function (x) { return x[0] === code; })[0] || COUNTRIES[COUNTRIES.length - 1];
    return S.lang === 'ar' ? c[1] : c[2];
  }
  /* the country's flag, drawn by the phone's own emoji font (no images to load) */
  function flagChars(code) {
    const c = String(code || '').toLowerCase();
    if (!/^[a-z]{2}$/.test(c) || c === 'xx') return '';
    return String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 97, 0x1F1E6 + c.charCodeAt(1) - 97);
  }
  function flagOf(code) {
    const f = flagChars(code);
    return f ? '<span class="flag" aria-hidden="true">' + f + '</span>' : '';
  }
  function bumpStats() {
    /* a finished game writes here and nowhere else. An offline game against the
       computer counts exactly like an online one (the user's call), so the
       profile numbers and the achievements can never disagree. The one number
       offline play does not move is the rating: the server owns that. */
    if (!S.history.length) return;
    const p = S.profile;
    p.games = (p.games || 0) + 1;
    if (S.result === 'win') { p.wins = (p.wins || 0) + 1; p.streak = (p.streak || 0) + 1; p.best = Math.max(p.best || 0, p.streak); }
    else if (S.result === 'lose') { p.losses = (p.losses || 0) + 1; p.streak = 0; }
    else { p.draws = (p.draws || 0) + 1; }
    const e = S.ach || {};
    const A = achStore();
    if (e.castled) A.castles++;
    if (e.promoted) A.promos++;
    if (S.result === 'win') {
      if (e.mated) A.mates++;
      if (!e.oppCaps) A.clean++;
      if (S.history.length <= 40) A.fast++;
      /* the challenges read this ledger: every real win, offline or online */
      chzWin(Date.now());
    }
    saveProfile();
  }

  /* ---------------- saved games ---------------- */
  const GKEY = 'cc_games_v1';
  let games = [];
  function loadGames() {
    try { games = JSON.parse(localStorage.getItem(GKEY) || '[]') || []; } catch (e) { games = []; }
    if (!Array.isArray(games)) games = [];
  }
  function savedGames() {
    return games.filter(function (g) { return !g.ephemeral; });
  }
  function saveGames() {
    /* never persist a game that is not part of his log, but never drop it from
       memory either: the analysis opened right after an offline game still reads
       its row, and wiping it here left the accuracy line and the biggest-mistake
       chip missing. Storage keeps only the saved rows, memory keeps both. */
    const kept = [];
    let n = 0;
    games.forEach(function (g) {
      if (g.ephemeral) { kept.push(g); return; }
      if (n < 60) { kept.push(g); n++; }
    });
    games = kept;
    const list = kept.filter(function (g) { return !g.ephemeral; });
    try { localStorage.setItem(GKEY, JSON.stringify(list)); return true; }
    catch (e) {
      const small = list.slice(0, 15);
      games = small.concat(kept.filter(function (g) { return g.ephemeral; }));
      try { localStorage.setItem(GKEY, JSON.stringify(small)); } catch (e2) {}
      return false;
    }
  }
  function recordGame() {
    if (!S.history.length || S.recorded) return;
    S.recorded = true;
    const rec = {
      id: 'g' + Date.now(),
      ts: Date.now(),
      result: S.result || 'draw',
      reason: S.endReason || '',
      diff: S.diff,
      color: S.playerColor,
      clockMin: S.clockMin,
      online: !!S.net,
      opp: S.net ? (opponentName() || '') : '',
      moves: S.history.length,
      secs: S.t0 ? Math.max(0, Math.round((Date.now() - S.t0) / 1000)) : 0,
      plies: S.history.map(function (h) { return { f: h.move.from, t: h.move.to, san: h.san }; })
    };
    /* an offline game is never written to the log and never pushed to the cloud.
       It stays in memory only, so the analysis right after the game has something
       to open, and it is gone the moment the page closes. */
    if (!S.net) rec.ephemeral = true;
    games.unshift(rec);
    if (rec.ephemeral) return;
    saveGames();
    cloudPushGame(games[0]);
    if (S.net && typeof Cloud !== 'undefined' && Cloud.profilesByIds) {
      const id = (function () { try { return oppId(); } catch (e) { return null; } })();
      if (id) {
        try {
          Cloud.profilesByIds([id]).then(function (rows) {
            const row = rows && rows[0];
            if (!row || typeof row.rating !== 'number') return;
            if (games[0] && games[0].online) { games[0].oppR = row.rating; saveGames(); }
          }).catch(function () {});
        } catch (e) {}
      }
    }
  }
  /* ---------------- the game in progress ----------------
     An offline game is never written to the log, but it should not evaporate
     either: every move rewrites one small record, so closing the page (or the
     phone killing the app) and coming back lands on the same position, the same
     clocks and the same side to move. The record is dropped the moment the game
     ends or a new one starts. */
  const LIVE_KEY = 'cc_live_v1';
  function saveLive() {
    /* a game that has a result is not resumable: clear instead of saving, so there is
       no window where a finished game sits in storage waiting to be offered back */
    if (S.over || S.result) { clearLive(); return; }
    if (S.net || S.reviewGameId || !S.started) return;
    if (!S.history.length) { clearLive(); return; }
    const rec = {
      v: 1,
      plies: S.history.map(function (h) {
        return { f: h.move.from, t: h.move.to, pr: h.move.promotion || '', san: h.san };
      }),
      color: S.playerColor,
      diff: S.diff,
      clockMin: S.clockMin || 0,
      clockInc: S.clockInc || 0,
      local: !!S.local,
      autoFlip: !!S.autoFlip,
      w: Math.round((S.clock.w || 0) * 10) / 10,
      b: Math.round((S.clock.b || 0) * 10) / 10,
      t0: S.t0 || Date.now(),
      ts: Date.now()
    };
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(rec)); } catch (e) {}
  }
  function clearLive() { try { localStorage.removeItem(LIVE_KEY); } catch (e) {} }
  function loadLive() {
    try {
      const r = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null');
      return (r && r.v === 1 && r.plies && r.plies.length && !r.over) ? r : null;
    } catch (e) { return null; }
  }

  function resumeLive(rec) {
    const posList = buildPositions(rec.plies.map(function (p) { return { f: p.f, t: p.t, pr: p.pr || '' }; }));
    if (posList.length < 2) { clearLive(); closeModal(); return; }
    S.reviewGameId = null; S.stash = null; S.cls = null; S.reviewIdx = -1;
    document.querySelector('.app').classList.remove('review');
    S.pz = null;
    endOrigin = 'game';
    S.local = !!rec.local;
    if (S.local) S.net = null;
    if (!S.net && typeof Match !== 'undefined') { try { Match.stopPolling(); Match.stopRealtime(); } catch (e) {} }
    S.autoFlip = S.local ? !!rec.autoFlip : false;
    document.body.classList.toggle('localgame', S.local);
    S.playerColor = rec.color === 'b' ? 'b' : 'w';
    S.diff = rec.diff || 'mid';
    S.clockMin = rec.clockMin || 0;
    S.clockInc = rec.clockInc || 0;
    S.startState = posList[0];
    S.state = posList[posList.length - 1];
    S.history = [];
    for (let k = 0; k < rec.plies.length && k + 1 < posList.length; k++) {
      const p = rec.plies[k];
      S.history.push({
        move: { from: p.f, to: p.t, promotion: p.pr || undefined },
        san: p.san, stateAfter: posList[k + 1]
      });
    }
    const last = S.history[S.history.length - 1];
    S.lastMove = last ? { from: last.move.from, to: last.move.to } : null;
    S.redo = []; S.selected = -1; S.legal = []; S.anim = null;
    S.over = false; S.result = null; S.endReason = null; S.winner = null;
    S.thinking = false; S.review = -1; S.lowWarned = {}; S.statDone = false; S.recorded = false;
    S.t0 = rec.t0 || Date.now();
    S.premoveQ = []; S.premoveSel = -1;
    S.flipped = S.playerColor === 'b';
    S.clock.on = S.clockMin > 0;
    S.clock.base = S.clockMin * 60;
    S.clock.w = (typeof rec.w === 'number' && rec.w > 0) ? rec.w : S.clock.base;
    S.clock.b = (typeof rec.b === 'number' && rec.b > 0) ? rec.b : S.clock.base;
    S.clock.last = Date.now();
    stopClock();
    if (S.clock.on) startClock();
    chatReset();
    achReset();
    S.started = true;
    aiToken++;
    SF.token++; sfCancel();
    hideEnd();
    closeModal();
    showView('game');
    toolLabels();
    render();
    if (!isLocal() && !S.net && S.state.turn !== S.playerColor) aiTurn();
  }

  /* title and the two buttons only, like every other dialog of his */
  function askResume() {
    const rec = loadLive();
    if (!rec) return;
    /* the record existing is not enough: the position has to still have a move in it,
       and a timed game must still have time on at least one clock */
    try {
      const posList = buildPositions(rec.plies.map(function (p) { return { f: p.f, t: p.t, pr: p.pr || '' }; }));
      const last = posList[posList.length - 1];
      if (!last || posList.length < 2 || !E.legalMoves(last).length) { clearLive(); return; }
      if (rec.clockMin > 0 && !(rec.w > 0) && !(rec.b > 0)) { clearLive(); return; }
    } catch (e) { clearLive(); return; }
    const foot = '<button class="btn ghost" id="rsNew" type="button">' + t('resumeNew') + '</button>' +
                 '<button class="btn primary" id="rsGo" type="button">' + t('resumeYes') + '</button>';
    openModal(t('resumeTitle'), '', foot, function (root) {
      root.querySelector('#rsNew').addEventListener('click', function () { clearLive(); closeModal(); });
      root.querySelector('#rsGo').addEventListener('click', function () { resumeLive(rec); });
    });
  }

  function reasonLabel(g) {
    if (g.reason === 'checkmate') return t('checkmate');
    if (g.reason === 'time') return t('onClock');
    if (g.reason === 'resign') return t('resign');
    if (g.reason === 'stalemate') return t('byStalemate');
    if (g.reason === 'agreement') return t('byAgreement');
    return '';
  }
  function levelWord(d) { return d === 'easy' ? t('easy') : (d === 'hard' ? t('hard') : t('medium')); }
  function fmtDate(ts) {
    const d = new Date(ts);
    const pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    const yr = d.getFullYear() === new Date().getFullYear() ? '' : '/' + d.getFullYear();
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + yr + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function resultWord(r) { return r === 'win' ? t('winTitle') : (r === 'lose' ? t('loseTitle') : t('endDraw')); }
  function resultClass(r) { return r === 'win' ? 'win' : (r === 'lose' ? 'lose' : 'draw'); }
  function resultIcon(r) { return r === 'win' ? '✓' : (r === 'lose' ? '✗' : '½'); }

  /* ---- history: one shared row for the full log and the profile list ---- */
  let histFilter = 'all';
  function histDay(ts) {
    const d = new Date(ts);
    const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const t0 = new Date(); const today0 = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()).getTime();
    if (d0 === today0) return t('histToday');
    if (d0 === today0 - 86400000) return t('histYesterday');
    const p = function (n) { return n < 10 ? '0' + n : '' + n; };
    /* an older game keeps its year, so two same-day-different-year games never look alike */
    const yr = d.getFullYear() === t0.getFullYear() ? '' : '/' + d.getFullYear();
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + yr;
  }
  function histName(g) {
    if (!g.online) return t('computer') + ' · ' + levelWord(g.diff);
    return g.opp || t('pickOnline');
  }
  function histRow(g, i, opts) {
    opts = opts || {};
    const name = histName(g);
    const long = Array.from(name).length > 13;
    const rating = (g.online && g.oppR) ? '<span class="hr-rt">' + g.oppR + '</span>' : '';
    const myAcc = g.analysis ? (g.color === 'w' ? g.analysis.accW : g.analysis.accB)
                             : (typeof g.acc === 'number' ? g.acc : null);
    const acc = (typeof myAcc === 'number') ? '<span class="hr-f acc"><b>' + myAcc + '%</b></span>' : '';
    const moves = '<span class="hr-mv"><b>' + g.moves + '</b> ' + t('movesCount') + '</span>';
    const clock = g.clockMin ? '<span class="hr-f">' + icon('clock') + '<b>' + g.clockMin + '</b></span>'
                             : '<span class="hr-f">' + icon('clockOff') + '</span>';
    return '<button class="hr-row ' + resultClass(g.result) + '"' + (long ? ' data-long="1"' : '') + ' type="button" data-i="' + i + '">' +
        '<span class="hr-rb ' + resultClass(g.result) + '">' + resultIcon(g.result) + '</span>' +
        '<span class="hr-opp"><b>' + esc(name) + '</b>' + rating + '</span>' +
        '<span class="hr-why">' + (reasonLabel(g) || t('gameOver')) + '</span>' +
        '<span class="hr-fx">' + clock + '<span class="hr-slot2">' + (acc || moves) + '</span></span>' +
        (opts.chev === false ? '' : '<span class="hr-cv">' + icon('chevron') + '</span>') +
      '</button>';
  }
  function histFiltered() {
    return games.map(function (g, i) { return { g: g, i: i }; }).filter(function (o) {
      if (o.g.ephemeral) return false;
      if (histFilter === 'all') return true;
      if (histFilter === 'win') return o.g.result === 'win';
      if (histFilter === 'lose') return o.g.result === 'lose';
      if (histFilter === 'online') return !!o.g.online;
      if (histFilter === 'comp') return !o.g.online;
      return true;
    });
  }
  const HIST_CHIPS = [['all', 'histAll'], ['win', 'histWins'], ['lose', 'histLosses'], ['online', 'histOnline'], ['comp', 'histComp']];
  function histChipsHtml() {
    return '<div class="seg hr-seg">' + HIST_CHIPS.map(function (c) {
      return '<button type="button" class="' + (histFilter === c[0] ? 'on' : '') + '" data-hf="' + c[0] + '">' + t(c[1]) + '</button>';
    }).join('') + '</div>';
  }
  function histListHtml() {
    const items = histFiltered();
    if (!items.length) {
      const any = savedGames().length;
      return '<div class="hr-empty"><div class="k">' + t(any ? 'histNoFilter' : 'histNoGames') + '</div>' +
        '<p>' + t(any ? 'histNoFilterBody' : 'histNoGamesBody') + '</p></div>';
    }
    let html = '<div class="hr-gl">', lastDay = '';
    items.forEach(function (o) {
      const dl = histDay(o.g.ts);
      if (dl !== lastDay) {
        lastDay = dl;
        html += '<div class="hr-day"><span>' + dl + '</span><i></i></div>';
      }
      html += histRow(o.g, o.i);
    });
    html += '</div>';
    return html;
  }
  function bindHistRows(root) {
    root.querySelectorAll('.hr-row').forEach(function (b) {
      const idx = Number(b.getAttribute('data-i'));
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        closeModal();
        setTimeout(function () { openSavedGame(idx); }, 60);
      });
    });
  }
  function showGames() {
    const body = '<div class="hr-bar" id="hChips">' + histChipsHtml() + '</div><div id="hWrap">' + histListHtml() + '</div>';
    const foot = '';
    openModal(t('gamesTitle'), body, foot, function (root) {
      const paint = function () {
        root.querySelector('#hChips').innerHTML = histChipsHtml();
        root.querySelector('#hWrap').innerHTML = histListHtml();
        root.querySelectorAll('[data-hf]').forEach(function (c) {
          c.addEventListener('click', function () { histFilter = c.getAttribute('data-hf'); paint(); });
        });
        bindHistRows(root);
      };
      paint();

    });
  }

  /* ---------------- analysis ---------------- */
  const CLS_ORDER = ['book', 'brilliant', 'best', 'good', 'inacc', 'mistake', 'blunder'];
  function clsLabel(c) {
    return c === 'book' ? t('clsBook') : c === 'brilliant' ? t('clsBrilliant') :
      c === 'best' ? t('clsBest') : c === 'good' ? t('clsGood') :
      c === 'inacc' ? t('clsInacc') : c === 'mistake' ? t('clsMistake') : t('clsBlunder');
  }
  function clsGlyph(c) {
    return c === 'book' ? '\u2261' : c === 'brilliant' ? '!!' : c === 'best' ? '★' :
      c === 'good' ? '✓' : c === 'inacc' ? '?!' : c === 'mistake' ? '?' : '??';
  }

  /* opening book: a game whose first moves follow one of these lines is book */
  const BOOK = [
    ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O','Be7'],
    ['e4','e5','Nf3','Nc6','Bc4','Bc5','c3','Nf6','d4'],
    ['e4','e5','Nf3','Nc6','d4','exd4'],
    ['e4','e5','Nf3','Nf6'],['e4','e5','Nc3'],['e4','e5','Bc4'],['e4','e5','f4'],['e4','e5'],
    ['e4','c5','Nf3','d6','d4','cxd4','Nxd4','Nf6','Nc3','a6'],
    ['e4','c5','Nf3','Nc6','d4'],['e4','c5','Nc3','Nc6'],['e4','c5','c3'],['e4','c5','Nf3','e6'],['e4','c5'],
    ['e4','e6','d4','d5','Nc3','Nf6'],['e4','e6','d4','d5','Nd2'],['e4','e6','d4','d5'],['e4','e6'],
    ['e4','c6','d4','d5','Nc3','dxe4'],['e4','c6','d4','d5','e5'],['e4','c6','d4','d5'],['e4','c6'],
    ['e4','d5','exd5'],['e4','d5'],['e4','d6'],['e4','g6'],['e4','Nf6'],['e4','b6'],
    ['d4','d5','c4','e6','Nc3','Nf6'],['d4','d5','c4','c6','Nf3','Nf6'],['d4','d5','c4','dxc4','Nf3'],
    ['d4','d5','c4','Nf6'],['d4','d5','c4'],['d4','d5','Nf3','Nf6'],['d4','d5','Bf4'],['d4','d5'],
    ['d4','Nf6','c4','g6','Nc3','Bg7'],['d4','Nf6','c4','e6','Nc3','Bb4'],['d4','Nf6','c4'],
    ['d4','Nf6','Bf4','g6'],['d4','Nf6','Bf4','e6'],['d4','Nf6','Nf3','g6'],['d4','Nf6'],
    ['d4','f5'],['d4','e6'],['d4','b6'],
    ['c4','e5','Nc3'],['c4','Nf6','Nc3'],['c4','c5'],['c4','g6'],['c4','e6'],['c4','Nf6'],
    ['Nf3','d5','g3'],['Nf3','Nf6','c4'],['Nf3','Nf6','g3'],['Nf3','Nf6'],['Nf3','c5'],['Nf3','d5'],
    ['e3','e5'],['e3'],['g3'],['b3'],['f4'],['b4']
  ];
  const OPENINGS = {
    'e4 e5 Nf3 Nc6 Bb5': ['الروي لوبيز', 'Ruy Lopez'],
    'e4 e5 Nf3 Nc6 Bc4': ['الإيطالية', 'Italian Game'],
    'e4 e5 Nf3 Nc6 d4': ['الاسكتلندية', 'Scotch Game'],
    'e4 e5 Nf3 Nf6': ['الدفاع الروسي', 'Petrov Defence'],
    'e4 e5 Nc3': ['فيينا', 'Vienna Game'],
    'e4 e5 Bc4': ['افتتاح الفيل', "Bishop's Opening"],
    'e4 e5 f4': ['غامبيت الملك', "King's Gambit"],
    'e4 e5': ['لعبة مفتوحة', 'Open Game'],
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6': ['الصقلية النجدورف', 'Sicilian, Najdorf'],
    'e4 c5 Nf3 Nc6 d4': ['الصقلية المفتوحة', 'Open Sicilian'],
    'e4 c5 Nc3': ['الصقلية المغلقة', 'Closed Sicilian'],
    'e4 c5 c3': ['الصقلية ألابين', 'Sicilian, Alapin'],
    'e4 c5': ['الصقلية', 'Sicilian Defence'],
    'e4 e6': ['الفرنسي', 'French Defence'],
    'e4 c6': ['كارو كان', 'Caro-Kann'],
    'e4 d5': ['الاسكندنافي', 'Scandinavian'],
    'e4 d6': ['بيرك', 'Pirc Defence'],
    'e4 g6': ['الحديث', 'Modern Defence'],
    'e4 Nf6': ['أليخين', 'Alekhine Defence'],
    'e4': ['افتتاح الملك', "King's Pawn"],
    'd4 d5 c4 e6': ['غامبيت الوزير المرفوض', "Queen's Gambit Declined"],
    'd4 d5 c4 c6': ['السلافي', 'Slav Defence'],
    'd4 d5 c4 dxc4': ['غامبيت الوزير المقبول', "Queen's Gambit Accepted"],
    'd4 d5 c4': ['غامبيت الوزير', "Queen's Gambit"],
    'd4 Nf6 c4 g6 Nc3 Bg7': ['الهندي الملكي', "King's Indian"],
    'd4 Nf6 c4 e6 Nc3 Bb4': ['النيمزوفيتش الهندي', 'Nimzo-Indian'],
    'd4 Nf6 c4': ['الهندية', 'Indian Defence'],
    'd4 f5': ['الهولندي', 'Dutch Defence'],
    'd4': ['افتتاح الوزير', "Queen's Pawn"],
    'c4': ['الإنجليزية', 'English Opening'],
    'Nf3': ['ريتي', 'Reti Opening'],
    'g3': ['افتتاح الكاتالوني', 'Catalan-ish'],
    'f4': ['بيرد', "Bird's Opening"],
    'b3': ['لارسن', 'Larsen Opening'],
    'e3': ['فان كول', 'Van Geet'],
    'b4': ['سوكولسكي', 'Sokolsky Opening']
  };
  function openingName(sans) {
    let best = null, bestLen = 0;
    Object.keys(OPENINGS).forEach(function (k) {
      const m = k.split(' ');
      let n = 0;
      while (n < m.length && n < sans.length && m[n] === sans[n]) n++;
      if (n === m.length && n > bestLen) { best = k; bestLen = n; }
    });
    if (!best) return null;
    return { ar: OPENINGS[best][0], en: OPENINGS[best][1], len: bestLen };
  }
  function bookPlies(sans) {
    let best = 0;
    for (let i = 0; i < BOOK.length; i++) {
      const line = BOOK[i];
      let n = 0;
      while (n < line.length && n < sans.length && line[n] === sans[n]) n++;
      if (n > best) best = n;
    }
    return Math.min(best, 16);
  }
  const PVAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  /* a sacrifice: the opponent has a capture that wins two pawns or more */
  function sacrifices(posAfter, color) {
    const moves = E.legalMoves(posAfter);
    let worst = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const victim = posAfter.board[m.to];
      if (!victim || victim.toLowerCase() === 'k') continue;
      const gain = PVAL[victim.toLowerCase()];
      const p2 = E.applyMove(posAfter, m);
      let rec = 0;
      const back = E.legalMoves(p2);
      for (let j = 0; j < back.length; j++) {
        const bm = back[j];
        if (bm.to !== m.to) continue;
        const v2 = p2.board[bm.to];
        if (!v2 || v2.toLowerCase() === 'k') continue;
        const mine = p2.board[bm.from];
        const g2 = PVAL[v2.toLowerCase()] - PVAL[(mine || 'p').toLowerCase()];
        if (g2 > rec) rec = g2;
      }
      const net = gain - rec;
      if (net > worst) worst = net;
    }
    return worst >= 200;
  }
  function classify(loss) {
    if (loss <= 10) return 'best';
    if (loss <= 45) return 'good';
    if (loss <= 100) return 'inacc';
    if (loss <= 250) return 'mistake';
    return 'blunder';
  }
  function accFromLoss(loss) {
    const a = 100 * Math.exp(-Math.max(0, loss) / 450);
    return Math.max(0, Math.min(100, a));
  }
  function clampEval(v) { return Math.max(-1000, Math.min(1000, v)); }

  function buildPositions(plies) {
    const out = [E.parseFen(E.START)];
    let pos = out[0];
    for (let i = 0; i < plies.length; i++) {
      const legal = E.legalMoves(pos).filter(function (x) { return x.from === plies[i].f && x.to === plies[i].t; });
      if (!legal.length) break;
      let mv = legal[0];
      if (legal.length > 1 && legal[0].promotion) {
        const want = plies[i].pr || 'q';
        const pick = legal.filter(function (x) { return x.promotion === want; })[0];
        const q = pick || legal.filter(function (x) { return x.promotion === 'q'; })[0];
        if (q) mv = q;
      }
      pos = E.applyMove(pos, mv);
      out.push(pos);
    }
    return out;
  }

  /* ---------------- stockfish: the real analysis engine ---------------- */
  var SF = { last: '', eng: null, ready: false, loading: false, failed: false, cbs: [], cur: null, token: 0, searching: false };

  function sfLine(chunk) {
    SF.stream = (SF.stream || '') + String(chunk);
    const c = SF.cur;
    if (!c) {
      if (SF.stream.length > 3000) SF.stream = SF.stream.slice(-3000);
      return;
    }
    const buf = SF.stream;
    if (c.until === 'readyok' || c.until === 'uciok') {
      if (buf.indexOf(c.until) >= 0) {
        SF.cur = null; SF.stream = '';
        c.cb('', '');
      }
      return;
    }
    const infos = buf.match(/info[^\n]*score (?:cp|mate) -?\d+/g);
    if (infos && infos.length) c.info = infos[infos.length - 1];
    const bm = /bestmove\s+(\S+)/.exec(buf);
    if (bm) {
      SF.searching = false;
      SF.cur = null; SF.stream = '';
      c.cb(c.info, 'bestmove ' + bm[1]);
    }
  }
  function sfCancel() {
    if (SF.cur || SF.searching) sfSend('stop');
    SF.cur = null; SF.stream = ''; SF.searching = false;
  }
  function sfSend(cmd) {
    if (!SF.eng) return;
    try {
      const o = /^go\b/.test(cmd) ? { async: true } : undefined;
      SF.eng.ccall('command', null, ['string'], [cmd], o);
    } catch (e) {
      /* the engine died: drop it and let the next turn boot a fresh one */
      SF.eng = null; SF.ready = false; SF.loading = false; SF.failed = false;
      SF.cur = null; SF.stream = ''; SF.searching = false;
    }
  }
  function sfBoot(cb) {
    if (SF.ready) { cb(true); return; }
    if (SF.failed) { cb(false); return; }
    if (!document.getElementById('sfwasm') && !window.__sfBin) {
      /* the engine ships as its own file (sf.wasm): fetch it once and hand the
         bytes to the loader. Offline the service worker answers from its cache,
         so this path is the same with or without a network. */
      if (SF.binFail) { SF.failed = true; cb(false); return; }
      if (!SF.binFetch) {
        SF.binFetch = fetch('sf.wasm').then(function (r) {
          if (!r.ok) throw new Error('sf.wasm ' + r.status);
          return r.arrayBuffer();
        }).then(function (b) { window.__sfBin = b; }).catch(function () { SF.binFail = true; });
      }
      SF.binFetch.then(function () { sfBoot(cb); });
      return;
    }
    if (!window.__sfBin && document.readyState !== 'complete') {
      /* the inline build: the payload is the last thing in the page. Until the
         document is complete its base64 may be half-read, so wait for it rather
         than drop to the hand-rolled search. */
      SF.waitFor = (SF.waitFor || 0) + 1;
      if (SF.waitFor < 120) { setTimeout(function () { sfBoot(cb); }, 250); return; }
    }
    SF.cbs.push(cb);
    if (SF.loading) return;
    SF.loading = true;
    const fail = function () {
      SF.failed = true; SF.loading = false; SF.eng = null;
      const q = SF.cbs; SF.cbs = [];
      q.forEach(function (f) { f(false); });
    };
    try {
      const el = document.getElementById('sfjs');
      const fac = el && el._exports;
      const w = document.getElementById('sfwasm');
      const bin = window.__sfBin || null;
      if (!fac || (!bin && !w)) { fail(); return; }
      let cfg;
      if (bin) {
        /* bytes in hand: the loader never fetches, so no MIME type can break it */
        cfg = { wasmBinary: bin, locateFile: function () { return 'sf.wasm'; } };
      } else {
        const url = 'data:application/wasm;base64,' + w.textContent.replace(/\s+/g, '');
        cfg = { locateFile: function () { return url; } };
      }
      Object.defineProperty(cfg, 'print', { configurable: true, set: function () {}, get: function () { return sfLine; } });
      Object.defineProperty(cfg, 'printErr', { configurable: true, set: function () {}, get: function () { return function () {}; } });
      fac(cfg).then(function (sf) {
        SF.eng = sf;
        const up = function () {
          if (SF.ready) return;
          SF.loading = false; SF.ready = true;
          const q = SF.cbs; SF.cbs = [];
          q.forEach(function (f) { f(true); });
        };
        sfSend('uci');
        sfSend('setoption name Threads value 1');
        sfSend('setoption name Hash value 32');
        SF.cur = { info: '', until: 'readyok', cb: up };
        sfSend('isready');
        setTimeout(up, 4000);
      }).catch(fail);
    } catch (e) { fail(); }
  }
  function parseScore(info) {
    if (!info) return 0;
    const m = /score (cp|mate) (-?\d+)/.exec(info);
    if (!m) return 0;
    if (m[1] === 'cp') return Math.max(-10000, Math.min(10000, +m[2]));
    const n = +m[2];
    return n > 0 ? 10000 - n * 100 : -10000 - n * 100;
  }
  function uciToSan(pos, uci) {
    if (!uci || uci.length < 4) return '';
    const f = E.sqFromName(uci.slice(0, 2)), t = E.sqFromName(uci.slice(2, 4));
    const legal = E.legalMoves(pos).filter(function (x) { return x.from === f && x.to === t; });
    if (!legal.length) return '';
    let mv = legal[0];
    if (uci.length > 4) {
      const q = legal.filter(function (x) { return x.promotion === uci[4]; })[0];
      if (q) mv = q;
    }
    return toSAN(mv, pos);
  }
  function fenOf(p) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let row = '', e = 0;
      for (let c = 0; c < 8; c++) {
        const q = p.board[r * 8 + c];
        if (!q) { e++; continue; }
        if (e) { row += e; e = 0; }
        row += q;
      }
      if (e) row += e;
      rows.push(row);
    }
    const cs = (p.castling.wk ? 'K' : '') + (p.castling.wq ? 'Q' : '') +
      (p.castling.bk ? 'k' : '') + (p.castling.bq ? 'q' : '');
    return rows.join('/') + ' ' + p.turn + ' ' + (cs || '-') + ' ' +
      (p.ep != null ? E.nameOf(p.ep) : '-') + ' ' + p.halfmove + ' ' + p.fullmove;
  }

  function runAnalysis(g, onProgress, done) {
    const posList = buildPositions(g.plies);
    const n = posList.length;
    const vals = new Array(n).fill(0);
    SF.token++;
    const token = SF.token;
    const busy = !!SF.cur;
    if (busy) { sfSend('stop'); }
    SF.cur = null; SF.stream = '';
    const finish = function () { onProgress(1); done(vals, posList); };
    const local = function () {
      let i = 0;
      const step = function () {
        if (SF.token !== token) return;
        const t0 = Date.now();
        while (i < n && Date.now() - t0 < 60) {
          const r = E.analyze(posList[i], 2);
          vals[i] = r ? r.val : 0;
          i++;
        }
        if (i < n) { onProgress(i / n); setTimeout(step, 0); return; }
        finish();
      };
      step();
    };
    const begin = function (ok) {
      if (SF.token !== token) return;
      if (!ok) { local(); return; }
      sfSend('setoption name Skill Level value 20');
      let i = 0;
      const next = function () {
        if (SF.token !== token) return;
        if (i >= n) { finish(); return; }
        const k = i;
        let settled = false;
        /* the engine's suggested move is not collected at all: nothing on the
           analysis screen shows it, so it is never parsed or stored */
        const settle = function (info) {
          if (settled || SF.token !== token) return;
          settled = true;
          clearTimeout(wd);
          vals[k] = parseScore(info);
          i++;
          onProgress(i / n);
          setTimeout(next, 0);
        };
        const wd = setTimeout(function () {
          if (SF.cur && SF.cur.cb === settle) SF.cur = null;
          settle('');
        }, 5000);
        SF.stream = '';
        SF.cur = { info: '', until: 'bestmove', cb: settle };
        SF.searching = true;
        sfSend('position fen ' + fenOf(posList[k]));
        sfSend('go depth 12 movetime 300');
      };
      next();
    };
    sfBoot(function (ok) { setTimeout(function () { begin(ok); }, busy ? 120 : 0); });
  }

  function computeAnalysis(g, vals, posList) {
    const plies = g.plies.length;
    const evals = [], cls = [], accW = [], accB = [], losses = [];
    const sans = g.plies.map(function (p) { return p.san; });
    const bookN = bookPlies(sans);
    for (let k = 0; k < plies; k++) {
      const best = vals[k] || 0;
      const played = -(vals[k + 1] || 0);
      let loss = Math.max(0, best - played);
      if (Math.abs(best) > 5000) loss = 0;
      let c = classify(loss);
      if (k < bookN) c = 'book';
      else if (c === 'best' && played >= -60 && posList && k + 1 < posList.length &&
               sacrifices(posList[k + 1], k % 2 === 0 ? 'w' : 'b')) c = 'brilliant';
      cls.push(c);
      losses.push(loss);
      const a = accFromLoss(loss);
      if (k % 2 === 0) accW.push(a); else accB.push(a);
      const whiteEval = (k % 2 === 0) ? best : -best;
      evals.push(clampEval(whiteEval));
    }
    const avg = function (list) { return list.length ? list.reduce(function (x, y) { return x + y; }, 0) / list.length : 0; };
    return {
      evals: evals,
      cls: cls,
      accW: accW.length ? Math.round(avg(accW)) : null,
      accB: accB.length ? Math.round(avg(accB)) : null,
      losses: losses
    };
  }

  /* ---------------- achievements ----------------
     One source of truth. Match numbers live on the profile, the events a game
     actually produced live in ACH, and bumpStats() is the only place a finished
     game writes to either. The home card and the profile page both read
     achDefs(), so they can never disagree about what is earned. */
  const ACH_KEYS = ['mates', 'castles', 'promos', 'clean', 'fast'];
  /* the counters ride on the profile object, so saveProfile() is the only
     write path and nothing can drift between the card, the page and the log */
  function achStore() {
    if (!S.profile.ach || typeof S.profile.ach !== 'object') S.profile.ach = {};
    ACH_KEYS.forEach(function (k) {
      if (typeof S.profile.ach[k] !== 'number' || !(S.profile.ach[k] >= 0)) S.profile.ach[k] = 0;
    });
    return S.profile.ach;
  }

  /* what this game saw, reset at every kick-off */
  function achReset() { S.ach = { castled: false, promoted: false, oppCaps: 0, mated: false }; }
  /* one move, one event: called from applyMove for every move of an online game */
  function achTrack(before, move, st) {
    if (S.local || (S.net && S.net.replay)) return;
    if (!S.ach) achReset();
    const cap = !!before.board[move.to] || !!move.ep;
    if (before.turn !== S.playerColor) { if (cap) S.ach.oppCaps++; return; }
    if (move.castle) S.ach.castled = true;
    if (move.promotion) S.ach.promoted = true;
    if (st && st.over && st.reason === 'checkmate') S.ach.mated = true;
  }

  /* the twenty, in the order they are shown */
  function achDefs() {
    const p = S.profile || {};
    const games = p.games || 0, wins = p.wins || 0, draws = p.draws || 0, best = p.best || 0;
    const rating = (typeof p.rating === 'number' && p.rating > 0) ? p.rating : 500;
    const A = achStore();
    const Z = p.pzst || {};
    const list = [
      { id: 'online', g: 1, ic: 'matches', max: 1, cur: games },
      { id: 'win1', g: 1, ic: 'trophy', max: 1, cur: wins },
      { id: 'draw1', g: 1, ic: 'friends', max: 1, cur: draws },
      { id: 'mate1', g: 1, ic: 'star', max: 1, cur: A.mates },
      { id: 'win5', g: 2, ic: 'trophy', max: 5, cur: wins },
      { id: 'win10', g: 2, ic: 'trophy', max: 10, cur: wins },
      { id: 'win25', g: 2, ic: 'level', max: 25, cur: wins },
      { id: 'win50', g: 2, ic: 'level', max: 50, cur: wins },
      { id: 'castle', g: 3, ic: 'rook', max: 1, cur: A.castles },
      { id: 'promo', g: 3, ic: 'arrow-up', max: 1, cur: A.promos },
      { id: 'clean', g: 3, ic: 'star', max: 1, cur: A.clean },
      { id: 'fast', g: 3, ic: 'clock', max: 1, cur: A.fast },
      { id: 'g10', g: 4, ic: 'calendar', max: 10, cur: games },
      { id: 'g50', g: 4, ic: 'calendar', max: 50, cur: games },
      { id: 's3', g: 4, ic: 'play', max: 3, cur: best },
      { id: 's5', g: 4, ic: 'play', max: 5, cur: best },
      { id: 'r1300', g: 5, ic: 'level', max: 1300, cur: rating },
      { id: 'r1400', g: 5, ic: 'level', max: 1400, cur: rating },
      { id: 'r1600', g: 5, ic: 'level', max: 1600, cur: rating },
      { id: 'mate5', g: 5, ic: 'star', max: 5, cur: A.mates },
      /* the challenges: fed by the puzzle ledger, offline or online alike */
      { id: 'pz1', g: 6, ic: 'trophy', max: 1, cur: Z.n },
      { id: 'pz10', g: 6, ic: 'trophy', max: 10, cur: Z.n },
      { id: 'pzst3', g: 6, ic: 'calendar', max: 3, cur: Z.streak },
      { id: 'pzweek', g: 6, ic: 'crown', max: 1, cur: Z.week },
      { id: 'pzseason', g: 6, ic: 'medal', max: 1, cur: Z.season },
      { id: 'pzhigh', g: 6, ic: 'level', max: 1, cur: Z.high }
    ];
    list.forEach(function (a) { a.on = a.cur >= a.max; });
    return list;
  }

  function recHtml(list) {
    const me = (Cloud.ready && Cloud.signedIn()) ? Cloud.uid() : '';
    const buckets = {};
    (list || []).forEach(function (g) {
      const mine = g.white_id === me ? 'w' : (g.black_id === me ? 'b' : null);
      if (!mine) return;
      const k = g.clock_min || 0;
      const b = buckets[k] || (buckets[k] = { w: 0, l: 0, d: 0 });
      if (g.result === 'draw') b.d++;
      else if ((g.result === 'white') === (mine === 'w')) b.w++;
      else b.l++;
    });
    const keys = Object.keys(buckets).sort(function (a, b) { return Number(b) - Number(a); });
    if (!keys.length) return '<div class="fr-empty">' + t('frNoStats') + '</div>';
    return keys.map(function (k) {
      const b = buckets[k];
      const lab = Number(k) ? (k + ' ' + t('minUnit')) : t('unlimited');
      return '<div class="rec-row"><span class="rec-tc">' + lab + '</span>' +
        '<span class="rec-v"><b class="ok">' + b.w + '</b><span>·</span><b class="bad">' + b.l + '</b><span>·</span><b>' + b.d + '</b></span></div>';
    }).join('');
  }

  function lastHtml() {
    const log = savedGames();
    if (!log.length) return '<div class="fr-empty">' + t('frNoStats') + '</div>';
    return log.slice(0, 3).map(function (g) {
      return '<div class="rec-row">' +
        '<span class="gbadge ' + resultClass(g.result) + '">' + resultIcon(g.result) + '</span>' +
        '<span class="rec-meta"><b>' + reasonLabel(g) + '</b>' +
        '<i>' + fmtDate(g.ts) + ' · ' + g.moves + ' ' + t('movesCount') + '</i></span></div>';
    }).join('');
  }

  function seenText(iso) {
    if (!iso) return '';
    const d = Date.now() - Date.parse(iso);
    if (!isFinite(d) || d < 0) return '';
    if (d < 180000) return t('frOnline');
    const m = Math.floor(d / 60000);
    if (m < 60) return t('frSeen') + ' ' + m + ' ' + t('minUnit');
    const h = Math.floor(m / 60);
    if (h < 24) return t('frSeen') + ' ' + h + 'h';
    return t('frSeen') + ' ' + Math.floor(h / 24) + 'd';
  }


  /* ---------------- profile page ---------------- */
  const MONTHS_AR = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const MONTHS_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function joinLabel(ts) {
    const d = new Date(ts || Date.now());
    return (S.lang === 'ar' ? MONTHS_AR : MONTHS_EN)[d.getMonth()] + ' ' + d.getFullYear();
  }
  function ensureSince() {
    if (!S.profile.since) { S.profile.since = Date.now(); saveProfile(); }
    return S.profile.since;
  }
  function renderAchPage() {
    const root = $('achRoot');
    if (!root) return;
    root.innerHTML = '<div class="pv-head">' +
        '<button class="pv-back" id="achBack" type="button" aria-label="' + t('toHome') + '">' + icon('arrow') + '</button>' +
        '<span class="pv-title">' + t('pfAch') + '</span>' +
      '</div>' + achSectionHtml();
    const back = root.querySelector('#achBack');
    if (back) back.addEventListener('click', function () { showView('home'); });
  }
  function showAchPage() { renderAchPage(); showView('ach'); }

  function achSectionHtml() {
    const list = achDefs();
    const got = list.filter(function (a) { return a.on; }).length;
    const pct = Math.round(got / list.length * 100);
    let html = '<div class="ach-wrap" id="pvAch"><div class="pv-sec"><span>' + t('achProg') + '</span>' +
      '<span class="ach-cnt"><b>' + got + '</b> ' + t('hmAchOf') + ' ' + list.length + '</span></div>' +
      '<div class="ach-bar"><i style="width:' + pct + '%"></i></div>';
    for (let g = 1; g <= 6; g++) {
      const rows = list.filter(function (a) { return a.g === g; });
      if (!rows.length) continue;
      html += '<div class="ach-grp"><div class="ach-grpT">' + t('achG' + g) + '</div><div class="ach-list">' +
        rows.map(function (a) {
          const cur = Math.min(a.cur, a.max);
          return '<div class="ach-i' + (a.on ? ' on' : '') + '">' +
            '<span class="ach-iIc">' + (window.hmi ? window.hmi(a.ic) : '') + '</span>' +
            '<span class="ach-iTx"><b>' + esc(t('a_' + a.id)) + '</b>' +
            '<span>' + esc(t('a_' + a.id + '_c')) + '</span></span>' +
            '<span class="ach-iP">' + cur + '<i>/' + a.max + '</i></span>' +
          '</div>';
        }).join('') + '</div></div>';
    }
    return html + '</div>';
  }
  function profileHistory() {
    /* an offline game is not part of the log, so it is never listed here */
    const items = games.map(function (g, i) { return { g: g, i: i }; })
      .filter(function (o) { return !o.g.ephemeral; }).slice(0, 12);
    if (!items.length) return '<div class="pv-empty">' + t('gamesEmpty') + '</div>';
    return '<div class="hr-gl pv-hr">' + items.map(function (o) {
      return histRow(o.g, o.i, { chev: true });
    }).join('') + '</div>';
  }
  /* ---------------- profile page: art header, tabs, cards, rating chart ---------------- */
  function pvi(n) { return (window.hmi ? window.hmi(n) : icon(n)); }
  let pvTab = 'over';
  function pvRating() {
    const r = S.profile && S.profile.rating;
    return (typeof r === 'number' && r > 0) ? r : 500;
  }
  function pvLevel() {
    return Math.max(1, Math.min(99, Math.floor((pvRating() - 800) / 100) + 1));
  }
  function agoTxt(ts) {
    const d = Math.max(0, Date.now() - ts);
    const m = Math.floor(d / 60000);
    if (m < 1) return t('pvNow');
    if (m < 60) return t('pvMinAgo').replace('{n}', m);
    const h = Math.floor(m / 60);
    if (h < 24) return t('pvHourAgo').replace('{n}', h);
    const dd = Math.floor(h / 24);
    if (dd === 1) return t('histYesterday');
    if (dd < 30) return t('pvDayAgo').replace('{n}', dd);
    return fmtDate(ts).split(' · ')[0];
  }
  /* the rating line is real history only: every point is a rating the profile
     actually held. Fewer than two points draws a flat line, never an invented curve. */
  function pvSeries() {
    const h = (S.profile && S.profile.rHist) || [];
    const out = [];
    for (let i = 0; i < h.length; i++) {
      const v = h[i] && h[i].r;
      if (typeof v === 'number' && v > 0) out.push(v);
    }
    return out.slice(-14);
  }
  function pvChart() {
    const W = 340, H = 96, pad = 12;
    const s = pvSeries();
    let pts;
    if (s.length >= 2) {
      let lo = Math.min.apply(null, s), hi = Math.max.apply(null, s);
      if (hi - lo < 40) { const mid = (hi + lo) / 2; lo = mid - 20; hi = mid + 20; }
      const n = s.length;
      pts = s.map(function (v, i) {
        return [pad + (W - pad * 2) * (i / (n - 1)), H - pad - (H - pad * 2) * ((v - lo) / (hi - lo))];
      });
    } else {
      pts = [[pad, H / 2], [W - pad, H / 2]];
    }
    const flat = s.length < 2;
    const line = pts.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' ');
    const area = line + ' L' + (W - pad) + ' ' + H + ' L' + pad + ' ' + H + ' Z';
    const dots = flat ? '' : pts.map(function (q) {
      return '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="2.4"/>';
    }).join('');
    return '<div class="pvx-chart' + (flat ? ' flat' : '') + '"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="pvxFill" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#A06BFF" stop-opacity=".30"/>' +
        '<stop offset="1" stop-color="#A06BFF" stop-opacity="0"/></linearGradient></defs>' +
      '<g class="pvx-grid"><line x1="0" y1="24" x2="' + W + '" y2="24"/>' +
        '<line x1="0" y1="48" x2="' + W + '" y2="48"/>' +
        '<line x1="0" y1="72" x2="' + W + '" y2="72"/></g>' +
      (flat ? '' : '<path class="pvx-area" d="' + area + '" fill="url(#pvxFill)"/>') +
      '<path class="pvx-line' + (flat ? ' flat' : '') + '" d="' + line + '"/>' +
      '<g class="pvx-dots">' + dots + '</g></svg></div>';
  }
  function pvBars() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' +
      '<rect x="3" y="13" width="4" height="8" rx="1.4"/>' +
      '<rect x="10" y="8" width="4" height="13" rx="1.4"/>' +
      '<rect x="17" y="3" width="4" height="18" rx="1.4"/></svg>';
  }
  function pvRow(g) {
    const name = histName(g);
    const av = g.online
      ? '<span class="pvx-av2">' + esc(Array.from(name)[0] || '?') + '</span>'
      : '<span class="pvx-av2 pc">' + pieceMarkup('k', 'b') + '</span>';
    const d = (typeof g.rD === 'number' && g.rD !== 0)
      ? '<span class="pvx-rd ' + (g.rD > 0 ? 'up' : 'dn') + '">' + (g.rD > 0 ? '+' : '') + g.rD + '</span>' : '';
    const idx = games.indexOf(g);
    return '<button class="pvx-row" type="button" data-i="' + idx + '" aria-label="' + esc(name) + '">' + av +
      '<span class="pvx-when">' + agoTxt(g.ts) + '</span>' + d +
      '<span class="pvx-res ' + resultClass(g.result) + '">' + resultWord(g.result) + '</span></button>';
  }
  function pvOverview() {
    const p = S.profile;
    const list = savedGames().slice(0, 6);
    const wr = p.games ? Math.round((p.wins || 0) * 100 / p.games) : 0;
    const card = function (val, lbl, icn, cls) {
      return '<div class="pvx-card"><div class="pvx-cardTx"><span>' + lbl + '</span><b>' + val + '</b></div>' +
        '<span class="pvx-cardIc ' + cls + '">' + icn + '</span></div>';
    };
    let html = '<div class="pvx-cards">' +
      card(p.games || 0, t('pvxTotal'), pvBars(), 'bars') +
      card(wr + '%', t('pvWinRate'), '<i class="pvx-cup"></i>', 'gold') + '</div>';
    html += pvChart();
    html += '<div class="pvx-sec"><span>' + t('pvxRecent') + '</span>' +
      '<button class="pvx-all" id="pvAll" type="button">' + t('pvViewAll') + pvi('caret-left') + '</button></div>';
    html += list.length
      ? '<div class="pvx-rows">' + list.map(pvRow).join('') + '</div>'
      : '<div class="pvx-empty">' + t('frNoStats') + '</div>';
    return html;
  }
  function pvStats() {
    const p = S.profile;
    const list = savedGames();
    const avg = list.length ? Math.round(list.reduce(function (a, g) { return a + (g.moves || 0); }, 0) / list.length) : 0;
    const online = list.filter(function (g) { return g.online; }).length;
    const wr = p.games ? Math.round((p.wins || 0) * 100 / p.games) : 0;
    const tri = function (n, lbl, cls) {
      return '<div class="pvx-tri ' + cls + '"><b>' + n + '</b><span>' + lbl + '</span></div>';
    };
    const row = function (lbl, val) {
      return '<div class="pvx-kv"><span>' + lbl + '</span><b>' + val + '</b></div>';
    };
    return '<div class="pvx-tris">' +
        tri(p.wins || 0, t('wins'), 'w') + tri(p.draws || 0, t('draws'), 'd') + tri(p.losses || 0, t('losses'), 'l') +
      '</div>' +
      '<div class="pvx-kvs">' +
        row(t('pvWinRate'), wr + '%') +
        row(t('bestStreak'), p.best || 0) +
        row(t('pvxAvgLen'), avg + ' ' + t('movesCount')) +
        row(t('pvxOnlineN'), online) +
        row(t('pvxSavedN'), list.length) +
      '</div>';
  }
  function pvNav() {
    const item = function (id, icn, lbl, on) {
      return '<button class="hm-n' + (on ? ' on' : '') + '" type="button" id="' + id + '">' + pvi(icn) + '<span>' + lbl + '</span></button>';
    };
    return '<div class="navsp" aria-hidden="true"></div><nav class="hm-nav pvx-nav">' +
      item('pvNavHome', 'house-fill', t('hmNavHome')) +
      item('pvNavFriends', 'users-fill', t('hmNavFriends')) +
      item('pvNavMatch', 'trophy-fill', t('hmNavChal')) +
      item('pvNavAcc', 'user-fill', t('hmNavAcc'), true) + '</nav>';
  }
  /* the server owns the rating. Every change it reports is a real point: one
     entry for the chart, and the delta on the newest logged game. */
  function noteRating(r) {
    if (typeof r !== 'number' || !(r > 0)) return;
    const old = (typeof S.profile.rating === 'number' && S.profile.rating > 0) ? S.profile.rating : null;
    if (old === r) return;
    S.profile.rating = r;
    const h = S.profile.rHist || (S.profile.rHist = []);
    h.push({ t: Date.now(), r: r });
    if (h.length > 60) h.splice(0, h.length - 60);
    if (old !== null) {
      for (let i = 0; i < games.length; i++) {
        const g = games[i];
        if (g.ephemeral) continue;
        if (typeof g.rD === 'number') continue;
        if (Date.now() - (g.ts || 0) > 3600000) break;
        g.rD = r - old;
        try { saveGames(); } catch (e) {}
        break;
      }
    }
    saveProfile();
  }
  /* the name dialog: a small card over a blurred page, save or cancel only */
  function nameSheet() {
    if (document.querySelector('.pvx-modal')) return;
    const wrap = document.createElement('div');
    wrap.className = 'pvx-modal';
    wrap.innerHTML =
      '<div class="pvx-modal-bg"></div>' +
      '<div class="pvx-modal-card" role="dialog" aria-modal="true">' +
        '<div class="pvx-modal-t">' + t('pvxEditName') + '</div>' +
        '<input class="pvx-modal-in" id="pvxNameIn" type="text" maxlength="24" autocomplete="off" ' +
          'value="' + esc(S.profile.name || '') + '" aria-label="' + t('pvxEditName') + '">' +
        '<div class="pvx-modal-btns">' +
          '<button class="pvx-mb pri" id="pvxNameOk" type="button">' + t('pSave') + '</button>' +
          '<button class="pvx-mb" id="pvxNameNo" type="button">' + t('cancel') + '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    const inp = wrap.querySelector('#pvxNameIn');
    const ok = wrap.querySelector('#pvxNameOk');
    const no = wrap.querySelector('#pvxNameNo');
    const bg = wrap.querySelector('.pvx-modal-bg');
    const sync = function () { ok.disabled = !String(inp.value || '').trim(); };
    const close = function () { wrap.remove(); };
    const save = function () {
      const v = String(inp.value || '').trim();
      if (!v) return;
      S.profile.name = v.slice(0, 24);
      saveProfile();
      close();
      renderProfile();
    };
    inp.addEventListener('input', sync);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
    ok.addEventListener('click', save);
    no.addEventListener('click', close);
    bg.addEventListener('click', close);
    sync();
    setTimeout(function () { try { inp.focus(); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) {} }, 60);
  }
  function renderProfile() {
    const root = $('pvRoot');
    if (!root) return;
    const p = S.profile;
    const name = p.name || t('you');
    const tabs = [['over', t('pvxOverview')], ['stats', t('pvxStats')], ['ach', t('pfAch')]];
    const tabHtml = tabs.map(function (x) {
      return '<button class="pvx-tab' + (pvTab === x[0] ? ' on' : '') + '" type="button" data-t="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    const body = pvTab === 'stats' ? pvStats()
      : (pvTab === 'ach' ? '<div class="pvx-ach">' + achSectionHtml() + '</div>' : pvOverview());
    root.innerHTML =
      '<div class="pvx-top">' +
        '<label class="pvx-cam" for="pvFile" aria-label="' + t('uploadPhoto') + '">' + icon('camera') + '</label>' +
        '<label class="pvx-avwrap" for="pvFile">' +
          '<span class="pvx-av">' + avatarInner() + '</span>' +
          '<i class="pvx-dot"></i>' +
        '</label>' +
        '<input type="file" id="pvFile" accept="image/*" class="hidden-file">' +
        '<div class="pvx-name"><span>' + esc(name) + '</span>' +
          '<button class="pen-chip" id="pvEdit" type="button" aria-label="' + t('pvxEditName') + '">' + (window.hmi ? window.hmi('pencil-simple-fill') : icon('pencil')) + '</button></div>' +
        '<div class="pvx-on"><i></i>' + t('pvxOnline') + '</div>' +
        '<div class="pvx-lr"><span class="pvx-rank">' + t('hmRank') + ' <b>' + pvRating() + '</b></span></div>' +
      '</div>' +
      '<div class="pvx-tabs">' + tabHtml + '</div>' +
      '<div class="pvx-body">' + body + '</div>' +
      pvNav();

    const edit = root.querySelector('#pvEdit');
    if (edit) edit.addEventListener('click', function () { nameSheet(); });
    root.querySelectorAll('.pvx-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        const v = b.getAttribute('data-t');
        if (!v || v === pvTab) return;
        pvTab = v;
        const y = window.scrollY;
        renderProfile();
        window.scrollTo(0, y);
      });
    });
    const all = root.querySelector('#pvAll');
    if (all) all.addEventListener('click', function () { showGames(); });
    root.querySelectorAll('.pvx-row').forEach(function (b) {
      b.addEventListener('click', function () {
        const i = Number(b.getAttribute('data-i'));
        if (i >= 0) openSavedGame(i);
      });
    });
    const nb = root.querySelector('#pvNavHome');
    if (nb) nb.addEventListener('click', function () { showView('home'); });
    const nf = root.querySelector('#pvNavFriends');
    if (nf) nf.addEventListener('click', function () { showFriendsPage(); });
    const nm = root.querySelector('#pvNavMatch');
    if (nm) nm.addEventListener('click', function () { showChalPage(); });
    const file = root.querySelector('#pvFile');
    if (file) {
      file.addEventListener('change', function () {
        const f = this.files && this.files[0];
        if (!f) return;
        const fr = new FileReader();
        fr.onload = function () {
          const img = new Image();
          img.onload = function () {
            const c = document.createElement('canvas'); c.width = 160; c.height = 160;
            const g = c.getContext('2d');
            const m = Math.min(img.width, img.height);
            g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 160, 160);
            try { S.profile.avatar = 'img:' + c.toDataURL('image/jpeg', 0.82); } catch (e) { return; }
            saveProfile();
            renderProfile();
            renderPlayers();
          };
          img.src = fr.result;
        };
        fr.readAsDataURL(f);
      });
    }
  }

  function showProfilePage() { pvTab = 'over'; renderProfile(); showView('profile'); }

  function showProfile() {
    const p = S.profile;
    const chip = function (cls, ic, txt) {
      return '<span class="pe-chip ' + cls + '">' + icon(ic) + '<b>' + esc(txt) + '</b></span>';
    };
    const linkRow = function (id, key, right, valId) {
      return '<button class="arch-row" id="' + id + '" type="button">' +
        '<span class="field-label">' + t(key) + '</span>' +
        '<span class="field-sub"' + (valId ? ' id="' + valId + '"' : '') + '>' + right + '</span></button>';
    };
    let acctVal = t('homeLogin');
    if (signedIn()) {
      try { acctVal = Cloud.mail() || t('acctSynced'); } catch (e) { acctVal = t('acctSynced'); }
    }
    const body =
      '<div class="pe-head">' +
        '<div class="pe-avwrap">' +
          '<div class="prof-av" id="profAv">' + avatarInner() + '</div>' +
          '<label class="pe-cam" id="profUpload" for="profFile" aria-label="' + t('uploadPhoto') + '">' + icon('camera') + '</label>' +
          '<input type="file" id="profFile" accept="image/*" class="hidden-file">' +
        '</div>' +
        '<div class="pe-idbox">' +
          '<div class="pe-name" id="peName">' + esc(p.name) + '</div>' +
          '<div class="pe-chips">' +
            chip('lvl', 'trophy', levelName()) +
            '<span class="pe-chip cty">' + (flagOf(p.country) || icon('globe')) + '<b>' + esc(countryName(p.country)) + '</b></span>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="pe-sec"><span>' + t('pDetails') + '</span><i></i></div>' +
      '<div class="pe-field"><label class="pe-lab" for="pfName">' + t('pName') + '</label>' +
        '<input class="tin" id="pfName" maxlength="24" value="' + esc(p.name) + '" placeholder="' + t('pNamePh') + '"></div>' +
      '<div class="pe-field"><label class="pe-lab" for="pfCountry">' + t('pCountry') + '</label>' +
        '<select class="tin" id="pfCountry">' + COUNTRIES.map(function (c) {
          const fl = flagChars(c[0]);
          return '<option value="' + c[0] + '"' + (p.country === c[0] ? ' selected' : '') + '>' + (fl ? fl + ' ' : '') + (S.lang === 'ar' ? c[1] : c[2]) + '</option>';
        }).join('') + '</select></div>' +
      '<div class="pe-field"><label class="pe-lab" for="pfBio">' + t('pBio') + '</label>' +
        '<textarea class="tin tarea pe-tarea" id="pfBio" maxlength="140" placeholder="' + t('pBioPh') + '">' + esc(p.bio) + '</textarea></div>' +

      '<div class="pe-sec"><span>' + t('frYourId') + '</span><i></i></div>' +
      '<div class="pe-idrow">' +
        '<span class="pe-idv pid-val" id="peIdv">' + esc(p.pid || '—') + '</span>' +
        '<button class="pe-ico" id="pfCopyId" type="button" aria-label="' + t('frCopy') + '">' + icon('copy') + '</button>' +
        '<button class="pe-ico" id="pfShare" type="button" aria-label="' + t('frShare') + '">' + icon('share') + '</button>' +
      '</div>' +

      '<div class="pe-sec"><span>' + t('pfRecord') + '</span><i></i></div>' +
      '<div id="pfRec" class="pe-rec"><div class="fr-empty">…</div></div>' +

      '<div class="pe-links">' +
        linkRow('pfGames', 'gamesTitle', savedGames().length, 'pfGamesVal') +
        linkRow('pfFriends', 'friends', '0', 'pfFriendsVal') +
        linkRow('pfAcct', 'acctSettings', esc(acctVal), 'pfAcctVal') +
      '</div>';
    openModal(t('profileTitle'), body,
      '<button class="btn primary pe-done" data-close="1" type="button">' + t('done') + '</button>',
      function (root) {
        ensurePid().then(function (v) {
          if (!v) return;
          const el = root.querySelector('#peIdv');
          if (el) el.textContent = v;
        });
        const recBox = root.querySelector('#pfRec');
        if (recBox) {
          if (signedIn() && Cloud.ready() && Cloud.signedIn()) {
            Cloud.myGames(60).then(function (gs) { recBox.innerHTML = recHtml(gs || []); })
              .catch(function () { recBox.innerHTML = '<div class="fr-empty">' + t('frNoStats') + '</div>'; });
          } else {
            recBox.innerHTML = '<div class="fr-empty">' + t('frNoStats') + '</div>';
          }
        }
        const frVal = root.querySelector('#pfFriendsVal');
        if (frVal) {
          if (signedIn() && typeof Cloud !== 'undefined' && Cloud.ready() && Cloud.signedIn()) {
            Cloud.friendsList().then(function (list) {
              const el = root.querySelector('#pfFriendsVal');
              if (el) el.textContent = (list || []).length;
            }).catch(function () {});
          }
        }
        const pg = root.querySelector('#pfGames');
        if (pg) pg.addEventListener('click', function () { closeModal(); setTimeout(showGames, 120); });
        const pfr = root.querySelector('#pfFriends');
        if (pfr) pfr.addEventListener('click', function () { closeModal(); setTimeout(showFriends, 120); });
        if (root.querySelector('#pfCopyId')) {
          root.querySelector('#pfCopyId').addEventListener('click', function () {
            const v = S.profile.pid || '';
            if (!v) { idNeedSheet(); return; }
            copyOut(v, 'frCopied');
          });
        }
        if (root.querySelector('#pfShare')) {
          root.querySelector('#pfShare').addEventListener('click', function () { shareId(); });
        }
        if (root.querySelector('#pfAcct')) {
          root.querySelector('#pfAcct').addEventListener('click', function () {
            closeModal();
            setTimeout(signedIn() ? showAccount : showAuth, 140);
          });
        }
        root.querySelector('#profFile').addEventListener('change', function () {
          const f = this.files && this.files[0];
          if (!f) return;
          const fr = new FileReader();
          fr.onload = function () {
            const img = new Image();
            img.onload = function () {
              const c = document.createElement('canvas'); c.width = 160; c.height = 160;
              const g = c.getContext('2d');
              const m = Math.min(img.width, img.height);
              g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 160, 160);
              try { S.profile.avatar = 'img:' + c.toDataURL('image/jpeg', 0.82); } catch (e) { return; }
              saveProfile();
              const av = $('profAv');
              if (av) av.innerHTML = avatarInner();
              renderPlayers();
            };
            img.src = fr.result;
          };
          fr.readAsDataURL(f);
        });
        /* the header preview follows the name field while typing */
        const nmIn = root.querySelector('#pfName'), nmOut = root.querySelector('#peName');
        if (nmIn && nmOut) {
          nmIn.addEventListener('input', function () { nmOut.textContent = (this.value || '').trim() || t('pNamePh'); });
        }
        /* closing wipes the fields, so keep a draft of what he typed */
        const draft = { name: S.profile.name, country: S.profile.country, bio: S.profile.bio };
        const readDraft = function () {
          const nmEl = root.querySelector('#pfName'), cyEl = root.querySelector('#pfCountry'), biEl = root.querySelector('#pfBio');
          if (nmEl) draft.name = (nmEl.value || '').trim().slice(0, 24);
          if (cyEl) draft.country = cyEl.value;
          if (biEl) draft.bio = (biEl.value || '').trim().slice(0, 140);
        };
        const saveNow = function () {
          if (draft.name === S.profile.name && draft.country === S.profile.country && draft.bio === S.profile.bio) return;
          S.profile.name = draft.name;
          S.profile.country = draft.country;
          S.profile.bio = draft.bio;
          saveProfile();
          renderPlayers();
          if (S.view === 'profile') renderProfile();
          toast(t('acctSaved'));
        };
        let tId = null;
        const queue = function () { readDraft(); clearTimeout(tId); tId = setTimeout(saveNow, 700); };
        ['#pfName', '#pfBio'].forEach(function (sel) {
          const el = root.querySelector(sel);
          if (el) el.addEventListener('input', queue);
        });
        const cs = root.querySelector('#pfCountry');
        if (cs) cs.addEventListener('change', queue);
        /* every way out of the sheet saves first (the scrim, the X and تم all carry data-close) */
        root.querySelectorAll('[data-close]').forEach(function (b) {
          b.addEventListener('click', function () { clearTimeout(tId); readDraft(); saveNow(); });
        });
      });
  }

  function showExit() {
    openModal(t('exitTitle'),
      '<div class="exit-body">' + t('exitBody') + '</div>',
      '<button class="btn primary" data-close="1" type="button">' + t('cancel') + '</button>' +
      '<button class="btn danger" id="exitYes" type="button">' + t('exitYes') + '</button>',
      function (root) {
        root.querySelector('#exitYes').addEventListener('click', function () {
          closeModal();
          try { Music.pause(); } catch (e) {}
          try { SoundSystem.setEnabled(false); } catch (e) {}
          try { window.close(); } catch (e) {}
          setTimeout(function () {
            if (!window.closed) {
              $('byeBtn').innerHTML = icon('play') + '<span>' + t('byeBack') + '</span>';
              $('bye').classList.add('show');
            }
          }, 260);
        });
      });
  }

  /* ---------------- new game flow ----------------
     one sheet: the time line, the start button and a one-tap quick start at the
     top, then the game types, then side and difficulty. The time itself lives on
     its own sheet, grouped by how long a game takes. */
  const NG = { type: 'ai', color: 'w', diff: 'mid', clockMin: 0, clockInc: 0, init: false };

  /* one fixed opening per calendar day: the same line for everyone, new at midnight */
  const OPENING_POOL = ['e4 e5 Nf3 Nc6 Bc4', 'e4 e5 Nf3 Nc6 Bb5', 'e4 c5 Nf3 Nc6 d4', 'e4 e6',
                        'e4 c6', 'e4 d5', 'd4 d5 c4', 'd4 Nf6 c4 g6 Nc3 Bg7', 'c4', 'd4 f5'];

  /* the day's line: the side alternates every calendar day (today white, tomorrow
     black, ...) and the opening itself changes every two days, so the daily game
     is never the same side two days running and the opening is always played whole */
  function dayNumber() {
    const d = new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }
  function openingSide() {
    return (dayNumber() % 2 === 0) ? 'w' : 'b';
  }
  function openingOfDay() {
    const side = openingSide();
    const day = dayNumber();
    const pool = OPENING_POOL.filter(function (s) { return openingTurn(s) === side; });
    const sans = pool[Math.floor(day / 2) % pool.length];
    const nm = OPENINGS[sans] || ['', ''];
    return { sans: sans, ar: nm[0], en: nm[1], side: side };
  }
  /* the side to move after the line, worked out on the engine's own legal moves */
  function openingTurn(sans) {
    let pos = E.parseFen(E.START);
    const list = sans.split(' ');
    for (let i = 0; i < list.length; i++) {
      const legal = E.legalMoves(pos);
      let hit = null;
      for (let k = 0; k < legal.length; k++) { if (toSAN(legal[k], pos) === list[i]) { hit = legal[k]; break; } }
      if (!hit) break;
      pos = E.applyMove(pos, hit);
    }
    return pos.turn;
  }

  function ngTimeText(min, inc) {
    if (!min) return t('ngNoClock');
    let out = min + ' ' + t('ngMin');
    if (inc) out += ' + ' + inc + ' ' + t('ngSec');
    return out;
  }
  function ngSideText(v) { return v === 'b' ? t('black') : (v === 'r' ? t('random') : t('white')); }
  function ngDiffText(v) { return v === 'easy' ? t('easy') : (v === 'hard' ? t('hard') : t('medium')); }

  function showNewGame() {
    if (S.net) Online.leave();
    if (!NG.init) {
      const saved = S.ngSaved;
      if (saved) {
        if (saved.type) NG.type = saved.type;
        if (saved.color) NG.color = saved.color;
        if (saved.diff) NG.diff = saved.diff;
        if (typeof saved.clockMin === 'number') NG.clockMin = saved.clockMin;
        if (typeof saved.clockInc === 'number') NG.clockInc = saved.clockInc;
      } else {
        NG.diff = S.diff || 'mid'; NG.clockMin = S.clockMin || 0; NG.clockInc = S.clockInc || 0;
      }
      NG.init = true;
    }
    const chev = S.lang === 'ar' ? '\u2039' : '\u203a';
    const od = openingOfDay();
    const odName = S.lang === 'en' ? od.en : od.ar;
    const typeRow = function (id, ic, label, sub) {
      return '<button class="ng-type' + (NG.type === id ? ' on' : '') + '" type="button" data-type="' + id + '">' +
        '<span class="ng-type-ic">' + icon(ic) + '</span>' +
        '<span class="ng-type-tx"><span class="ng-type-lbl">' + label + '</span>' +
          (sub ? '<span class="ng-type-sub">' + sub + '</span>' : '') + '</span>' +
        '<span class="ng-type-mark">' + (NG.type === id ? icon('check') : '') + '</span></button>';
    };
    const body =
      '<button class="ng-time" id="ngTime" type="button">' +
        '<span class="ng-time-ic">' + icon(NG.clockMin ? 'clock' : 'clockOff') + '</span>' +
        '<span class="ng-time-lbl">' + t('ngTime') + '</span>' +
        '<span class="ng-time-val">' + ngTimeText(NG.clockMin, NG.clockInc) + '</span>' +
        '<span class="ng-time-chev">' + icon('arrow') + '</span>' +
      '</button>' +
      '<button class="ng-start" id="ngStart" type="button">' + t('ngStart') + '</button>' +
      '<button class="ng-quick" id="ngQuick" type="button">' + icon('zap') +
        '<span>' + t('ngQuick') + '</span></button>' +
      '<div class="ng-last">' + t('ngLast') + ': <b>' + ngTimeText(NG.clockMin, NG.clockInc) + '</b> · ' +
        ngDiffText(NG.diff) + ' · ' + ngSideText(NG.color) + '</div>' +
      '<div class="ng-sec"><span>' + t('ngType') + '</span></div>' +
      '<div class="ng-types">' +
        typeRow('ai', 'play', t('ngVsComputer')) +
        typeRow('friend', 'user', t('ngVsFriend')) +
        typeRow('online', 'globe', t('ngOnline')) +
        typeRow('opening', 'star', t('ngToday'), odName + ' · ' + (od.side === 'w' ? t('white') : t('black'))) +
      '</div>' +
      '<div class="ng-fields" id="ngFields"' + (NG.type === 'friend' ? ' hidden' : '') + '>' +
        '<div class="field" id="ngSideField"' + (NG.type === 'opening' ? ' style="display:none"' : '') + '><div><div class="field-label">' + t('side') + '</div></div>' +
          segHtml('segSide', [{ v: 'w', l: t('white') }, { v: 'b', l: t('black') }, { v: 'r', l: t('random') }], NG.color) + '</div>' +
        '<div class="field"><div><div class="field-label">' + t('difficulty') + '</div></div>' +
          segHtml('segDiff', [{ v: 'easy', l: t('easy') }, { v: 'mid', l: t('medium') }, { v: 'hard', l: t('hard') }], NG.diff) + '</div>' +
      '</div>' +
      '<div class="ng-hint" id="ngHint"' + (NG.type === 'friend' ? '' : ' hidden') + '>' + t('ngFriendHint') + '</div>';
    openModal(t('newGameTitle'), body, '', function (root) {
      root.querySelector('#ngTime').addEventListener('click', showTimeSheet);
      root.querySelectorAll('.ng-type').forEach(function (b) {
        b.addEventListener('click', function () {
          NG.type = b.getAttribute('data-type');
          root.querySelectorAll('.ng-type').forEach(function (x) {
            x.classList.toggle('on', x === b);
            const mk = x.querySelector('.ng-type-mark');
            if (mk) mk.innerHTML = (x === b) ? icon('check') : '';
          });
          const f = root.querySelector('#ngFields'), h = root.querySelector('#ngHint');
          const friend = NG.type === 'friend';
          if (f) f.hidden = friend;
          if (h) h.hidden = !friend;
          const sf = root.querySelector('#ngSideField');
          if (sf) sf.style.display = (NG.type === 'opening') ? 'none' : '';
        });
      });
      bindSeg(root, 'segSide', function (v) { NG.color = v; });
      bindSeg(root, 'segDiff', function (v) { NG.diff = v; });
      const remember = function () {
        S.ngSaved = { type: NG.type, color: NG.color, diff: NG.diff, clockMin: NG.clockMin, clockInc: NG.clockInc };
        S.diff = NG.diff; S.clockMin = NG.clockMin; S.clockInc = NG.clockInc;
        savePrefs();
      };
      root.querySelector('#ngQuick').addEventListener('click', function () {
        NG.type = 'ai'; NG.clockMin = 3; NG.clockInc = 0;
        remember();
        closeModal();
        newGame({ color: NG.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : NG.color,
                  diff: NG.diff, clockMin: 3, clockInc: 0 });
      });
      root.querySelector('#ngStart').addEventListener('click', function () {
        closeModal();
        if (NG.type === 'online') { Online.open(); return; }
        if (NG.type === 'opening') {
          remember();
          newGame({ color: od.side, diff: NG.diff, clockMin: NG.clockMin, clockInc: NG.clockInc,
                    preload: od.sans.split(' ') });
          return;
        }
        remember();
        const color = NG.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : NG.color;
        newGame({ color: color, diff: NG.diff, clockMin: NG.clockMin, clockInc: NG.clockInc,
                  local: NG.type === 'friend', autoFlip: NG.type === 'friend' });
      });
    }, { logo: true });
  }

  /* kept for the old callers: the play menu and the new-game sheet are one screen now */
  function showPlayMenu() { showNewGame(); }

  function showTimeSheet() {
    const cats = [
      { k: 'ngBullet', opts: [[1, 0], [1, 1], [2, 1]] },
      { k: 'ngBlitz', opts: [[3, 0], [3, 2], [5, 0]] },
      { k: 'ngRapid', opts: [[10, 0], [15, 0], [20, 0], [30, 0]] }
    ];
    const pill = function (m, i) {
      return '<button class="tg-pill' + ((NG.clockMin === m && NG.clockInc === i) ? ' on' : '') + '" type="button"' +
        ' data-m="' + m + '" data-i="' + i + '">' + (i ? m + '+' + i : m + ' ' + t('ngMin')) + '</button>';
    };
    let html = '<button class="tg-pill tg-noclk' + (NG.clockMin ? '' : ' on') + '" type="button" data-m="0" data-i="0">' +
      icon('clockOff') + '<span>' + t('ngNoClock') + '</span></button>';
    cats.forEach(function (c) {
      html += '<div class="tg-cat"><span>' + t(c.k) + '</span></div>' +
        '<div class="tg-grid' + (c.opts.length > 3 ? ' four' : '') + '">' + c.opts.map(function (o) { return pill(o[0], o[1]); }).join('') + '</div>';
    });
    html += '<div class="tg-cat"><span>' + t('ngCustom') + '</span></div>' +
      '<div class="tg-custom">' +
        '<div class="tg-row"><span>' + t('ngStartTime') + '</span>' +
          '<span class="tg-row-val" id="tgMinVal">' + (NG.clockMin || 0) + ' ' + t('ngMin') + '</span></div>' +
        '<input class="slider" id="tgMin" type="range" min="0" max="120" step="1" value="' + (NG.clockMin || 0) + '">' +
        '<div class="tg-row"><span>' + t('ngIncrement') + '</span>' +
          '<span class="tg-row-val" id="tgIncVal">' + (NG.clockInc || 0) + ' ' + t('ngSec') + '</span></div>' +
        '<input class="slider" id="tgInc" type="range" min="0" max="60" step="1" value="' + (NG.clockInc || 0) + '">' +
      '</div>';
    openModal(t('ngPickTime'), html,
      '<button class="btn primary" id="tgDone" type="button">' + t('done') + '</button>',
      function (root) {
        const syncPills = function () {
          root.querySelectorAll('.tg-pill').forEach(function (b) {
            b.classList.toggle('on', Number(b.getAttribute('data-m')) === NG.clockMin && Number(b.getAttribute('data-i')) === NG.clockInc);
          });
        };
        /* the bar fills from its start (the right edge, RTL) up to the thumb */
        const paintFill = function (el, max) {
          if (!el) return;
          const v = Math.max(0, Math.min(max, Number(el.value) || 0));
          el.style.setProperty('--fill', Math.round(v / max * 100) + '%');
        };
        const paintVals = function () {
          root.querySelector('#tgMinVal').textContent = (NG.clockMin || 0) + ' ' + t('ngMin');
          root.querySelector('#tgIncVal').textContent = (NG.clockInc || 0) + ' ' + t('ngSec');
          paintFill(root.querySelector('#tgMin'), 120);
          paintFill(root.querySelector('#tgInc'), 60);
        };
        root.querySelectorAll('.tg-pill').forEach(function (b) {
          b.addEventListener('click', function () {
            NG.clockMin = Number(b.getAttribute('data-m'));
            NG.clockInc = Number(b.getAttribute('data-i'));
            root.querySelector('#tgMin').value = NG.clockMin;
            root.querySelector('#tgInc').value = NG.clockInc;
            paintVals(); syncPills();
          });
        });
        const mi = root.querySelector('#tgMin'), ic = root.querySelector('#tgInc');
        mi.addEventListener('input', function () { NG.clockMin = Number(mi.value); paintVals(); syncPills(); });
        ic.addEventListener('input', function () { NG.clockInc = Number(ic.value); paintVals(); syncPills(); });
        paintVals();
        /* back to the new-game sheet, both from «تم» and from the sheet's own close */
        const back = function () { closeModal(); setTimeout(showNewGame, 70); };
        root.querySelector('#tgDone').addEventListener('click', back);
        root.querySelector('.sheet-close').addEventListener('click', back);
      });
    Nav.replaceTop(function () { closeModalRaw(); setTimeout(showNewGame, 70); });
  }

  /* kept for the old callers: the play menu and the new-game sheet are one screen now */
  function showPlayMenu() { showNewGame(); }

  let endTimer = null;

  const CROWN_SVG = '<svg viewBox="0 0 64 64" class="crown" aria-hidden="true">' +
    '<defs><linearGradient id="crG" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#FFF6D6"/><stop offset=".55" stop-color="#F5C453"/><stop offset="1" stop-color="#B97E1C"/>' +
    '</linearGradient></defs>' +
    '<path d="M8 44 L4 15 L20 28 L32 7 L44 28 L60 15 L56 44 Z" fill="url(#crG)" stroke="#8A5B12" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<rect x="8" y="46" width="48" height="9" rx="3" fill="url(#crG)" stroke="#8A5B12" stroke-width="1.6"/>' +
    '<circle cx="32" cy="7" r="4" fill="#FFF6D6" stroke="#8A5B12" stroke-width="1.3"/>' +
    '<circle cx="4" cy="15" r="3" fill="#FFF6D6" stroke="#8A5B12" stroke-width="1.2"/>' +
    '<circle cx="60" cy="15" r="3" fill="#FFF6D6" stroke="#8A5B12" stroke-width="1.2"/>' +
    '</svg>';

  /* the loser's crown, cracked and with a piece gone; the draw's balance.
     Both drawn here for this project, nothing traced from another app. */
  /* 3D icons come from a licensed pack, not drawn by hand (Fluent Emoji 3D, MIT — CREDITS.txt) */
  const A3 = function (n, cls) {
    const src = n.indexOf('.') > 0 ? n : n + '.png';
    return '<img class="a3' + (cls ? ' ' + cls : '') + '" src="' + src + '" alt="" aria-hidden="true">';
  };
  const BROKEN_SVG = '<svg viewBox="0 0 64 64" class="broken" aria-hidden="true">' +
    '<defs><linearGradient id="bkG" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#FFB0BE"/><stop offset=".55" stop-color="#E0576B"/><stop offset="1" stop-color="#8E1E2F"/>' +
    '</linearGradient></defs>' +
    '<path d="M8 44 L4 15 L20 28 L32 7 L44 28 L60 15 L56 44 Z" fill="url(#bkG)" stroke="#7E2438" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<rect x="8" y="46" width="48" height="9" rx="3" fill="url(#bkG)" stroke="#7E2438" stroke-width="1.6"/>' +
    '<path d="M43 27 L62 12 L58 46 L47 46 Z" fill="#1b0f2e" opacity=".92"/>' +
    '<path d="M33 8 L30 21 L37 25 L31 38 L34 46" fill="none" stroke="#1b0f2e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
  const SCALE_SVG = '<svg viewBox="0 0 64 64" class="scale" aria-hidden="true">' +
    '<defs><linearGradient id="scG" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#F6F3FF"/><stop offset=".55" stop-color="#C9C4D6"/><stop offset="1" stop-color="#8A8699"/>' +
    '</linearGradient></defs>' +
    '<circle cx="32" cy="11" r="4" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.2"/>' +
    '<rect x="29.6" y="14" width="4.8" height="38" rx="2.4" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.1"/>' +
    '<rect x="10" y="17" width="44" height="4.6" rx="2.3" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.1"/>' +
    '<path d="M10 21.6 L4 34 h12 Z" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.1" stroke-linejoin="round"/>' +
    '<path d="M54 21.6 L48 34 h12 Z" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.1" stroke-linejoin="round"/>' +
    '<rect x="21" y="50" width="22" height="5" rx="2.5" fill="url(#scG)" stroke="#6E6A7C" stroke-width="1.1"/>' +
    '</svg>';
  const HEART_SVG = '<svg viewBox="0 0 64 64" class="heart" aria-hidden="true">' +
    '<defs><linearGradient id="hrG" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#FF9DAE"/><stop offset=".55" stop-color="#E0576B"/><stop offset="1" stop-color="#8E1E2F"/>' +
    '</linearGradient></defs>' +
    '<path d="M32 56C32 56 6 40.5 6 24.5C6 15.4 13.4 8 22.5 8C27.6 8 30.9 10.6 32 12.4C33.1 10.6 36.4 8 41.5 8C50.6 8 58 15.4 58 24.5C58 40.5 32 56 32 56Z" ' +
    'fill="url(#hrG)" stroke="#7E2438" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M20 20C17 22 15.5 25 16 28" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.2" stroke-linecap="round"/>' +
    '<path d="M32 12.4 L27 20.5 L35 26.5 L28.5 33.5 L35.5 40.5 L29.5 47.5 L32 56" fill="none" stroke="#7E2438"' +
    ' stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>' +
    '</svg>';

  /* the winner's confetti: a short burst on its own canvas, nothing kept
     once it falls */
  let confettiRaf = null;
  function stopConfetti() {
    if (confettiRaf) { cancelAnimationFrame(confettiRaf); confettiRaf = null; }
    const cv = $('endConfetti');
    if (cv && cv.getContext) { try { cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); } catch (e) {} }
  }
  function runConfetti() {
    const es = $('endScreen');
    if (!es) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cv = $('endConfetti');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'endConfetti';
      cv.className = 'end-confetti';
      es.appendChild(cv);
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = es.clientWidth || window.innerWidth;
    const H = es.clientHeight || window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement);
    const tok = function (n, d) { return (cs.getPropertyValue(n) || '').trim() || d; };
    const colors = [tok('--c-f5c453', '#F5C453'), tok('--c-f3d27e', '#FFF6D6'), tok('--c-c4b5fd', '#C4B5FD'), tok('--c-8b5cf6', '#8B5CF6'), '#FFFFFF', tok('--c-f5c453', '#E9B949')];
    const parts = [];
    for (let i = 0; i < 130; i++) {
      parts.push({
        x: W * (0.5 + (Math.random() - 0.5) * 0.72),
        y: H * (0.34 + Math.random() * 0.1),
        vx: (Math.random() - 0.5) * 7,
        vy: -3.6 - Math.random() * 6.6,
        w: 4 + Math.random() * 5, h: 3 + Math.random() * 6,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.32,
        c: colors[(Math.random() * colors.length) | 0]
      });
    }
    if (confettiRaf) cancelAnimationFrame(confettiRaf);
    const t0 = performance.now();
    let last = t0;
    function frame(now) {
      const dt = Math.min(2.4, (now - last) / 16.67) || 1;
      last = now;
      g.clearRect(0, 0, W, H);
      let alive = 0;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.vy += 0.24 * dt;
        p.vx *= 0.995;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > H + 40) continue;
        alive++;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.c;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
      }
      if (alive > 0 && now - t0 < 5200) confettiRaf = requestAnimationFrame(frame);
      else { g.clearRect(0, 0, W, H); confettiRaf = null; }
    }
    confettiRaf = requestAnimationFrame(frame);
  }

  /* a draw is its own ending: two equal circles, no winner's crown */
  const DRAW_SVG = '<svg viewBox="0 0 64 64" class="drawsign" aria-hidden="true">' +
    '<circle class="dr-a" cx="25" cy="32" r="14.5" fill="none" stroke="currentColor" stroke-width="3.4"/>' +
    '<circle class="dr-b" cx="39" cy="32" r="14.5" fill="none" stroke="currentColor" stroke-width="3.4"/>' +
    '</svg>';

  let endOrigin = 'game';

  function hideEnd() {
    kingTok++;
    clearTimeout(endTimer);
    stopConfetti();
    const es = $('endScreen');
    if (!es) return;
    es.classList.remove('show', 'mate', 'card', 'winner', 'loser', 'draw');
    es.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('end-open');
  }

  /* ---------------- the king's verdict ---------------- */
  let kingTok = 0, kingCls = null, kingAcc = null;

  /* the real facts of this game, nothing invented: material lead after every
     ply from the actual boards, plus whatever the engine managed to grade */
  function kingCtx() {
    const color = S.playerColor === 'b' ? 'b' : 'w';
    const mat = [0];
    S.history.forEach(function (h) {
      const b = (h.stateAfter && h.stateAfter.board) ? h.stateAfter.board : null;
      let w = 0, k = 0;
      if (b) for (let i = 0; i < b.length; i++) {
        const pc = b[i]; if (!pc) continue;
        const v = VAL[String(pc).toLowerCase()] || 0;
        if (pc === String(pc).toUpperCase()) w += v; else k += v;
      }
      let lead = w - k;
      if (color === 'b') lead = -lead;
      if (lead > 9000) lead = 9000; else if (lead < -9000) lead = -9000;
      mat.push(lead);
    });
    const sans = S.history.map(function (h) { return h.san; });
    return {
      lang: S.lang, result: S.result || 'draw', reason: S.endReason || '', color: color,
      sans: sans, mat: mat,
      durationSec: S.t0 ? Math.max(1, Math.round((Date.now() - S.t0) / 1000)) : null,
      acc: kingAcc, cls: kingCls, opening: openingName(sans)
    };
  }

  function kingPaint(waiting) {
    const row = $('kingRow'), open = $('kingOpen');
    if (!row || !open) return;
    if (isLocal() || !S.history.length || typeof King === 'undefined') {
      row.hidden = true; open.hidden = true; return;
    }
    const ar = S.lang === 'ar';
    const v = King.verdict(kingCtx());
    row.hidden = false;
    const av = $('kingAv');
    if (av) {
      if (!av.firstChild) av.innerHTML = '<span class="av-piece">' + pieceMarkup('k', 'w') + '</span>';
      av.setAttribute('aria-label', t('kingSays'));
    }
    /* he asked for the king's sentence to go: the bubble is the numbers only.
       v.line is still computed in king.js but nothing renders it now. */
    const grid = $('kingChips');
    grid.classList.toggle('four', v.chips.length > 2);
    grid.innerHTML = v.chips.map(function (c) {
      return '<span class="kchip"><b>' + c.v + '</b>' + c.k + '</span>';
    }).join('');
    const bits = [];
    if (v.opening) bits.push((ar ? 'البداية: ' : 'Opening: ') + v.opening);
    if (waiting) bits.push(t('kingReview'));
    open.textContent = bits.join(' · ');
    open.hidden = !bits.length;
    open.classList.toggle('wait', !!waiting);
  }

  /* grade the moves in the background; the line upgrades when it lands */
  function kingReview() {
    const tok = ++kingTok;
    const plies = S.history.map(function (h) { return { f: h.move.from, t: h.move.to, san: h.san }; });
    if (plies.length < 2 || plies.length > 160) { kingPaint(false); return; }
    const g = { plies: plies };
    setTimeout(function () {
      if (tok !== kingTok) return;
      runAnalysis(g, function () {}, function (vals, posList) {
        if (tok !== kingTok) return;
        const an = computeAnalysis(g, vals, posList);
        kingCls = an.cls;
        kingAcc = { my: S.playerColor === 'w' ? an.accW : an.accB, op: S.playerColor === 'w' ? an.accB : an.accW };
        kingPaint(false);
      });
    }, 800);
  }

  /* a laurel branch drawn here, one shape mirrored for the other side */
  const LAUREL_SVG = '<svg viewBox="0 0 40 64" aria-hidden="true">' +
    '<path d="M30 62C14 54 8 40 12 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<g fill="currentColor" stroke="none">' +
    '<ellipse cx="9" cy="20" rx="3.2" ry="6" transform="rotate(-28 9 20)"/>' +
    '<ellipse cx="20" cy="15" rx="3.2" ry="6" transform="rotate(28 20 15)"/>' +
    '<ellipse cx="7" cy="32" rx="3.2" ry="6.2" transform="rotate(-16 7 32)"/>' +
    '<ellipse cx="19" cy="29" rx="3.2" ry="6.2" transform="rotate(34 19 29)"/>' +
    '<ellipse cx="10" cy="44" rx="3.2" ry="6.2" transform="rotate(-4 10 44)"/>' +
    '<ellipse cx="23" cy="43" rx="3.2" ry="6.2" transform="rotate(40 23 43)"/>' +
    '<ellipse cx="18" cy="54" rx="3.2" ry="6" transform="rotate(16 18 54)"/>' +
    '<ellipse cx="29" cy="55" rx="3.2" ry="6" transform="rotate(46 29 55)"/>' +
    '</g></svg>';

  /* the numbers on the end card are the game's own: moves and time now, the
     accuracy and the blunder count once the engine has graded the game */
  function endStatPaint(cls, acc) {
    const mine = S.history.filter(function (h, i) {
      return (i % 2 === 0) === (S.playerColor === 'w');
    }).length;
    const setT = function (id, v) { const e = $(id); if (e) e.textContent = v; };
    setT('endMoves', String(mine));
    const secs = S.t0 ? Math.max(0, Math.round((Date.now() - S.t0) / 1000)) : 0;
    setT('endDur', Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2));
    if (typeof acc === 'number') setT('endAcc', acc + '%');
    if (cls) {
      const bl = cls.filter(function (c, i) {
        return c === 'blunder' && (i % 2 === 0) === (S.playerColor === 'w');
      }).length;
      setT('endBlunders', String(bl));
      setT('endBlN', String(bl));
    }
    if (window.__endKey) endArt(window.__endKey);
    codeSync();
  }

  /* one analysis feeds both the king's verdict and the card's numbers */
  function endReview() {
    const tok = ++kingTok;
    const plies = S.history.map(function (h) { return { f: h.move.from, t: h.move.to, san: h.san }; });
    if (plies.length < 2 || plies.length > 160) { kingPaint(false); endStatPaint(null, null); return; }
    const g = { plies: plies };
    setTimeout(function () {
      if (tok !== kingTok) return;
      runAnalysis(g, function () {}, function (vals, posList) {
        if (tok !== kingTok) return;
        const an = computeAnalysis(g, vals, posList);
        kingCls = an.cls;
        kingAcc = { my: S.playerColor === 'w' ? an.accW : an.accB, op: S.playerColor === 'w' ? an.accB : an.accW };
        endStatPaint(an.cls, kingAcc.my);
        kingPaint(false);
      });
    }, 700);
  }

  /* the ending screens are the approved artwork itself: the numbers and the
     invisible taps sit exactly where the design drew them */
  const END_ART = {
    /* nums: the box each printed number occupies in the artwork, in source px,
       measured from the artwork itself (bright-cluster scan). The printed value
       is painted out of the image; the real value is drawn on that same box. */
    win: { f: 'end-win.webp', w: 520, h: 910,
      nums: { acc: [371, 442, 415, 459], mv: [403, 490, 414, 507], tm: [114, 491, 154, 507], bl: [56, 442, 72, 459] },
      taps: { analyze: [86,570,474,650], new: [86,663,272,733], rematch: [280,663,474,733], home: [86,755,474,815] },
      txt: { res: [190,262,337,311,155], analyze: [207,596,338,622,188], new: [122,689,227,711,134],
             rematch: [338,689,439,711,118], home: [259,773,326,795,128] } },
    draw: { f: 'end-draw.webp', w: 502, h: 910,
      nums: { acc: [341, 443, 393, 462], mv: [374, 490, 390, 510], tm: [96, 492, 135, 510], bl: [43, 444, 59, 461] },
      taps: { analyze: [77,570,465,650], new: [77,663,263,733], rematch: [271,663,465,733], home: [77,755,465,815] },
      txt: { res: [184,262,325,311,150], analyze: [200,596,326,622,182], new: [118,689,219,711,130],
             rematch: [326,689,424,711,114], home: [250,773,315,795,124] } },
    lose: { f: 'end-lose.webp', w: 460, h: 910,
      nums: { acc: [320, 443, 363, 460], mv: [352, 490, 362, 505], tm: [88, 492, 121, 507], bl: [35, 443, 51, 460] },
      taps: { analyze: [42,570,418,650], new: [42,663,228,733], rematch: [236,663,418,733], home: [42,755,418,815] },
      txt: { res: [169,262,298,311,137], analyze: [183,596,299,622,167], new: [108,689,201,711,119],
             rematch: [299,689,389,711,104], home: [229,773,289,795,114] } }
  };
  function endArt(key) {
    const a = END_ART[key] || END_ART.win;
    const img = $('endImg'), shot = $('ecShot');
    if (!img || !shot) return;
    if (img.getAttribute('src') !== a.f) img.src = a.f;
    const place = function () {
      const w = shot.clientWidth || 390;
      const scale = w / a.w;
      const set = function (el, r, pad) {
        if (!el) return;
        const p = pad || 0;
        el.style.left = ((r[0] + p) / a.w * 100) + '%';
        el.style.top = ((r[1] + p) / a.h * 100) + '%';
        el.style.width = ((r[2] - r[0] - 2 * p) / a.w * 100) + '%';
        el.style.height = ((r[3] - r[1] - 2 * p) / a.h * 100) + '%';
      };
      /* the printed digits are 18px tall in the artwork; the font is sized so the
         digits' cap height fills the same box, and the box is the same baseline */
      /* size a line to its box: the height sets the size, then one exact
         measure of the natural width shrinks it when the value is longer than
         the printed one (100%, 1:24) so it never runs into the label beside it */
      const fit = function (el, base, boxW) {
        el.style.fontSize = base + 'px';
        const wPct = el.style.width;
        el.style.width = 'max-content';
        const nat = el.getBoundingClientRect().width;
        el.style.width = wPct;
        if (nat > boxW + 0.5 && nat > 0) el.style.fontSize = (base * boxW / nat) + 'px';
      };
      const num = function (el, r) {
        if (!el) return;
        set(el, r, 0);
        fit(el, (r[3] - r[1]) * scale / 0.70, (r[2] - r[0]) * scale);
      };
      /* the words the artwork printed hollow: same box, real solid Arabic text */
      const txt = function (el, r, k) {
        if (!el || !r) return;
        set(el, r, 0);
        /* the printed letters are a condensed face; a real Arabic font at the
           same height is wider, so the word may use the clear space around the
           printed box (icons and the button edge stay untouched) */
        const allow = (r[4] || (r[2] - r[0])) * scale;
        fit(el, (r[3] - r[1]) * scale * (k || 1), allow);
      };
      const word = function (id, key) { const el = $(id); if (!el) return; el.textContent = resultWord(key); };
      const copy = function (id, from) { const a1 = $(id), b1 = $(from); if (a1 && b1) a1.textContent = b1.textContent; };
      if (a.txt) {
        txt($('ecRes'), a.txt.res, 1.30);
        const rw = $('ecRes');
        if (rw) {
          rw.className = 'ec-t ec-res ' + key;
          /* the gold/silver fill is painted inside the element box, so the box
             is grown symmetrically to cover the full ink (no clipped tails) */
          const gp = 10;
          rw.style.top = ((a.txt.res[1] - gp) / a.h * 100) + '%';
          rw.style.height = ((a.txt.res[3] - a.txt.res[1] + 2 * gp) / a.h * 100) + '%';
        }
        word('ecRes', key);
        txt($('ecAnalyzeT'), a.txt.analyze, 0.95); copy('ecAnalyzeT', 'endAnTx');
        txt($('ecNewT'), a.txt.new, 0.95); copy('ecNewT', 'endNwTx');
        txt($('ecRematchT'), a.txt.rematch, 0.95); copy('ecRematchT', 'endRmTx');
        txt($('ecHomeT'), a.txt.home, 0.95); copy('ecHomeT', 'endHmTx');
      }
      num($('endMoves'), a.nums.mv); num($('endAcc'), a.nums.acc);
      num($('endDur'), a.nums.tm); num($('endBlN'), a.nums.bl);
      set($('endAnalyze'), a.taps.analyze, 4); set($('endNew'), a.taps.new, 4);
      set($('endRematch'), a.taps.rematch, 4); set($('endHome'), a.taps.home, 4);
    };
    place();
    if (!img.complete) img.addEventListener('load', place, { once: true });
    if (!window.__endArtOn) { window.__endArtOn = 1; window.addEventListener('resize', function () { if ($('ecShot')) endArt(window.__endKey || 'win'); }); }
    window.__endKey = key;
  }

  /* the draw card is built in code: real licensed icons, real match numbers.
     win/lose keep the artwork until this one is approved. */
  function codeArt(key) {
    const k = key || 'draw';
    const grad = k === 'win' ? 'url(#ccGold)' : (k === 'lose' ? 'url(#ccCool)' : 'url(#ccSilver)');
    const put = function (id, name, fill) {
      const e = $(id);
      if (e) e.innerHTML = window.endIcon(name, '', fill);
    };
    put('ccWreath', 'laurels');
    put('ccEmblem', k === 'win' ? 'crown' : (k === 'lose' ? 'broken' : 'scales'), grad);
    const logo = $('ccLogo');
    if (logo) logo.src = (window.HM_LOGO || LOGO_SRC);
    put('ccIcAcc', 'target'); put('ccIcMv', 'pawn');
    put('ccIcTm', 'timer'); put('ccIcBl', 'warn');
    put('ccIcAn', 'search'); put('ccIcNw', 'cycle');
    put('ccIcRm', 'rotate'); put('ccIcHm', 'home');
    /* the blurred hero: a chessboard in perspective plus soft pieces, drawn
       here from the same icon set so nothing loads from outside */
    const hbg = $('ccHeroBg');
    if (hbg) {
      hbg.innerHTML =
        '<span class="cc-hb-board"></span>' +
        '<span class="cc-hb-p cc-hb-p1">' + window.endIcon('king', '', 'currentColor') + '</span>' +
        '<span class="cc-hb-p cc-hb-p2">' + window.endIcon('pawn', '', 'currentColor') + '</span>' +
        '<span class="cc-hb-p cc-hb-p3">' + window.endIcon('pawn', '', 'currentColor') + '</span>';
    }
    const cp = function (id, from, fb) {
      const a1 = $(id), b1 = $(from);
      if (a1) a1.textContent = ((b1 && b1.textContent) || fb || '');
    };
    const res = $('ccRes');
    if (res) res.textContent = resultWord(k);
    cp('ccSub', 'endSub');
    cp('ccAnTx', 'endAnTx'); cp('ccNwTx', 'endNwTx');
    cp('ccRmTx', 'endRmTx'); cp('ccHmTx', 'endHmTx');
    cp('ccAccL', 'endAccL'); cp('ccMvL', 'endMovesL');
    cp('ccTmL', 'endDurL'); cp('ccBlL', 'endBlundersL');
    const an = $('ccAnalyze');
    if (an) an.style.display = S.history.length >= 1 ? '' : 'none';
    /* the faint line under the buttons: what actually happened, in the
       player's own words (the same sentence the screen already built) */
    const last = $('ccLast'), sent = $('endRes');
    if (last && sent) last.textContent = sent.textContent;
    codeSync();
  }

  /* the numbers on the code card mirror the ones the screen already computed */
  function codeSync() {
    const es = $('endScreen');
    if (!es || !es.classList.contains('code')) return;
    const cp = function (id, from) {
      const a1 = $(id), b1 = $(from);
      if (a1 && b1) a1.textContent = b1.textContent;
    };
    cp('ccAcc', 'endAcc'); cp('ccMv', 'endMoves');
    cp('ccTm', 'endDur'); cp('ccBl', 'endBlN');
  }

  function showGameOver() {
    if (!S.over) return;
    /* the result is final the moment it is recorded: drop the resumable session here,
       on the same path for mate, resign, draw, agreement and a flag fall */
    clearLive();
    if (!isLocal()) recordGame();
    const es = $('endScreen');
    if (!es) return;
    const mate = S.endReason === 'checkmate';
    const draw = S.result === 'draw';
    const win = S.result === 'win';
    const topColor = S.playerColor === 'w' ? 'b' : 'w';
    const opp = S.net ? (opponentName() || t('onFriend')) : t('computer');

    es.classList.remove('card', 'mate', 'winner', 'loser', 'draw');
    es.classList.add(draw ? 'draw' : (win ? 'winner' : 'loser'));
    /* the result is a level of its own: back closes it and returns to the board */
    if (!es.classList.contains('show')) Nav.push(hideEnd);

    /* two different endings: a crown for the winner, a broken heart for the loser */
    $('endBadge').innerHTML = '';
    /* all three endings are the code card now; the artwork path stays behind
       this flag in case it is ever wanted back */
    const endKey = draw ? 'draw' : (win ? 'win' : 'lose');
    const useCode = true;
    es.classList.toggle('code', useCode);
    if (!useCode) endArt(endKey);

    const local = isLocal();
    const title = $('endTitle');
    title.className = 'end-title' + (draw ? '' : (win ? ' win' : ' lose'));
    title.textContent = draw ? t('endDraw')
      : (local ? (sideLabel(S.winner) + ' ' + t('wonWord')) : (win ? t('winTitle') : t('loseTitle')));
    $('endSub').textContent = endSubLabel();

    /* one sentence that says what happened, in the player's own words */
    (function () {
      const el = $('endRes'); if (!el) return;
      const full = Math.max(1, Math.ceil(((S.history && S.history.length) || 0) / 2));
      const mvTxt = full === 1 ? 'نقلة واحدة' : (full === 2 ? 'نقلتين' : (full <= 10 ? full + ' نقلات' : full + ' نقلة'));
      const foe = S.net ? (opponentName() || t('onFriend')) : t('computer');
      el.textContent = draw
        ? 'تعادلت مع ' + foe + ' بعد ' + mvTxt
        : ((win ? 'كسبت من ' : 'خسرت من ') + foe + ' في ' + mvTxt);
    })();

    let wline = '';
    if (!draw) {
      if (local) wline = t('winnerLabel') + ': ' + sideLabel(S.winner);
      else if (win) wline = S.net ? (t('vsLabel') + ': ' + opp) : '';
      else wline = '';   /* the result sentence already says who won */
    }
    $('endWinner').textContent = wline;

    /* the badge on top carries the player's own rating, nothing invented */
    const chip = $('endChip');
    if (chip) {
      chip.innerHTML = pvi('trophy') + '<b>' + pvRating() + '</b>';
      chip.setAttribute('title', t('pfRate'));
    }
    const lL = $('endLaurelL'), lR = $('endLaurelR');
    const lname = draw ? 'end-wreath-silver' : (win ? 'end-wreath-gold' : 'end-wreath-copper');
    if (lL) lL.innerHTML = '<img src="' + lname + '.webp" alt="">';
    if (lR) lR.innerHTML = '';

    /* the four cells: moves and time at once, accuracy and blunders when the
       engine has finished grading */
    const setT = function (id, v) { const e = $(id); if (e) e.textContent = v; };
    const setI = function (id, html) { const e = $(id); if (e) e.innerHTML = html; };
    const kingEl = $('endKingImg');
    if (kingEl) {
      kingEl.innerHTML = pieceMarkup('k', 'w')
        .replace(/#F7F5FF/g, '#D9C2FF').replace(/#2F2160/g, '#B98BFF')
        .replace(/stroke-width:2\.3/g, 'stroke-width:1.7');
    }
    setI('endIcAcc', icon('target')); setI('endIcMv', window.hmi('rook'));
    setI('endIcBl', icon('alert')); setI('endIcTm', window.hmi('clock'));
    setT('endAcc', '—'); setT('endBlunders', '—'); setT('endBlN', '—');
    setT('endAccL', t('accuracy')); setT('endMovesL', t('endStatMoves'));
    setT('endBlundersL', t('endStatBlunders')); setT('endDurL', t('endStatTime'));
    endStatPaint(null, null);

    /* the king judges this game; a same-device game has no verdict */
    kingCls = null; kingAcc = null;
    const kingOn = !isLocal() && S.history.length > 0;
    if (kingOn) endReview();

    /* one action on the screen: on a loss the single primary names the next step */
    setI('endAnIc', A3('end-play'));
    setI('endAnAr', window.hmi('chevron'));
    /* the primary reads the same in every state; the biggest-mistake cue lives
       inside the review screen, not on the button */
    setT('endAnTx', t('analyze'));
    $('endAnalyze').style.display = S.history.length >= 1 ? '' : 'none';
    setI('endRmIc', window.hmi('swords')); setT('endRmTx', t('rematch'));
    setI('endNwIc', A3('end-replay')); setT('endNwTx', t('newGame'));
    setI('endHmIc', A3('end-house')); setT('endHmTx', t('toHome'));
    setI('endBackIc', window.hmi('chevron'));
    $('mateWord').textContent = t('checkmate');
    if (useCode) codeArt(endKey);

    /* the gold slam belongs to the winner only */
    if (mate && win) {
      const w = $('mateWord');
      w.style.animation = 'none'; void w.offsetWidth; w.style.animation = '';
      es.classList.add('mate');
    }
    es.classList.add('show');
    document.body.classList.add('end-open');
    es.setAttribute('aria-hidden', 'false');
    if (win && !draw) runConfetti(); else stopConfetti();

    clearTimeout(endTimer);
    endTimer = setTimeout(function () {
      es.classList.remove('mate');
      es.classList.add('card');
    }, (mate && win) ? 1500 : 180);
  }

  /* leaving a live game is a real exit: the game is cancelled, so it asks */
  function leaveLiveGame() {
    if (S.net) { try { Online.leave(); } catch (e) {} }
    else if (S.started && !S.over) {
      /* offline: leaving cancels the game and leaves no trace - no log entry,
         no loss, no streak. */
      S.over = true; S.result = null; S.winner = null; S.endReason = 'leave';
      stopClock();
    }
    clearLive();
    S.started = false;
    aiToken++;
    hideEnd();
    showView('home');
    refreshHome();
  }
  function askLeaveGame(onLeave) {
    /* title and the two buttons only: he does not want a body sentence on this
       dialog, so there is no consequence line for any case */
    const body = '';
    const foot = '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
                 '<button class="btn danger" id="okLeave" type="button">' + t('leaveGameYes') + '</button>';
    openModal(t('leaveGameTitle'), body, foot, function (root) {
      root.querySelector('#okLeave').addEventListener('click', function () {
        closeModal();
        if (onLeave) onLeave(); else leaveLiveGame();
      });
    });
  }
  function showResign() {
    if (S.reviewGameId) return;
    /* title and the two buttons only, same as the leave dialog: no consequence line */
    const body = '';
    const foot = '<button class="btn primary" data-close="1" type="button">' + t('cancel') + '</button>' +
                 '<button class="btn danger" id="okResign" type="button">' + t('resign') + '</button>';
    openModal(t('resignTitle'), body, foot, function (root) {
      root.querySelector('#okResign').addEventListener('click', function () {
        closeModal();
        if (S.over) return;
        if (S.net && S.net.playing) { Online.resign(); return; }
        S.over = true; S.result = 'lose'; S.endReason = 'resign';
        recordFinish();
        stopClock(); render();
        setTimeout(function () { SoundSystem.fire('lose'); }, 150);
        setTimeout(showGameOver, 350);
      });
    });
  }

  function offerDraw() {
    if (S.reviewGameId) return;
    if (S.over) return;
    if (S.net && S.net.playing) { Online.offerDraw(); return; }
    const j = judgeNow();
    if (j.claim && (j.claim.threefold || j.claim.fifty)) {
      S.over = true; S.result = 'draw';
      S.endReason = j.claim.threefold ? 'threefold' : 'fifty';
      stopClock(); render();
      recordFinish();
      toast(t('onClaimed'));
      setTimeout(function () { SoundSystem.fire('draw'); }, 150);
      setTimeout(showGameOver, 400);
      return;
    }
    const score = Math.abs(E.evaluate(S.state));
    const accept = score < 70 || S.history.length > 60;
    if (accept) {
      S.over = true; S.result = 'draw'; S.endReason = 'agreement';
      recordFinish();
      stopClock(); render();
      toast(t('drawAccepted'));
      setTimeout(function () { SoundSystem.fire('draw'); }, 150);
      setTimeout(showGameOver, 500);
    } else {
      toast(t('drawDeclined'));
    }
  }


  /* ---------------- backup / restore ---------------- */
  function backupJson() {
    return JSON.stringify({
      app: 'legend-chess', v: 1,
      prefs: { lang: S.lang, sound: S.sound, haptics: S.haptics, coords: S.coords,
               music: S.music, musicVol: S.musicVol, diff: S.diff, clockMin: S.clockMin },
      profile: S.profile
    });
  }
  function showBackup() {
    const body =
      '<div class="field col">' +
        '<textarea class="tin tarea bk" id="bkData" spellcheck="false" autocapitalize="off" autocorrect="off"></textarea>' +
      '</div>';
    openModal(t('backupTitle'), body,
      '<button class="btn" id="bkCopy" type="button">' + t('copy') + '</button>' +
      '<button class="btn primary" id="bkRestore" type="button">' + t('restore') + '</button>',
      function (root) {
        const ta = root.querySelector('#bkData');
        ta.value = backupJson();
        root.querySelector('#bkCopy').addEventListener('click', function () {
          ta.focus(); ta.select();
          let ok = false;
          try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
          if (!ok && navigator.clipboard) { navigator.clipboard.writeText(ta.value).catch(function () {}); ok = true; }
          toast(t('copied'));
        });
        root.querySelector('#bkRestore').addEventListener('click', function () {
          let d = null;
          try { d = JSON.parse(ta.value); } catch (e) { d = null; }
          if (!d || (!d.prefs && !d.profile)) { toast(t('restoreFail')); return; }
          if (d.prefs) {
            ['lang', 'sound', 'haptics', 'coords', 'music', 'musicVol', 'diff', 'clockMin'].forEach(function (k) {
              if (d.prefs[k] !== undefined && d.prefs[k] !== null) S[k] = d.prefs[k];
            });
          }
          if (d.profile) {
            ['name', 'country', 'bio', 'avatar'].forEach(function (k) { if (typeof d.profile[k] === 'string') S.profile[k] = d.profile[k]; });
            ['games', 'wins', 'losses', 'draws', 'streak', 'best'].forEach(function (k) { if (typeof d.profile[k] === 'number') S.profile[k] = d.profile[k]; });
          }
          savePrefs(); saveProfile();
          SoundSystem.setEnabled(S.sound); Music.setEnabled(S.music); Music.setVolume(S.musicVol);
          $('wrap').classList.toggle('nocoords', !S.coords);
          applyLang(); render();
          toast(t('restored'));
        });
      });
  }

  /* ---------------- account (Supabase) ---------------- */
  function showAccount() {
    if (!Cloud.ready()) return;
    const body =
      '<div class="field col"><div class="field-label">' + t('acctEmail') + '</div>' +
        '<input class="tin" id="acMail" type="email" inputmode="email" autocomplete="email" spellcheck="false" placeholder="you@gmail.com"></div>' +
      '<div class="field col"><div class="field-label">' + t('acctPass') + '</div>' +
        '<input class="tin" id="acPass" type="password" autocomplete="current-password" placeholder="••••••••"></div>';
    const foot = '<button class="btn" id="acSignUp" type="button">' + t('acctSignUp') + '</button>' +
                 '<button class="btn primary" id="acSignIn" type="button">' + t('acctSignIn') + '</button>';
    openModal(t('acct'), body, foot, function (root) {
      const mailEl = root.querySelector('#acMail');
      const passEl = root.querySelector('#acPass');
      function vals() {
        const m = (mailEl.value || '').trim();
        const p = passEl.value || '';
        if (!m || !p) { toast(t('acctNeed')); return null; }
        if (p.length < 6) { toast(t('acctShort')); return null; }
        return { m: m, p: p };
      }
      function busy(on) {
        root.querySelector('#acSignIn').disabled = on;
        root.querySelector('#acSignUp').disabled = on;
      }
      root.querySelector('#acSignIn').addEventListener('click', function () {
        const v = vals();
        if (!v) return;
        busy(true);
        Cloud.signIn(v.m, v.p).then(function () {
          closeModal(); afterAuth();
        }).catch(function (e) {
          busy(false);
          toast(/confirm|verified/i.test(e.message || '') ? t('acctConfirm') : t('acctErr'));
        });
      });
      root.querySelector('#acSignUp').addEventListener('click', function () {
        const v = vals();
        if (!v) return;
        busy(true);
        Cloud.signUp(v.m, v.p).then(function (r) {
          if (r.session) { closeModal(); afterAuth(); }
          else { busy(false); toast(t('acctConfirm')); }
        }).catch(function () { busy(false); toast(t('acctErr')); });
      });
    });
  }

  /* ---------------- auth gate (first run) ---------------- */
  let authMode = 'in';
  let guest = false;
  function loadGuest() { try { guest = localStorage.getItem('cc_guest') === '1'; } catch (e) { guest = false; } }
  function setGuest(on) {
    guest = !!on;
    try { if (guest) localStorage.setItem('cc_guest', '1'); else localStorage.removeItem('cc_guest'); } catch (e) {}
  }
  function signedIn() { return typeof Cloud !== 'undefined' && Cloud.ready() && Cloud.signedIn(); }
  function applyGate() {
    const signed = signedIn();
    try { Themes.sync(signed ? Cloud.uid() : null); } catch (e) {}
    const on = signed || guest;
    /* the home screen keeps every button in place; using one while signed out
       opens the sign-in / guest sheet instead of hiding the screen */
    ['homeExit'].forEach(function (id) {
      const el = $(id);
      if (el) el.classList.toggle('gate-off', !on);
    });
    if ($('homeLogin')) {
      $('homeLogin').classList.toggle('gate-off', on);
      $('homeLogin').innerHTML = icon('user') + '<span>' + t('homeLogin') + '</span>';
    }
    if ($('homeGuest')) {
      $('homeGuest').classList.toggle('guest-off', on);
      $('homeGuest').textContent = t('guestPlay');
    }
  }

  function paintAuth() {
    if (!$('authView')) return;
    $('authMark').src = (window.HM_LOGO || LOGO_SRC);
    $('authTitle').textContent = t('brand');
    $('authMailLbl').textContent = t('acctEmail');
    $('authPassLbl').textContent = t('acctPass');
    $('authGo').textContent = authMode === 'in' ? t('acctSignIn') : t('acctSignUp');
    $('authSwap').textContent = authMode === 'in' ? t('authSwapUp') : t('authSwapIn');
  }

  function showAuth() { paintAuth(); showView('auth'); }

  function wireAuth() {
    if (!$('authGo')) return;
    const busy = function (on) {
      $('authGo').disabled = on;
      $('authSwap').disabled = on;
    };
    const done = function () {
      busy(false);
      $('authPass').value = '';
      setGuest(false);
      afterAuth();
      showView('home');
      refreshHome();
    };
    on('authGo', 'click', function () {
      const m = ($('authMail').value || '').trim();
      const pw = $('authPass').value || '';
      if (!m || !pw) { toast(t('acctNeed')); return; }
      if (pw.length < 6) { toast(t('acctShort')); return; }
      busy(true);
      if (authMode === 'in') {
        Cloud.signIn(m, pw).then(done).catch(function (e) {
          busy(false);
          toast(/confirm|verified/i.test(e.message || '') ? t('acctConfirm') : t('acctErr'));
        });
      } else {
        Cloud.signUp(m, pw).then(function (r) {
          if (r.session) done(); else { busy(false); toast(t('acctConfirm')); }
        }).catch(function () { busy(false); toast(t('acctErr')); });
      }
    });
    on('authSwap', 'click', function () {
      authMode = authMode === 'in' ? 'up' : 'in';
      paintAuth();
    });
  }

  /* ---------------- friends ---------------- */
  function playerRow(p, right) {
    const av = (p && p.avatar && p.avatar.indexOf('piece:') === 0) ? pieceMarkup(p.avatar.slice(6), 'w') : pieceMarkup('n', 'w');
    const nm = (p && p.username) || (S.lang === 'ar' ? 'لاعب' : 'Player');
    const seen = seenText(p && p.seen);
    const sub = [(p && p.public_id) || '', (p && p.rating) ? String(p.rating) : '', seen].filter(Boolean).join(' · ');
    const dot = (p && p.seen && (Date.now() - Date.parse(p.seen)) < 180000) ? '<span class="fr-dot"></span>' : '';
    return '<div class="fr-row"' + (p && p.id ? ' data-open="' + p.id + '"' : '') + '>' +
      '<div class="fr-av">' + av + '</div>' +
      '<div class="fr-meta"><b>' + dot + esc(nm) + '</b><span>' + esc(sub) + '</span></div>' +
      '<div class="fr-act">' + (right || '') + '</div>' +
    '</div>';
  }

  /* copy that works everywhere: https clipboard -> execCommand -> show it so he can copy by hand.
     never throws, never shows a raw error. */
  function copyOut(txt, okKey) {
    txt = String(txt == null ? '' : txt);
    if (!txt) return false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        navigator.clipboard.writeText(txt).then(function () { toast(t(okKey)); }, function () { legacyCopy(txt, okKey); });
        return true;
      } catch (e) {}
    }
    return legacyCopy(txt, okKey);
  }
  function legacyCopy(txt, okKey) {
    let ok = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      try { ta.focus(); ta.select(); ta.setSelectionRange(0, txt.length); } catch (e) {}
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) { toast(t(okKey)); return true; }
    idSheet(txt);
    return false;
  }
  function idSheet(txt) {
    openModal(t('frYourId'),
      '<div class="copy-hint">' + t('idCopyHint') + '</div>' +
      '<input class="tin copy-in" id="copyVal" readonly value="' + esc(txt) + '">',
      '',
      function (root) {
        const el = root.querySelector('#copyVal');
        if (!el) return;
        try { el.focus(); el.select(); el.setSelectionRange(0, el.value.length); } catch (e) {}
      });
  }
  function idNeedSheet() {
    openModal(t('frYourId'),
      '<div class="copy-hint">' + t('idNeed') + '</div>',
      '<button class="btn primary" id="idSignIn" type="button">' + t('acctSignIn') + '</button>',
      function (root) {
        const b = root.querySelector('#idSignIn');
        if (b) b.addEventListener('click', function () { closeModal(); setTimeout(showAuth, 140); });
      });
  }


  function shareId() {
    const pid = S.profile.pid || '';
    if (!pid) { idNeedSheet(); return; }
    const base = String(location.href).split('#')[0].split('?')[0];
    const url = base + '#add=' + encodeURIComponent(pid);
    const text = t('frShareLine') + ' ' + pid;
    if (navigator.share) {
      try {
        navigator.share({ title: 'Legend Chess', text: text, url: url }).then(function () { toast(t('frShared')); }, function () { copyOut(text + ' ' + url, 'frShared'); });
        return;
      } catch (e) {}
    }
    copyOut(text + ' ' + url, 'frShared');
  }

  /* ---------- friend challenges ---------- */
  let chalWatch = null, chSeen = {};

  function stopChalWatch() { if (chalWatch) { clearTimeout(chalWatch); chalWatch = null; } }

  function challengeFriend(id) {
    Cloud.profilesByIds([id]).then(function (ps) {
      const p = (ps || [])[0];
      if (!p) { toast(t('frErr')); return; }
      const body =
        '<div class="field col"><div class="field-sub" style="margin-bottom:2px">' + t('frChalTo') + '</div>' +
          '<div class="pl-name" style="margin:0 0 4px">' + esc(p.username || p.public_id || '—') + '</div></div>' +
        '<div class="field"><div><div class="field-label">' + t('side') + '</div></div>' +
          segHtml('segChSide', [{ v: 'w', l: t('white') }, { v: 'b', l: t('black') }, { v: 'r', l: t('random') }], 'w') + '</div>' +
        '<div class="field"><div><div class="field-label">' + t('clock') + '</div></div>' +
          segHtml('segChClock', [{ v: '5', l: '5' }, { v: '10', l: '10' }, { v: '15', l: '15' }], '10') + '</div>';
      const foot = '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
                   '<button class="btn primary" id="chGo" type="button">' + t('frSendChal') + '</button>';
      openModal(t('frChallenge'), body, foot, function (root) {
        let side = 'w', cm = 10;
        bindSeg(root, 'segChSide', function (v) { side = v; });
        bindSeg(root, 'segChClock', function (v) { cm = Number(v); });
        root.querySelector('#chGo').addEventListener('click', function () {
          const btn = this;
          btn.disabled = true;
          const col = side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
          sendChallenge(p.id, col, cm).catch(function () { btn.disabled = false; toast(t('frChalFail')); });
        });
      });
    }).catch(function () { toast(t('frErr')); });
  }

  /* the challenger opens the room first, then the invite points at it */
  async function sendChallenge(toId, col, cm) {
    if (!signedIn()) { showAuth(); return; }
    const out = await Online.create(col, cm);
    const code = (out && out.code) || (Online.snap() && Online.snap().code) || '';
    const matchId = (out && out.match && out.match.id) || null;
    let sent = true;
    try {
      await Cloud.challengeSend({
        toId: toId, name: S.profile.name || S.profile.pid || '', matchId: matchId, code: code, color: col, clockMin: cm
      });
    } catch (e) { sent = false; }
    toast(sent ? t('frChalSent') : t('frChalFail'));
    if (sent) watchChal(code);
    return out;
  }

  /* the challenger waits in the room; if the friend declines, say so and go */
  function watchChal(code) {
    stopChalWatch();
    const tick = function () {
      Cloud.challengesOut(code).then(function (rows) {
        const r = (rows || [])[0];
        if (r && r.status === 'declined') {
          stopChalWatch();
          toast(t('frChalDeclined'));
          try { Online.leave(true); } catch (e) {}
          closeModal();
          return;
        }
        if (r && r.status === 'accepted') { stopChalWatch(); return; }
        chalWatch = setTimeout(tick, 4000);
      }).catch(function () { chalWatch = setTimeout(tick, 6000); });
    };
    chalWatch = setTimeout(tick, 4000);
  }

  function closeInvite() {
    const el = document.getElementById('invitePop');
    if (el) el.remove();
  }

  function showInvite(row) {
    closeInvite();
    const side = row.color === 'b' ? t('black') : t('white');
    const el = document.createElement('div');
    el.className = 'invite';
    el.id = 'invitePop';
    el.innerHTML =
      '<div class="invite-top"><span class="invite-dot"></span>' + t('invTitle') + '</div>' +
      '<div class="invite-name">' + esc(row.from_name || t('onFriend')) + '</div>' +
      '<div class="invite-meta">' + (Number(row.clock_min) || 10) + ' ' + t('minUnit') + ' · ' + side + '</div>' +
      '<div class="invite-btns">' +
        '<button class="invite-no" id="invNo" type="button">✕</button>' +
        '<button class="invite-yes" id="invYes" type="button">✓</button>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#invYes').addEventListener('click', function () { answerInvite(row, true); });
    el.querySelector('#invNo').addEventListener('click', function () { answerInvite(row, false); });
    setTimeout(function () { el.classList.add('in'); }, 20);
  }

  async function answerInvite(row, yes) {
    closeInvite();
    chSeen[row.id] = 1;
    try { await Cloud.challengeAnswer(row.id, yes ? 'accepted' : 'declined'); } catch (e) {}
    if (!yes) { toast(t('invDeclined')); return; }
    try { await Online.join(String(row.room_code || '')); }
    catch (e) { toast(t('onRoomGone')); }
  }

  /* a signed-in player is told about an invite wherever they are, as long as
     they are not already in a match */
  function startChallengeWatch() {
    if (startChallengeWatch.on) return;
    startChallengeWatch.on = true;
    const tick = function () {
      const busy = S.net || document.getElementById('invitePop');
      const go = function () {
        if (!busy && signedIn()) {
          Cloud.challengesIn().then(function (rows) {
            const r = (rows || []).filter(function (x) { return !chSeen[x.id]; })[0];
            if (r) showInvite(r);
          }).catch(function () {});
        }
        setTimeout(tick, 4000);
      };
      go();
    };
    setTimeout(tick, 1500);
  }



  function showPlayer(id) {
    Cloud.profilesByIds([id]).then(function (ps) {
      const p = (ps || [])[0];
      if (!p) { toast(t('frErr')); return; }
      const st = (p.stats && typeof p.stats === 'object') ? p.stats : {};
      const stat = function (label, val) { return '<div class="stat"><b>' + val + '</b><span>' + label + '</span></div>'; };
      const body =
        '<div class="prof-top">' +
          '<div class="prof-av">' + avatarOf(p.avatar) + '</div>' +
          '<div class="prof-meta">' +
            '<span class="lvl">' + icon('trophy') + (p.rating ? p.rating : '—') + '</span>' +
            '<span class="prof-country">' + (flagOf(p.country) || icon('globe')) + countryName(p.country) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="pl-name">' + esc(p.username || '—') + '</div>' +
        '<div class="pid-row"><span class="pid-lab">' + t('frYourId') + '</span>' +
          '<span class="pid-chip"><span class="pid-val">' + esc(p.public_id || '—') + '</span></span></div>' +
        ((st.games || 0) ? '<div class="stats">' +
          stat(t('games'), st.games || 0) + stat(t('wins'), st.wins || 0) +
          stat(t('losses'), st.losses || 0) + stat(t('draws'), st.draws || 0) +
          stat(t('bestStreak'), st.best || 0) + '</div>'
          : '<div class="fr-empty">' + t('frNoStats') + '</div>');
      openModal(t('profileTitle'), body,
        '<button class="btn primary" id="plChal" type="button">' + t('frChallenge') + '</button>',
        function (root) {
          root.querySelector('#plChal').addEventListener('click', function () { challengeFriend(p.id); });
        });
    }).catch(function () { toast(t('frErr')); });
  }

  function showFriends(prefill) {
    if (!signedIn()) { showAuth(); return; }
    const body =
      '<div class="field col"><div class="field-label">' + t('frAdd') + '</div>' +
        '<div class="fr-search">' +
          '<input class="tin" id="frQ" type="search" autocomplete="off" placeholder="' + t('frSearchPh') + '">' +
          '<button class="acct-btn" id="frFind" type="button">' + t('frFind') + '</button>' +
        '</div>' +
      '</div>' +
      '<div id="frResults"></div>' +
      '<div class="fr-sec"><div class="field-label">' + t('frRequests') + '</div><div id="frReq"></div></div>' +
      '<div class="fr-sec"><div class="field-label">' + t('frList') + '</div><div id="frList"></div></div>';
    openModal(t('friends'), body,
      '<button class="btn primary" data-close="1" type="button">' + t('done') + '</button>',
      function (root) {
        const me = Cloud.uid();
        let rows = [];
        let ids = [];
        const map = {};
        const refresh = function () {
          Cloud.friendsList().then(function (list) {
            rows = list || [];
            ids = [];
            rows.forEach(function (r) { ids.push(r.requester); ids.push(r.addressee); });
            return Cloud.profilesByIds(ids);
          }).then(function (ps) {
            (ps || []).forEach(function (x) { map[x.id] = x; });
            paint();
            Cloud.lastSeen(ids).then(function (seen) {
              let any = false;
              Object.keys(seen || {}).forEach(function (k) { if (map[k]) { map[k].seen = seen[k]; any = true; } });
              if (any) paint();
            }).catch(function () {});
          }).catch(function () { toast(t('frErr')); });
        };
        const paint = function () {
          const inc = rows.filter(function (r) { return r.status === 'pending' && r.addressee === me; });
          const out = rows.filter(function (r) { return r.status === 'pending' && r.requester === me; });
          const fr = rows.filter(function (r) { return r.status === 'accepted'; });
          const rq = root.querySelector('#frReq');
          const ls = root.querySelector('#frList');
          if (rq) {
            rq.innerHTML = inc.length ? inc.map(function (r) {
              return playerRow(map[r.requester], '<button class="acct-btn" data-acc="' + r.id + '" type="button">' + t('frAccept') + '</button>' +
                '<button class="acct-btn danger" data-rej="' + r.id + '" type="button">' + t('frReject') + '</button>');
            }).join('') : '<div class="fr-empty">—</div>';
          }
          if (ls) {
            let html = fr.map(function (r) {
              const other = r.requester === me ? r.addressee : r.requester;
              return playerRow(map[other], '<button class="acct-btn" data-chal="' + other + '" type="button">' + t('frChallenge') + '</button>' +
                '<button class="acct-btn danger" data-del="' + r.id + '" type="button">' + t('frRemove') + '</button>');
            }).join('');
            if (!fr.length) html = '<div class="fr-empty">' + t('frEmpty') + '</div>';
            if (out.length) {
              html += '<div class="fr-sub">' + t('frOutgoing') + '</div>' + out.map(function (r) {
                return playerRow(map[r.addressee], '<span class="fr-tag">' + t('frPending') + '</span>');
              }).join('');
            }
            ls.innerHTML = html;
          }
          bind();
        };
        const act = function (sel, fn) {
          root.querySelectorAll(sel).forEach(function (b) {
            b.addEventListener('click', function () { b.disabled = true; fn(b); });
          });
        };
        const bind = function () {
          act('[data-acc]', function (b) {
            Cloud.respondFriend(b.getAttribute('data-acc'), 'accepted').then(function () { toast(t('frAdded')); refresh(); })
              .catch(function () { b.disabled = false; toast(t('frErr')); });
          });
          act('[data-rej]', function (b) {
            Cloud.respondFriend(b.getAttribute('data-rej'), 'declined').then(function () { toast(t('frDeclined')); refresh(); })
              .catch(function () { b.disabled = false; toast(t('frErr')); });
          });
          act('[data-del]', function (b) {
            Cloud.removeFriend(b.getAttribute('data-del')).then(function () { toast(t('frRemoved')); refresh(); })
              .catch(function () { b.disabled = false; toast(t('frErr')); });
          });
          act('[data-add]', function (b) {
            Cloud.addFriend(b.getAttribute('data-add')).then(function () { toast(t('frSent')); refresh(); })
              .catch(function () { b.disabled = false; toast(t('frErr')); });
          });
          act('[data-chal]', function (b) { challengeFriend(b.getAttribute('data-chal')); });
          root.querySelectorAll('.fr-row[data-open]').forEach(function (row) {
            row.addEventListener('click', function (ev) {
              if (ev.target.closest('button')) return;
              showPlayer(row.getAttribute('data-open'));
            });
          });
        };
        const bindAdd = function () {
          act('[data-add]', function (b) {
            Cloud.addFriend(b.getAttribute('data-add')).then(function () { toast(t('frSent')); refresh(); })
              .catch(function () { b.disabled = false; toast(t('frErr')); });
          });
        };
        const search = function () {
          const q = (root.querySelector('#frQ').value || '').trim();
          const box = root.querySelector('#frResults');
          if (!q) return;
          box.innerHTML = '<div class="fr-empty">…</div>';
          Cloud.searchPlayers(q).then(function (ps) {
            const others = (ps || []).filter(function (x) { return x.id !== me; });
            if (!others.length) { box.innerHTML = '<div class="fr-empty">' + t('frNoRes') + '</div>'; return; }
            box.innerHTML = others.map(function (x) {
              const rel = rows.filter(function (r) { return r.requester === x.id || r.addressee === x.id; });
              let right;
              if (rel.some(function (r) { return r.status === 'accepted'; })) right = '<span class="fr-tag">' + t('frList') + '</span>';
              else if (rel.length) right = '<span class="fr-tag">' + t('frPending') + '</span>';
              else right = '<button class="acct-btn" data-add="' + x.id + '" type="button">' + t('frSend') + '</button>';
              return playerRow(x, right);
            }).join('');
            bindAdd();
          }).catch(function () { box.innerHTML = '<div class="fr-empty">' + t('frErr') + '</div>'; });
        };
        root.querySelector('#frFind').addEventListener('click', search);
        if (prefill) {
          const q0 = root.querySelector('#frQ');
          q0.value = String(prefill);
          setTimeout(search, 60);
        }
        root.querySelector('#frQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') search(); });
        refresh();
      });
  }

  /* ---------------- friends page: header, search, tabs, presence rows ----------------
     the status line is presence only, as he asked: online, in the main queue, in a
     match, or last seen. Never an opponent name and never game details. */
  let frTab = 'all', frQ = '', frData = null, frSeq = 0;
  let frPresState = '', frPresAt = 0;

  function frName(p) { return (p && (p.username || p.public_id)) || '—'; }
  function frInitial(p) {
    const n = String(frName(p)).trim();
    return esc(n ? n.slice(0, 1).toUpperCase() : '?');
  }
  function frPresence(rec) {
    const now = Date.now();
    const r = rec || {};
    const at = r.at ? new Date(r.at).getTime() : 0;
    const fresh = at > 0 && (now - at) < 150000;
    if (fresh && r.state === 'game') return { cls: 'on', txt: t('frxInGame'), busy: true };
    if (fresh && r.state === 'waiting') return { cls: 'q', txt: t('frxInQueue'), busy: true };
    const seen = r.seen ? new Date(r.seen).getTime() : 0;
    if (seen > 0 && (now - seen) < 180000) return { cls: 'on', txt: t('frOnline'), busy: false };
    if (!seen) return { cls: 'off', txt: t('frxSeenNever'), busy: true };
    const m = Math.floor((now - seen) / 60000);
    if (m < 60) return { cls: 'off', txt: t('frxOffMin').replace('{n}', m), busy: true };
    return { cls: 'off', txt: t('frSeen') + ' ' + agoTxt(seen), busy: true };
  }
  function frRowHtml(p, id, rec, tail, sub) {
    const s = frPresence(rec);
    return '<div class="frx-row" data-open="' + esc(id) + '">' +
      '<div class="frx-av"><span class="frx-ini">' + frInitial(p) + '</span><i class="frx-dot ' + s.cls + '"></i></div>' +
      '<div class="frx-tx"><b>' + esc(frName(p)) + '</b><span>' + esc(sub || s.txt) + '</span></div>' +
      (tail || '') + '</div>';
  }
  /* a request row shows the rating, not presence: the person is not a friend yet */
  function frRating(p) {
    const r = p && p.rating;
    return (typeof r === 'number' && r > 0) ? t('hmRank') + ' ' + r : '';
  }
  function frFriendTail(p, id, rec) {
    const s = frPresence(rec);
    const play = (s.cls === 'on' && !s.busy)
      ? '<button class="frx-play" type="button" data-chal="' + esc(id) + '" aria-label="' + t('frChallenge') + '">' + icon('play') + '</button>'
      : '';
    return play + '<button class="frx-more" type="button" data-menu="' + esc(id) + '" aria-label="' + t('frMore') + '">' + icon('more') + '</button>';
  }
  function frTabsHtml() {
    const n = ((frData && frData.reqIn) || []).length;
    const tab = function (k, lbl, badge) {
      return '<button class="frx-tab' + (frTab === k ? ' on' : '') + '" type="button" data-ft="' + k + '">' +
        (badge ? '<i class="frx-badge">' + badge + '</i>' : '') + '<span>' + lbl + '</span></button>';
    };
    return tab('all', t('frxAll')) + tab('on', t('frxOn')) + tab('req', t('frxReq'), n > 9 ? '9+' : n);
  }
  function frBindTabs(root) {
    root = root || $('frRoot');
    if (!root) return;
    root.querySelectorAll('[data-ft]').forEach(function (b) {
      b.addEventListener('click', function () { frTab = b.getAttribute('data-ft'); frPaint(); });
    });
  }
  function frBind(box) {
    box.querySelectorAll('[data-chal]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); challengeFriend(b.getAttribute('data-chal')); });
    });
    box.querySelectorAll('[data-menu]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); frMenu(b.getAttribute('data-menu')); });
    });
    box.querySelectorAll('[data-acc]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        b.disabled = true;
        Cloud.respondFriend(b.getAttribute('data-acc'), 'accepted').then(function () { toast(t('frAdded')); frLoad(); })
          .catch(function () { b.disabled = false; toast(t('frErr')); });
      });
    });
    box.querySelectorAll('[data-rej]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        b.disabled = true;
        Cloud.respondFriend(b.getAttribute('data-rej'), 'declined').then(function () { toast(t('frDeclined')); frLoad(); })
          .catch(function () { b.disabled = false; toast(t('frErr')); });
      });
    });
    box.querySelectorAll('.frx-row[data-open]').forEach(function (row) {
      row.addEventListener('click', function (ev) {
        if (ev.target.closest('button')) return;
        showPlayer(row.getAttribute('data-open'));
      });
    });
  }
  function frPaint() {
    const box = $('frxBody');
    if (!box) return;
    const tabs = $('frxTabs');
    if (tabs) { tabs.innerHTML = frTabsHtml(); frBindTabs(); }
    if (!signedIn()) { box.innerHTML = '<div class="frx-empty">' + t('frxGuest') + '</div>'; return; }
    if (!frData) { box.innerHTML = '<div class="frx-empty">…</div>'; return; }
    const q = frQ.trim().toLowerCase();
    const hit = function (p) { return !q || String(frName(p)).toLowerCase().indexOf(q) >= 0; };
    const out = [];
    if (frTab === 'req') {
      const inc = frData.reqIn.filter(function (r) { return hit(frData.map[r.requester]); });
      out.push(inc.length ? inc.map(function (r) {
        return frRowHtml(frData.map[r.requester], r.requester, frData.pres[r.requester],
          '<button class="frx-no" type="button" data-rej="' + esc(r.id) + '">' + t('frReject') + '</button>' +
          '<button class="frx-ok" type="button" data-acc="' + esc(r.id) + '">' + t('frAccept') + '</button>',
          frRating(frData.map[r.requester]));
      }).join('') : '<div class="frx-empty">' + t('frxNoReq') + '</div>');
      const sent = frData.reqOut.filter(function (r) { return hit(frData.map[r.addressee]); });
      if (sent.length) {
        out.push('<div class="frx-sub">' + t('frOutgoing') + '</div>');
        out.push(sent.map(function (r) {
          return frRowHtml(frData.map[r.addressee], r.addressee, frData.pres[r.addressee],
            '<span class="frx-tag">' + t('frPending') + '</span>', frRating(frData.map[r.addressee]));
        }).join(''));
      }
    } else {
      let list = frData.friends.filter(function (o) { return hit(frData.map[o.id]); });
      if (frTab === 'on') {
        list = list.filter(function (o) {
          const s = frPresence(frData.pres[o.id]);
          return s.cls === 'on' || s.cls === 'q';
        });
      }
      const rank = function (o) {
        const s = frPresence(frData.pres[o.id]);
        return (s.cls === 'off' ? 1 : 0);
      };
      list.sort(function (a, b) {
        const d = rank(a) - rank(b);
        if (d) return d;
        return String(frName(frData.map[a.id])).localeCompare(String(frName(frData.map[b.id])), 'ar');
      });
      out.push(list.length ? list.map(function (o) {
        return frRowHtml(frData.map[o.id], o.id, frData.pres[o.id], frFriendTail(frData.map[o.id], o.id, frData.pres[o.id]));
      }).join('') : '<div class="frx-empty">' + (frTab === 'on' ? t('frxNoOnline') : t('frxNoFriends')) + '</div>');
    }
    box.innerHTML = out.join('');
    frBind(box);
  }
  function frLoad() {
    if (!signedIn() || typeof Cloud === 'undefined' || !Cloud.friendsList) { frData = null; frPaint(); return; }
    const me = Cloud.uid();
    const seq = ++frSeq;
    const empty = { friends: [], reqIn: [], reqOut: [], map: {}, pres: {}, rows: [] };
    Cloud.friendsList().then(function (rows) {
      const list = rows || [];
      const ids = [];
      list.forEach(function (r) { ids.push(r.requester); ids.push(r.addressee); });
      const pres = Cloud.presence ? Cloud.presence(ids) : Promise.resolve({});
      return Promise.all([Cloud.profilesByIds(ids), pres]).then(function (res) {
        if (seq !== frSeq) return;
        const map = {};
        (res[0] || []).forEach(function (x) { map[x.id] = x; });
        const next = { friends: [], reqIn: [], reqOut: [], map: map, pres: res[1] || {}, rows: list };
        list.forEach(function (r) {
          if (r.status === 'accepted') {
            const other = r.requester === me ? r.addressee : r.requester;
            if (other && other !== me) next.friends.push({ id: other, rid: r.id });
          } else if (r.status === 'pending') {
            if (r.addressee === me) next.reqIn.push(r);
            else if (r.requester === me) next.reqOut.push(r);
          }
        });
        frData = next;
        frPaint();
      });
    }).catch(function () {
      if (seq !== frSeq) return;
      frData = empty;
      frPaint();
    });
  }
  function frMenu(id) {
    const p = (frData && frData.map[id]) || null;
    const rel = ((frData && frData.rows) || []).filter(function (r) {
      return r.status === 'accepted' && (r.requester === id || r.addressee === id);
    })[0];
    const body = '<div class="frx-menu">' +
      '<button class="frx-mi" id="frxMChal" type="button">' + pvi('swords') + '<span>' + t('frChallenge') + '</span></button>' +
      (rel ? '<button class="frx-mi danger" id="frxMDel" type="button">' + icon('trash') + '<span>' + t('frRemove') + '</span></button>' : '') +
      '</div>';
    openModal(esc(frName(p)), body,
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>',
      function (root) {
        root.querySelector('#frxMChal').addEventListener('click', function () { closeModal(); challengeFriend(id); });
        const del = root.querySelector('#frxMDel');
        if (del) del.addEventListener('click', function () {
          del.disabled = true;
          Cloud.removeFriend(rel.id).then(function () { closeModal(); toast(t('frRemoved')); frLoad(); })
            .catch(function () { del.disabled = false; toast(t('frErr')); });
        });
      });
  }
  function frAddSheet() {
    if (!signedIn()) { showAuth(); return; }
    const body = '<div class="frx-find">' +
        '<input class="tin" id="frxFind" type="text" autocomplete="off" placeholder="' + t('frSearchPh') + '">' +
        '<button class="acct-btn" id="frxGo" type="button">' + t('frFind') + '</button>' +
      '</div><div id="frxRes"></div>';
    openModal(t('frAdd'), body,
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>',
      function (root) {
        const res = root.querySelector('#frxRes');
        const run = function () {
          const q = (root.querySelector('#frxFind').value || '').trim();
          if (!q) return;
          res.innerHTML = '<div class="frx-empty">…</div>';
          Cloud.searchPlayers(q).then(function (ps) {
            const me = Cloud.uid();
            const others = (ps || []).filter(function (x) { return x.id !== me; });
            if (!others.length) { res.innerHTML = '<div class="frx-empty">' + t('frNoRes') + '</div>'; return; }
            res.innerHTML = others.map(function (x) {
              const rel = ((frData && frData.rows) || []).filter(function (r) { return r.requester === x.id || r.addressee === x.id; });
              let tail;
              if (rel.some(function (r) { return r.status === 'accepted'; })) tail = '<span class="frx-tag">' + t('frList') + '</span>';
              else if (rel.length) tail = '<span class="frx-tag">' + t('frPending') + '</span>';
              else tail = '<button class="acct-btn" data-add="' + esc(x.id) + '" type="button">' + t('frSend') + '</button>';
              return frRowHtml(x, x.id, (frData && frData.pres[x.id]) || null, tail, frRating(x));
            }).join('');
            res.querySelectorAll('[data-add]').forEach(function (b) {
              b.addEventListener('click', function () {
                b.disabled = true;
                Cloud.addFriend(b.getAttribute('data-add')).then(function () {
                  toast(t('frSent'));
                  b.outerHTML = '<span class="frx-tag">' + t('frPending') + '</span>';
                  frLoad();
                }).catch(function () { b.disabled = false; toast(t('frErr')); });
              });
            });
          }).catch(function () { res.innerHTML = '<div class="frx-empty">' + t('frErr') + '</div>'; });
        };
        root.querySelector('#frxGo').addEventListener('click', run);
        root.querySelector('#frxFind').addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });
        setTimeout(function () { root.querySelector('#frxFind').focus(); }, 140);
      });
  }
  function frNav() {
    const item = function (id, icn, lbl, on) {
      return '<button class="hm-n' + (on ? ' on' : '') + '" type="button" id="' + id + '">' + pvi(icn) + '<span>' + lbl + '</span></button>';
    };
    return '<div class="navsp" aria-hidden="true"></div><nav class="hm-nav pvx-nav">' +
      item('frNavHome', 'house-fill', t('hmNavHome')) +
      item('frNavFriends', 'users-fill', t('hmNavFriends'), true) +
      item('frNavMatch', 'trophy-fill', t('hmNavChal')) +
      item('frNavAcc', 'user-fill', t('hmNavAcc')) + '</nav>';
  }
  function renderFriends() {
    const root = $('frRoot');
    if (!root) return;
    root.innerHTML =
      '<div class="frx-head"><div></div>' +
        '<div class="frx-title">' + t('friends') + '</div>' +
        '<button class="frx-add" id="frxAdd" type="button" aria-label="' + t('frAdd') + '">' + pvi('friends') + '<i class="frx-addP">+</i></button>' +
      '</div>' +
      '<div class="frx-search"><span class="frx-mag">' + icon('search') + '</span>' +
        '<input id="frxQ" type="search" autocomplete="off" placeholder="' + t('frxSearch') + '" value="' + esc(frQ) + '"></div>' +
      '<div class="frx-tabs" id="frxTabs">' + frTabsHtml() + '</div>' +
      '<div class="frx-body" id="frxBody"></div>' +
      frNav();
    root.querySelector('#frxAdd').addEventListener('click', frAddSheet);
    const q = root.querySelector('#frxQ');
    q.addEventListener('input', function () { frQ = q.value; frPaint(); });
    frBindTabs(root);
    root.querySelector('#frNavHome').addEventListener('click', function () { showView('home'); });
    root.querySelector('#frNavMatch').addEventListener('click', function () { showChalPage(); });
    root.querySelector('#frNavAcc').addEventListener('click', function () { showProfilePage(); });
    frPaint();
    frLoad();
  }
  function showFriendsPage() {
    if (!signedIn()) { showAuth(); return; }
    frTab = 'all';
    frQ = '';
    frData = null;
    renderFriends();
    showView('friends');
  }
  /* presence is published for friends: idle, waiting for an opponent, in a match.
     it needs profiles.state / state_at (supabase/migrations/0007_presence.sql);
     until that runs, Cloud.presence and Cloud.setPresence fail quietly and the
     page falls back to last_seen alone. */
  function pushPresence() {
    try {
      if (!signedIn() || !Cloud.setPresence) return;
      let st = 'idle';
      if (typeof Online !== 'undefined' && S.net) {
        const sn = (Online.snap && Online.snap()) || null;
        if (sn && sn.status === 'playing') st = 'game';
        else if (sn && sn.status === 'waiting') st = 'waiting';
      }
      const now = Date.now();
      if (st === frPresState && (now - frPresAt) < 60000) return;
      frPresState = st;
      frPresAt = now;
      Cloud.setPresence(st);
    } catch (e) {}
  }

  /* ---------------- challenges page: daily / weekly / season ----------------
     progress is real: every finished win lands in S.profile.wl (offline and
     online alike, the same single writer as the achievements). A completed
     period is recorded once in chalDone, and the milestone rewards in chalGot
     open from those counters. No currency is created here. */
  var chzTab = 'day', chzTimer = null;
  var chzAlt = {};              /* per puzzle: play the other side when the position allows it */
  /* ---- the puzzles ----
     Every position is a real one: replayed move by move from the game named in
     `src` and checked legal by the engine. `rate` is measured by the engine
     (how many moves are legal, the material the player is down, the mate
     distance, whether the best move is quiet, and whether a shallow search
     even finds it) - never a hand-picked number. */
  var CHZ_POS = [
    { id: 'op19', ar: 'كمين الأوبرا', en: 'The Opera trap', at: 10,
      src: 'مورفي ضد الدوق وكونت إيزوار، باريس 1858', srcEn: 'Morphy vs Duke & Count, Paris 1858',
      fen: 'rn2kb1r/p3qppp/2p2n2/1N2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R b KQkq - 0 10',
      side: 'b', goal: 'win', rate: 1040, alt: false },
    { id: 'st30', ar: 'ضغط على القلب', en: 'Pressure in the centre', at: 16,
      src: 'شتاينتز ضد فون باردليبن، هاستينغز 1895', srcEn: 'Steinitz vs von Bardeleben, Hastings 1895',
      fen: 'r3k2r/pppqn1pp/5p2/8/3P4/5N2/PP2QPPP/R3R1K1 w kq - 2 16',
      side: 'w', goal: 'win', rate: 1030, alt: true },
    { id: 'it12', ar: 'الافتتاح الإيطالي', en: 'The Italian game', at: 6,
      src: 'افتتاح إيطالي قياسي (نظرية معروفة)', srcEn: 'Standard Italian opening (known theory)',
      pre: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+'],
      side: 'w', goal: 'win', rate: 1130, alt: false },
    { id: 'op18', ar: 'تضحية الحصان', en: 'The knight sacrifice', at: 10,
      src: 'مورفي ضد الدوق وكونت إيزوار، باريس 1858', srcEn: 'Morphy vs Duke & Count, Paris 1858',
      fen: 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq b6 0 10',
      side: 'w', goal: 'win', rate: 1230, alt: false },
    { id: 'op30', ar: 'مات في تلاتة', en: 'Mate in three', at: 16,
      src: 'مورفي ضد الدوق وكونت إيزوار، باريس 1858', srcEn: 'Morphy vs Duke & Count, Paris 1858',
      fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
      side: 'w', goal: 'win', rate: 1240, alt: false },
    { id: 'st46', ar: 'رخ في السابع', en: 'Rook on the seventh', at: 23,
      src: 'شتاينتز ضد فون باردليبن، هاستينغز 1895', srcEn: 'Steinitz vs von Bardeleben, Hastings 1895',
      fen: 'r1r3k1/pp1q1R1p/5pp1/3p2N1/6Q1/8/PP3PPP/2R3K1 w - - 3 24',
      side: 'w', goal: 'win', rate: 1270, alt: false },
    { id: 'nj9', ar: 'الدفاع الصقلي', en: 'The Sicilian', at: 5,
      src: 'صقلي ناجدورف (نظرية معروفة)', srcEn: 'Najdorf Sicilian (known theory)',
      pre: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3'],
      side: 'b', goal: 'win', rate: 1280, alt: false },
    { id: 'st15', ar: 'بندق في القلب', en: 'Pawn in the centre', at: 8,
      src: 'شتاينتز ضد فون باردليبن، هاستينغز 1895', srcEn: 'Steinitz vs von Bardeleben, Hastings 1895',
      fen: 'r1bqk2r/ppp2ppp/2n2n2/3P4/1bBP4/2N2N2/PP3PPP/R1BQK2R b KQkq - 0 8',
      side: 'b', goal: 'win', rate: 1280, alt: true },
    { id: 'op16', ar: 'الوزير على b3', en: 'Queen on b3', at: 9,
      src: 'مورفي ضد الدوق وكونت إيزوار، باريس 1858', srcEn: 'Morphy vs Duke & Count, Paris 1858',
      fen: 'rn2kb1r/pp2qppp/2p2n2/4p3/2B1P3/1QN5/PPP2PPP/R1B1K2R w KQkq - 0 9',
      side: 'w', goal: 'win', rate: 1340, alt: true },
    { id: 'im18', ar: 'هجوم الجناح', en: 'Wing attack', at: 10,
      src: 'أندرسن ضد كيزيريتسكي، لندن 1851', srcEn: 'Anderssen vs Kieseritzky, London 1851',
      fen: 'rnb1kb1r/p2p1ppp/2p5/1B3Nqn/4Pp2/3P4/PPP3PP/RNBQ1K1R w kq - 0 10',
      side: 'w', goal: 'win', rate: 1340, alt: true },
    { id: 'im32', ar: 'المركز قبل كل حاجة', en: 'Centre first', at: 17,
      src: 'أندرسن ضد كيزيريتسكي، لندن 1851', srcEn: 'Anderssen vs Kieseritzky, London 1851',
      fen: 'rnb1k1nr/p2p1ppp/5q2/1pb2N1P/4PBP1/2NP1Q2/PPP5/R4KR1 w kq - 3 17',
      side: 'w', goal: 'win', rate: 1500, alt: true },
    { id: 'op26', ar: 'هدوء قبل العاصفة', en: 'Calm before the storm', at: 14,
      src: 'مورفي ضد الدوق وكونت إيزوار، باريس 1858', srcEn: 'Morphy vs Duke & Count, Paris 1858',
      fen: '4kb1r/p2rqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2K4R w k - 0 14',
      side: 'w', goal: 'win', rate: 1510, alt: false },
    { id: 'im40', ar: 'مات الخالد', en: 'The Immortal mate', at: 21,
      src: 'أندرسن ضد كيزيريتسكي، لندن 1851', srcEn: 'Anderssen vs Kieseritzky, London 1851',
      fen: 'r1b1k1nr/p2p1ppp/n2B4/1p1NPN1P/6P1/3P1Q2/P1P1K3/q5b1 w kq - 2 21',
      side: 'w', goal: 'win', rate: 1670, alt: false }
  ];
  function chzTierOf(rate) { return rate < 1250 ? 'easy' : (rate < 1500 ? 'med' : 'hard'); }
  function chzStarsOf(rate) { return rate < 1000 ? 1 : (rate < 1300 ? 2 : (rate < 1600 ? 3 : (rate < 1900 ? 4 : 5))); }
  function chzPoolOf(kind) {
    const tier = kind === 'day' ? 'easy' : (kind === 'week' ? 'med' : 'hard');
    const list = CHZ_POS.filter(function (q) { return chzTierOf(q.rate) === tier; });
    return list.length ? list : CHZ_POS;
  }
  function chzSeq(kind) {
    if (kind === 'day') return Math.floor(chzStart('day') / 86400000);
    if (kind === 'week') return Math.floor(chzStart('week') / 86400000 / 7);
    const d = new Date();
    return d.getFullYear() * 12 + d.getMonth();
  }
  function chzCurrent(kind) {
    const pool = chzPoolOf(kind);
    const i = ((chzSeq(kind) % pool.length) + pool.length) % pool.length;
    return pool[i];
  }
  function chzPzName(q) { return S.lang === 'ar' ? q.ar : q.en; }
  function chzPzSrc(q) { return S.lang === 'ar' ? q.src : (q.srcEn || q.src); }
  function chzFlipFen(fen) {
    const parts = String(fen).split(' ');
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    return parts.join(' ');
  }
  /* what a win on this puzzle is worth, in the same currency pzFinish() pays:
     the rating points it would add. Same K, same expectation, so the card can
     never promise a number the scoring does not deliver, and a harder puzzle is
     always worth more than an easier one. */
  function chzWinPoints(q) {
    const p = S.profile || {};
    const n = (typeof p.pzn === 'number') ? p.pzn : 0;
    const K = n < 20 ? 32 : 16;
    const ex = 1 / (1 + Math.pow(10, ((q.rate || 1000) - pzNow()) / 400));
    const rated = !(p.pza && p.pza[chzKey(chzTab)]);
    return { gain: Math.max(0, Math.round(K * (1 - ex))), rated: rated };
  }

  /* the puzzle rating: its own number, nothing to do with the match rating */
  function pzNow() {
    const r = S.profile && S.profile.pzr;
    return (typeof r === 'number' && r > 0) ? r : 800;
  }
  function pzStarsHtml(rate) {
    const n = chzStarsOf(rate);
    let h = '';
    for (let i = 1; i <= 5; i++) h += '<i class="chz-st' + (i <= n ? ' on' : '') + '">' + icon('star') + '</i>';
    return h;
  }
  var CHZ_REWARDS = [
    { id: 'crown', ic: 'crown', c: 'chalC_crown', when: function (n) { return (n.day || 0) >= 1; } },
    { id: 'coin', ic: 'coin', c: 'chalC_coin', when: function (n) { return (n.day || 0) >= 3; } },
    { id: 'gem', ic: 'gem', c: 'chalC_gem', when: function (n) { return (n.week || 0) >= 1; } },
    { id: 'medal', ic: 'medal', c: 'chalC_medal', when: function (n) { return (n.season || 0) >= 1; } }
  ];
  function chzMidnight() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function chzMonday() {
    const d = new Date(); const back = (d.getDay() + 6) % 7;
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    m.setDate(m.getDate() - back); return m.getTime();
  }
  function chzMonth() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  function chzStart(kind) { return kind === 'day' ? chzMidnight() : (kind === 'week' ? chzMonday() : chzMonth()); }
  function chzEnd(kind) {
    const d = new Date(chzStart(kind));
    if (kind === 'day') d.setDate(d.getDate() + 1);
    else if (kind === 'week') d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
    return d.getTime();
  }
  /* a period holds exactly one puzzle now: it is done when that puzzle is
     solved, and the target is one */
  function chzPeriod(kind) {
    const q = chzCurrent(kind);
    const key = chzKey(kind);
    const solved = !!(S.profile.pzs && S.profile.pzs[key] === q.id);
    return { got: solved ? 1 : 0, target: 1, end: chzEnd(kind), q: q, key: key, solved: solved };
  }
  function chzKey(kind) {
    const d = new Date(chzStart(kind));
    const md = (d.getMonth() + 1) + '-' + d.getDate();
    return kind === 'day' ? 'd' + d.getFullYear() + '-' + md
      : (kind === 'week' ? 'w' + d.getFullYear() + '-' + md : 's' + d.getFullYear() + '-' + (d.getMonth() + 1));
  }
  function chzDone(kind) {
    const p = S.profile;
    return !!(p.chalDone && p.chalDone[kind] === chzKey(kind));
  }
  /* closes any period whose target is met, once, and opens the rewards it earns.
     idempotent, so it can run on every render as well as on every win. */
  function chzSettle() {
    const p = S.profile;
    const done = p.chalDone || (p.chalDone = {});
    const cnt = p.chalN || (p.chalN = { day: 0, week: 0, season: 0 });
    const got = p.chalGot || (p.chalGot = {});
    let changed = false;
    ['day', 'week', 'season'].forEach(function (k) {
      const per = chzPeriod(k);
      if (per.got < per.target) return;
      const key = chzKey(k);
      if (done[k] === key) return;
      done[k] = key;
      cnt[k] = (cnt[k] || 0) + 1;
      changed = true;
    });
    CHZ_REWARDS.forEach(function (r) {
      if (!got[r.id] && r.when(cnt)) { got[r.id] = Date.now(); changed = true; }
    });
    if (changed) saveProfile();
    return changed;
  }
  /* called from bumpStats for every win: record the win, then settle the periods */
  function chzWin(ts) {
    const p = S.profile;
    const wl = p.wl || (p.wl = []);
    wl.push(ts || Date.now());
    if (wl.length > 400) wl.splice(0, wl.length - 400);
    chzSettle();
  }
  function chzClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), q = s % 60;
    const z = function (n) { return (n < 10 ? '0' : '') + n; };
    return z(h) + ':' + z(m) + ':' + z(q);
  }
  function chzTick() {
    const el = $('chzClock');
    if (!el) return;
    el.textContent = chzClock(chzPeriod(chzTab).end - Date.now());
  }
  function chzTitle(kind) { return t(kind === 'day' ? 'chalDailyT' : (kind === 'week' ? 'chalWeekT' : 'chalSeasonT')); }
  function chzRewardTile(r, got) {
    const on = !!got[r.id];
    return '<button class="chz-rw' + (on ? ' on' : ' off') + '" type="button" data-rw="' + r.id + '">' +
      '<span class="chz-rwi ' + r.id + '">' + pvi(r.ic) + '</span>' +
      '<i class="chz-rwb">' + (on ? icon('check') : pvi('lock')) + '</i></button>';
  }
  function chzRewardsSheet() {
    const p = S.profile;
    const cnt = p.chalN || {};
    const got = p.chalGot || {};
    const body = '<div class="chz-list">' + CHZ_REWARDS.map(function (r) {
      const on = !!got[r.id];
      return '<div class="chz-li' + (on ? ' on' : '') + '">' +
        '<span class="chz-lwi ' + r.id + '">' + pvi(r.ic) + '</span>' +
        '<span class="chz-ltx"><b>' + t('chalR_' + r.id) + '</b><span>' + t(r.c) + '</span></span>' +
        '<span class="chz-lst">' + (on ? t('chalGot') : t('chalLocked')) + '</span></div>';
    }).join('') + '</div>';
    openModal(t('chalAll'), body, '<button class="btn ghost" data-close="1" type="button">' + t('done') + '</button>', function () {});
  }
  /* start the current challenge: the position is the game, the engine is the
     opponent and the judge, and only the real result counts as a solve */
  /* A challenge that names a colour ("win with white") has one way in: the side
     it names. Only a challenge whose condition names no side is open to either
     colour, and only that one asks which side to play. */
  function chzFreeSide(q) { return !q || !q.side || q.anySide === true; }

  /* the side is chosen before every attempt, so the card no longer needs a
     swap toggle: the position preview and the picker are the two doors in */
  function chzStartWith(q, side) {
    const kind = chzTab;
    const flipped = side !== q.side;
    const opts = {
      color: side,
      diff: 'medium',
      clockMin: 0,
      pzData: { id: q.id, key: chzKey(kind), goal: q.goal, tier: chzTierOf(q.rate), rate: q.rate, tab: kind, side: side, maxMoves: q.maxMoves || 0, moves: 0 }
    };
    if (q.pre && q.pre.length) opts.preload = q.pre.slice();
    if (q.fen) opts.fen = flipped ? chzFlipFen(q.fen) : q.fen;
    newGame(opts);
  }

  /* pick a side: the puzzle's own side is named, and the other one says plainly
     that it is the same position played from the other side */
  function chzSideSheet(q) {
    const own = q.side === 'w' ? 'w' : 'b';
    const other = own === 'w' ? 'b' : 'w';
    const canFlip = !!q.fen;
    const row = function (s, sub, cls) {
      return '<button class="chs-opt ' + cls + '" data-side="' + s + '" type="button">' +
        '<span class="chs-dot ' + s + '"></span>' +
        '<span class="chs-tx"><b>' + t(s === 'w' ? 'white' : 'black') + '</b>' +
        '<span>' + sub + '</span></span></button>';
    };
    let body = row(own, t('chalSideOwn'), 'own');
    if (canFlip) body += row(other, t('chalSideOther'), 'other');
    openModal(t('chalPickSide'), body, '', function (root) {
      root.querySelectorAll('[data-side]').forEach(function (b) {
        b.addEventListener('click', function () {
          closeModal();
          chzStartWith(q, b.getAttribute('data-side'));
        });
      });
    });
  }

  /* look at the position first: a still board, no clock, nothing started */
  function chzPreviewSheet(q) {
    const pos = E.parseFen(q.fen || E.START);
    let cells = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const i = sqFromRC(r, c);
        const p = pos.board[i];
        const dark = ((Math.floor(i / 8) + (i % 8)) % 2 === 1);
        cells += '<div class="chp-sq' + (dark ? ' d' : '') + '">' +
          (p ? '<span class="chp-p">' + pieceMarkup(p.toLowerCase(), p === p.toUpperCase() ? 'w' : 'b') + '</span>' : '') +
          '</div>';
      }
    }
    const body = '<div class="chp-bd">' + cells + '</div>' +
      '<div class="chp-goal">' + t(q.goal === 'draw' ? 'chalGoalDraw' : (q.side === 'w' ? 'chalWinWhite' : 'chalWinBlack')) + '</div>';
    const free = chzFreeSide(q);
    openModal(t('chalViewPos'), body,
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
      '<button class="btn primary" id="chpGo" type="button">' + t(free ? 'chalPickSide' : 'chalPlay') + '</button>',
      function (root) {
        root.querySelector('#chpGo').addEventListener('click', function () {
          closeModal();
          setTimeout(function () {
            if (free) chzSideSheet(q); else chzStartWith(q, q.side);
          }, 150);
        });
      });
  }
  function chzDayKeyAt(ts) {
    const d = new Date(ts);
    return 'd' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  /* called from finishGame: the one place a challenge result is scored */
  function pzFinish() {
    const pz = S.pz;
    if (!pz || !pz.id) return;
    S.pz = null;
    const won = pz.goal === 'draw' ? (S.result === 'draw') : (S.result === 'win');
    const over = pz.maxMoves > 0 && pz.moves > pz.maxMoves;
    const ok = won && !over;
    const p = S.profile;
    const before = pzNow();
    /* one rated attempt per period, so a replay cannot farm the number */
    const rated = !(p.pza && p.pza[pz.key]);
    if (rated) {
      const n = (typeof p.pzn === 'number') ? p.pzn : 0;
      const K = n < 20 ? 32 : 16;
      const ex = 1 / (1 + Math.pow(10, (pz.rate - before) / 400));
      p.pzr = Math.max(100, Math.min(3000, Math.round(before + K * ((ok ? 1 : 0) - ex))));
      p.pzn = n + 1;
      p.pza = p.pza || {};
      p.pza[pz.key] = 1;
    }
    if (ok) {
      p.pzs = p.pzs || {};
      const already = p.pzs[pz.key] === pz.id;
      p.pzs[pz.key] = pz.id;
      if (!already) {
        const st = p.pzst || (p.pzst = { n: 0, streak: 0, last: '', week: 0, season: 0, high: 0 });
        st.n = (st.n || 0) + 1;
        const today = chzDayKeyAt(Date.now());
        if (st.last !== today) {
          st.streak = (st.last === chzDayKeyAt(Date.now() - 86400000)) ? (st.streak || 0) + 1 : 1;
          st.last = today;
        }
        if (pz.tier === 'med') st.week = (st.week || 0) + 1;
        if (pz.tier === 'hard') st.season = (st.season || 0) + 1;
        if (pz.rate >= 1500) st.high = 1;
      }
    }
    chzSettle();
    saveProfile();
    const after = pzNow();
    const d = after - before;
    const line = (ok ? t('chalSolved') : t('chalFailed')) + ' · ' + t('chalRating') + ' ' + after +
      (rated ? ' (' + (d >= 0 ? '+' : '') + d + ')' : '');
    setTimeout(function () { toast(line); }, 700);
  }

  function chzNav() {
    const item = function (id, icn, lbl, on) {
      return '<button class="hm-n' + (on ? ' on' : '') + '" type="button" id="' + id + '">' + pvi(icn) + '<span>' + lbl + '</span></button>';
    };
    return '<div class="navsp" aria-hidden="true"></div><nav class="hm-nav pvx-nav">' +
      item('chzNavHome', 'house-fill', t('hmNavHome')) +
      item('chzNavFriends', 'users-fill', t('hmNavFriends')) +
      item('chzNavMatch', 'trophy-fill', t('hmNavChal'), true) +
      item('chzNavAcc', 'user-fill', t('hmNavAcc')) + '</nav>';
  }
  function chzPaint() {
    const root = $('chalRoot');
    if (!root) return;
    chzSettle();
    const per = chzPeriod(chzTab);
    const q = per.q;
    const done = per.solved;
    const got = S.profile.chalGot || {};
    const tier = chzTierOf(q.rate);
    root.innerHTML =
      '<div class="chz-head"><div class="chz-title">' + t('chalTitle') + '</div>' +
        '<span class="chz-prate" title="' + t('chalRating') + '">' + pvi('star') + '<b>' + pzNow() + '</b>' +
          '<i class="chz-pl">' + t('chalRatingShort') + '</i></span></div>' +
      '<div class="chz-tabs">' +
        ['day', 'week', 'season'].map(function (k) {
          return '<button class="chz-tab' + (chzTab === k ? ' on' : '') + '" type="button" data-ct="' + k + '">' +
            t(k === 'day' ? 'chalTabDay' : (k === 'week' ? 'chalTabWeek' : 'chalTabSeason')) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="chz-card">' +
        '<div class="chz-info">' +
          '<div class="chz-badges">' +
            '<span class="chz-tier ' + tier + '">' + t('chalTier_' + tier) + '</span>' +
            '<span class="chz-stars">' + pzStarsHtml(q.rate) + '</span>' +
            '<span class="chz-rl">' + t('chalDiffShort') + '</span>' +
            '<span class="chz-rate">' + q.rate + '</span>' +
            (done ? '<i class="chz-ok">' + icon('check') + '</i>' : '') +
          '</div>' +
          '<div class="chz-ct">' + esc(chzPzName(q)) + '</div>' +
          '<div class="chz-cs">' + t(q.goal === 'draw' ? 'chalGoalDraw' : (q.side === 'w' ? 'chalWinWhite' : 'chalWinBlack')) + '</div>' +
          '<div class="chz-src">' + esc(chzPzSrc(q)) + '</div>' +
          '<div class="chz-left">' + t('chalLeft') + '</div>' +
          '<div class="chz-time"><span id="chzClock">' + chzClock(per.end - Date.now()) + '</span>' + icon('clock') + '</div>' +
        '</div>' +
        '<div class="chz-art">' +
          (function () {
            const wp = chzWinPoints(q);
            return '<span class="chz-pts' + (wp.rated ? '' : ' off') + '">' +
              (wp.rated ? '<b>+' + wp.gain + '</b> ' + t('chalPtsWin') : t('chalPtsDone')) + '</span>';
          })() +
          '<span class="chz-cup"></span></div>' +
        '<button class="chz-view" id="chzView" type="button">' + t('chalViewPos') + '</button>' +
        '<button class="chz-play" id="chzPlay" type="button">' + (done ? t('chalPlayAgain') : t('chalPlay')) + '</button>' +
      '</div>' +
      '<div class="chz-rhead"><span class="chz-rh">' + t('chalRewards') + '</span>' +
        '<button class="chz-all" id="chzAll" type="button">' + t('hmSeeAll') + pvi('caret-right') + '</button></div>' +
      '<div class="chz-rws">' + CHZ_REWARDS.map(function (r) { return chzRewardTile(r, got); }).join('') + '</div>' +
      chzNav();
    root.querySelectorAll('[data-ct]').forEach(function (b) {
      b.addEventListener('click', function () { chzTab = b.getAttribute('data-ct'); chzPaint(); });
    });
    root.querySelectorAll('[data-rw]').forEach(function (b) {
      b.addEventListener('click', function () { chzRewardsSheet(); });
    });
    root.querySelector('#chzAll').addEventListener('click', function () { chzRewardsSheet(); });
    root.querySelector('#chzPlay').addEventListener('click', function () {
      if (chzFreeSide(q)) { chzSideSheet(q); return; }
      chzStartWith(q, q.side);
    });
    const viewBtn = root.querySelector('#chzView');
    if (viewBtn) viewBtn.addEventListener('click', function () { chzPreviewSheet(q); });
    root.querySelector('#chzNavHome').addEventListener('click', function () { showView('home'); });
    root.querySelector('#chzNavFriends').addEventListener('click', function () { showFriendsPage(); });
    root.querySelector('#chzNavAcc').addEventListener('click', function () { showProfilePage(); });
    clearInterval(chzTimer);
    chzTimer = setInterval(chzTick, 1000);
  }
  function renderChalPage() { chzPaint(); }
  function showChalPage(tab) {
    if (tab === 'day' || tab === 'week' || tab === 'season') chzTab = tab;
    chzPaint();
    showView('chal');
  }

  function showAccount() {
    if (!signedIn()) { showAuth(); return; }
    const body =
      '<div class="acct-line"><span class="field-label">' + t('acctEmail') + '</span>' +
        '<span class="acct-mail">' + esc(Cloud.mail()) + '</span></div>' +
      '<button class="field arch-row" id="acChgPass" type="button">' +
        '<span class="field-label">' + t('acctChangePass') + '</span><span class="field-sub">›</span></button>' +
      '<button class="field arch-row" id="acChgMail" type="button">' +
        '<span class="field-label">' + t('acctChangeEmail') + '</span><span class="field-sub">›</span></button>' +
      '<button class="acct-btn danger acct-out" id="acOut" type="button">' + t('acctOut') + '</button>';
    openModal(t('acctSettings'), body,
      '<button class="btn primary" data-close="1" type="button">' + t('done') + '</button>',
      function (root) {
        root.querySelector('#acChgPass').addEventListener('click', function () { closeModal(); setTimeout(showChangePass, 140); });
        root.querySelector('#acChgMail').addEventListener('click', function () { closeModal(); setTimeout(showChangeMail, 140); });
        root.querySelector('#acOut').addEventListener('click', function () {
          Cloud.signOut();
          S.profile.pid = '';
          saveProfile();
          closeModal(); toast(t('acctOut')); showView('home');
        });
      });
  }

  function showChangePass() {
    openModal(t('acctChangePass'),
      '<div class="field col"><div class="field-label">' + t('acctNewPass') + '</div>' +
      '<input class="tin" id="chPass" type="password" autocomplete="new-password" placeholder="••••••••"></div>',
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
      '<button class="btn primary" id="chPassGo" type="button">' + t('pSave') + '</button>',
      function (root) {
        root.querySelector('#chPassGo').addEventListener('click', function () {
          const pw = root.querySelector('#chPass').value || '';
          if (pw.length < 6) { toast(t('acctPassShort')); return; }
          this.disabled = true;
          const btn = this;
          Cloud.updatePassword(pw).then(function () { closeModal(); toast(t('acctSaved')); })
            .catch(function (e) {
              btn.disabled = false;
              toast(/same_password|different from the old/i.test(String((e && e.message) || '')) ? t('acctSame') : t('acctErr'));
            });
        });
      });
  }

  function showChangeMail() {
    openModal(t('acctChangeEmail'),
      '<div class="field col"><div class="field-label">' + t('acctNewMail') + '</div>' +
      '<input class="tin" id="chMail" type="email" inputmode="email" autocomplete="email" spellcheck="false" placeholder="you@gmail.com"></div>',
      '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
      '<button class="btn primary" id="chMailGo" type="button">' + t('pSave') + '</button>',
      function (root) {
        root.querySelector('#chMailGo').addEventListener('click', function () {
          const m = (root.querySelector('#chMail').value || '').trim();
          if (!m || m.indexOf('@') < 1) { toast(t('acctNeed')); return; }
          this.disabled = true;
          const btn = this;
          Cloud.updateEmail(m).then(function () { closeModal(); toast(t('acctMailSent')); })
            .catch(function () { btn.disabled = false; toast(t('acctErr')); });
        });
      });
  }

  function ensurePid() {
    if (!signedIn() || !Cloud.ready() || !Cloud.signedIn()) return Promise.resolve('');
    if (S.profile.pid) return Promise.resolve(S.profile.pid);
    return Cloud.getProfile().then(function (p) {
      if (p && p.public_id) { S.profile.pid = p.public_id; saveProfile(); }
      return S.profile.pid || '';
    }).catch(function () { return ''; });
  }

  function afterAuth() {
    toast(t('acctSignedAs') + ' ' + Cloud.mail());
    setTimeout(function () { try { Online.resume(); } catch (e) {} }, 500);
    Cloud.getProfile().then(function (p) {
      if (!p) {
        return Cloud.saveProfile({ username: S.profile.name || '', country: S.profile.country || '' })
          .then(function () { return Cloud.getProfile(); })
          .then(function (p2) { if (p2 && p2.public_id) S.profile.pid = p2.public_id; saveProfile(); })
          .catch(function () {});
      }
      if (p.username) S.profile.name = p.username;
      if (p.country) S.profile.country = p.country;
      if (p.bio) S.profile.bio = p.bio;
      if (p.avatar) S.profile.avatar = p.avatar;
      if (p.public_id) S.profile.pid = p.public_id;
      if (typeof p.rating === 'number') noteRating(p.rating);
      if (p.stats && typeof p.stats === 'object' && (p.stats.games || 0) >= (S.profile.games || 0)) {
        ['games', 'wins', 'losses', 'draws', 'streak', 'best'].forEach(function (k) {
          if (typeof p.stats[k] === 'number') S.profile[k] = p.stats[k];
        });
      }
      const cloudGames = (p.stats && p.stats.games) || 0;
      if (!S.profile.merged && (S.profile.games || 0) > cloudGames) {
        Cloud.saveProfile({ stats: {
          games: S.profile.games || 0, wins: S.profile.wins || 0,
          losses: S.profile.losses || 0, draws: S.profile.draws || 0,
          streak: S.profile.streak || 0, best: S.profile.best || 0
        } }).catch(function () {});
        S.profile.merged = true;
        toast(t('guestMerged'));
      } else if (!S.profile.merged) {
        S.profile.merged = true;
      }
      saveProfile(); applyLang(); render();
      try { Cloud.touchSeen(); } catch (e) {}
      return true;
    }).catch(function () {});
  }

  function cloudPushGame(rec) {
    if (!Cloud.ready() || !Cloud.signedIn() || !rec) return;
    if (rec.online) return;            /* online results are stored by the server */
    try {
      const me = Cloud.uid();
      const iAmWhite = rec.color === 'w';
      const res = rec.result === 'draw' ? 'draw'
        : (rec.result === 'win' ? (iAmWhite ? 'white' : 'black') : (iAmWhite ? 'black' : 'white'));
      const uci = (rec.plies || []).map(function (p) { return sqName(p.f) + sqName(p.t); }).join(' ');
      Cloud.pushGame({
        white_id: iAmWhite ? me : null,
        black_id: iAmWhite ? null : me,
        white_name: iAmWhite ? (S.profile.name || '') : '',
        black_name: iAmWhite ? '' : (S.profile.name || ''),
        result: res,
        reason: rec.reason || '',
        moves: uci,
        clock_min: rec.clockMin || 0,
        online: !!rec.online
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------------- settings ---------------- */
  function showSettings() {
    const body =
      '<div class="field"><div class="field-label">' + t('language') + '</div>' +
        segHtml('segLang', [{ v: 'ar', l: 'العربية' }, { v: 'en', l: 'English' }], S.lang) + '</div>' +
      '<div class="field col theme-field"><div class="field-label">' + t('themeLabel') + '</div>' +
        '<div class="theme-grid" id="themeGrid" role="radiogroup">' + Themes.visible().map(function (th) {
          return '<button type="button" class="theme-chip' + (Themes.get() === th.id ? ' on' : '') + '" role="radio" aria-checked="' + (Themes.get() === th.id) + '" data-theme-id="' + th.id + '" ' +
            'style="--tg:' + th.g + ';--ta:' + th.a + ';--tl:' + th.l + ';--td:' + th.d + '">' +
            '<span class="theme-sw"><i></i><i></i><i></i><i></i><b></b>' +
              '<span class="theme-k" aria-hidden="true">' + pieceMarkup('k', 'w') + '</span></span>' +
            '<span class="theme-nm">' + (S.lang === 'en' ? th.en : th.ar) + '</span></button>';
        }).join('') + '</div></div>' +
      '<div class="field col pcset-field"><div class="field-label">' + t('piecesLabel') + '</div>' +
        '<div class="pcset-grid" id="pcsetGrid" role="radiogroup">' +
          [['classic', t('pcsClassic')], ['flat', t('pcsFlat')], ['wood', t('pcsWood')], ['cyber', t('pcsCyber')]].map(function (it) {
            const on = (S.pieceSet || 'classic') === it[0];
            return '<button type="button" class="pcset-chip' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-set="' + it[0] + '">' +
              '<span class="pcset-prev"><i class="pl">' + pieceMarkup('n', 'w', it[0]) + '</i><i class="pd">' + pieceMarkup('n', 'b', it[0]) + '</i></span>' +
              '<span class="pcset-nm">' + it[1] + '</span></button>';
          }).join('') + '</div></div>' +
      '<div class="field"><div><div class="field-label">' + t('sound') + '</div></div>' +
        '<div class="switch ' + (S.sound ? 'on' : '') + '" id="swSound"></div></div>' +
      '<div class="field"><div><div class="field-label">' + t('haptics') + '</div></div>' +
        '<div class="switch ' + (S.haptics ? 'on' : '') + '" id="swHaptics"></div></div>' +
      '<div class="field"><div><div class="field-label">' + t('coordinates') + '</div></div>' +
        '<div class="switch ' + (S.coords ? 'on' : '') + '" id="swCoords"></div></div>' +
      '<div class="field"><div><div class="field-label">' + t('premove') + '</div></div>' +
        '<div class="switch ' + (S.premoveOn ? 'on' : '') + '" id="swPremove"></div></div>' +
      '<div class="field col vol-card">' +
        '<div class="vol-head"><div><div class="field-label">' + t('music') + '</div></div>' +
          '<div class="switch ' + (S.music ? 'on' : '') + '" id="swMusic"></div></div>' +
        '<div class="vol-line">' +
          '<span class="vol-ic" id="volMute" role="button" aria-label="' + t('musicVol') + '"></span>' +
          '<span class="vol-pct" id="volPct">' + Math.round(S.musicVol * 100) + '%</span>' +
          '<input class="slider vol-slider" id="musicVol" type="range" min="0" max="100" step="1" value="' + Math.round(S.musicVol * 100) + '">' +
        '</div></div>';
    openModal(t('settingsTitle'), body, '<button class="btn primary" data-close="1" type="button">' + t('done') + '</button>', function (root) {
      root.querySelectorAll('.pcset-chip').forEach(function (b) {
        b.addEventListener('click', function () {
          setPieceSet(b.getAttribute('data-set'));
          root.querySelectorAll('.pcset-chip').forEach(function (x) {
            const on = x === b;
            x.classList.toggle('on', on);
            x.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        });
      });
      root.querySelectorAll('.theme-chip').forEach(function (b) {
        b.addEventListener('click', function () {
          Themes.set(b.getAttribute('data-theme-id'));
          root.querySelectorAll('.theme-chip').forEach(function (x) {
            const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        });
      });
      bindSeg(root, 'segLang', function (v) {
        S.lang = v; savePrefs(); applyLang(); render();
        /* repaint the sheet in the language he just picked */
        closeModal(); setTimeout(showSettings, 120);
      });
      const volIn = root.querySelector('#musicVol');
      const pctEl = root.querySelector('#volPct');
      const muteEl = root.querySelector('#volMute');
      const swMusicEl = root.querySelector('#swMusic');
      let lastVol = S.musicVol > 0 ? S.musicVol : 0.35;
      const paintVol = function () {
        const p = Math.round(S.musicVol * 100);
        pctEl.textContent = p + '%';
        volIn.value = p;
        volIn.style.setProperty('--fill', p + '%');
        muteEl.innerHTML = icon(p > 0 ? 'speaker' : 'music');
        muteEl.classList.toggle('on', p > 0);
      };
      paintVol();
      root.querySelector('#swMusic').addEventListener('click', function () {
        S.music = !S.music; this.classList.toggle('on', S.music);
        Music.setEnabled(S.music); savePrefs();
        if (S.music && S.view !== 'game') Music.play();
        syncMusicBtn();
      });
      volIn.addEventListener('input', function () {
        S.musicVol = Number(this.value) / 100;
        if (S.musicVol > 0) lastVol = S.musicVol;
        Music.setVolume(S.musicVol);
        if (S.musicVol > 0 && !S.music) {
          S.music = true; swMusicEl.classList.add('on');
          Music.setEnabled(true);
          syncMusicBtn();
          if (S.view !== 'game') Music.play();
        }
        savePrefs(); paintVol();
      });
      muteEl.addEventListener('click', function () {
        if (S.musicVol > 0) { lastVol = S.musicVol; S.musicVol = 0; }
        else { S.musicVol = lastVol || 0.35; }
        Music.setVolume(S.musicVol);
        if (S.musicVol > 0 && !S.music) {
          S.music = true; swMusicEl.classList.add('on'); Music.setEnabled(true);
          if (S.view !== 'game') Music.play();
        }
        savePrefs(); paintVol();
      });
      root.querySelector('#swSound').addEventListener('click', function () {
        S.sound = !S.sound; this.classList.toggle('on', S.sound);
        SoundSystem.setEnabled(S.sound); savePrefs();
        if (S.sound) SoundSystem.preview('move.p');
      });
      root.querySelector('#swHaptics').addEventListener('click', function () {
        S.haptics = !S.haptics; this.classList.toggle('on', S.haptics); savePrefs();
      });
      root.querySelector('#swCoords').addEventListener('click', function () {
        S.coords = !S.coords; this.classList.toggle('on', S.coords);
        $('wrap').classList.toggle('nocoords', !S.coords); savePrefs();
      });
      root.querySelector('#swPremove').addEventListener('click', function () {
        S.premoveOn = !S.premoveOn; this.classList.toggle('on', S.premoveOn);
        if (!S.premoveOn) { S.premoveQ = []; S.premoveSel = -1; paintPremove(); }
        savePrefs(); render();
      });
    });
  }

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  /* ---------------- home screen: rising embers ---------------- */
  const FX = (function () {
    let cv = null, cx = null, raf = 0, W = 0, H = 0, running = false, last = 0;
    let parts = [], acc = 0;
    const MAX = 120, RATE = 44;
    const sprites = {};

    function spriteFor(h) {
      const k = Math.round(h / 15) * 15;
      if (sprites[k]) return sprites[k];
      const r = 32, c = document.createElement('canvas');
      c.width = c.height = r * 2;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(r, r, 0, r, r, r);
      grd.addColorStop(0, 'rgba(255,252,240,.95)');
      grd.addColorStop(0.22, 'hsla(' + k + ',100%,82%,.92)');
      grd.addColorStop(0.52, 'hsla(' + k + ',100%,68%,.28)');
      grd.addColorStop(1, 'hsla(' + k + ',100%,50%,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
      sprites[k] = c;
      return c;
    }
    function resize() {
      if (!cv) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, window.innerWidth);
      H = Math.max(1, window.innerHeight);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cx = cv.getContext('2d');
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function spawn(anywhere) {
      const roll = Math.random();
      const hue = roll < 0.14 ? 250 + Math.random() * 10 : (roll < 0.62 ? 268 + Math.random() * 14 : 282 + Math.random() * 14);
      const max = 3.2 + Math.random() * 3.4;
      const p = {
        x: W * (0.04 + Math.random() * 0.92),
        y: anywhere ? H * (0.30 + Math.random() * 0.72) : H + 10 + Math.random() * 30,
        vy: -(24 + Math.random() * 52),
        vx: (Math.random() - 0.5) * 14,
        wob: Math.random() * Math.PI * 2,
        wobA: 5 + Math.random() * 13,
        wobS: 0.5 + Math.random() * 1.1,
        life: anywhere ? Math.random() * max * 0.75 : 0,
        max: max,
        size: Math.random() < 0.10 ? 11 + Math.random() * 6 : 3.2 + Math.random() * 6.4,
        hue: hue
      };
      parts.push(p);
    }
    function frame(ts) {
      if (!running) return;
      const now = ts || 0;
      let dt = last ? (now - last) / 1000 : 0.016;
      last = now;
      if (dt > 0.06) dt = 0.06;
      acc += dt * RATE;
      while (acc >= 1 && parts.length < MAX) { spawn(false); acc -= 1; }
      if (acc > 1) acc = 1;
      cx.clearRect(0, 0, W, H);
      cx.globalCompositeOperation = 'lighter';
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life >= p.max || p.y < -70) { parts.splice(i, 1); continue; }
        p.wob += p.wobS * dt;
        const k = p.life / p.max;
        p.y += p.vy * dt * (1 - 0.22 * k);
        p.x += (p.vx + Math.sin(p.wob) * p.wobA) * dt;
        const a = Math.sin(Math.PI * Math.min(1, k * 1.12)) * 0.88 * (1 - k * 0.30);
        if (a <= 0.004) continue;
        const sz = p.size * (1 - 0.30 * k);
        cx.globalAlpha = a;
        cx.drawImage(spriteFor(p.hue), p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      cx.globalAlpha = 1;
      cx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }
    function start() {
      /* the rising embers are gone: the screens keep the purple field (fx-on) and
         nothing is drawn over it. start() stays the entry point so the view code
         and the music gate do not have to change. */
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      document.body.classList.add('fx-on');
    }
    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      parts = [];
      document.body.classList.remove('fx-on');
      if (cx) { cx.clearRect(0, 0, W, H); }
    }
    window.addEventListener('resize', function () { if (running) { resize(); } });
    return { start: start, stop: stop };
  })();

  function syncMusicBtn() {
    const b = $('musicBtn');
    if (!b) return;
    b.innerHTML = icon(S.music ? 'speaker' : 'speakerOff');
    b.classList.toggle('off', !S.music);
    b.setAttribute('aria-label', t('music'));
    b.setAttribute('aria-pressed', S.music ? 'true' : 'false');
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  /* ---------------- input ---------------- */
  let dragFrom = -1, dragEl = null, dragMoved = false, dragPm = false, dragStartX = 0, dragStartY = 0;

  function pointToSq(x, y) {
    const r = $('board').getBoundingClientRect();
    const c = r.width / 8;
    const col = Math.floor((x - r.left) / c), row = Math.floor((y - r.top) / c);
    if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
    return sqFromRC(row, col);
  }
  function canInteract() {
    return !S.over && !S.thinking && S.review < 0 && S.state.turn === mySide();
  }
  /* premove: pick your moves on the opponent's turn. Every tap adds a move to a
     queue, so a whole sequence can be prepared ahead; the queue plays itself in
     order the moment it is your turn again. A queued move that is no longer legal
     when its turn comes is dropped, together with everything queued after it. */
  function canPremove() {
    return S.premoveOn && !S.over && S.review < 0 && !S.reviewGameId && S.started && S.state.turn !== S.playerColor;
  }
  function pmFind(pos, q) {
    if (!q || q.from < 0 || q.to < 0) return null;
    const legal = E.legalMoves(pos).filter(function (m) { return m.from === q.from && m.to === q.to; });
    if (!legal.length) return null;
    if (legal.length > 1 && legal[0].promotion) {
      const qq = legal.filter(function (m) { return m.promotion === 'q'; })[0];
      if (qq) return qq;
    }
    return legal[0];
  }
  /* a premove is only a guess about the position, so it is read generously: a drag
     that ends on a square holding one of my own pieces is a premove to that square
     (the piece standing there is assumed gone by then). That is how you queue a
     capture, and it is also why a drag always beats tap-selection. */
  function pmRows(field) {
    return field.split('/').map(function (row) {
      const out = [];
      for (let k = 0; k < row.length; k++) {
        const ch = row[k];
        if (ch >= '1' && ch <= '8') { for (let j = 0; j < +ch; j++) out.push(''); }
        else out.push(ch);
      }
      return out;
    });
  }
  function pmField(rows) {
    return rows.map(function (row) {
      let out = '', gap = 0;
      for (let k = 0; k < row.length; k++) {
        if (!row[k]) { gap++; continue; }
        if (gap) { out += gap; gap = 0; }
        out += row[k];
      }
      if (gap) out += gap;
      return out;
    }).join('/');
  }
  function pmBoard(pos, to) {
    const p = pos.board[to];
    if (!p) return pos;
    if ((p === p.toUpperCase()) !== (mySide() === 'w')) return pos;
    if (p.toLowerCase() === 'k') return pos;
    try {
      const f = fenOf(pos).split(' ');
      const rows = pmRows(f[0]);
      rows[Math.floor(to / 8)][to % 8] = '';
      f[0] = pmField(rows);
      return E.parseFen(f.join(' '));
    } catch (e) { return pos; }
  }
  function pmMove(pos, from, to) {
    if (from < 0 || to < 0 || from === to) return null;
    return pmFind(pmBoard(pos, to), { from: from, to: to });
  }
  /* the position the queue is built on: my queued moves played out, with the turn
     handed back to me after each one, since the opponent's replies are unknown */
  /* hand the move to me: the opponent's reply is not known yet, so the queue is
     built on my side of the board */
  function pmMyTurn(st) {
    if (st.turn === mySide()) return st;
    try {
      const f = fenOf(st).split(' ');
      f[1] = mySide(); f[3] = '-';
      return E.parseFen(f.join(' '));
    } catch (e) { return st; }
  }
  function pmPos() {
    let st = pmMyTurn(S.state);
    for (let k = 0; k < S.premoveQ.length; k++) {
      const mv = pmMove(st, S.premoveQ[k].from, S.premoveQ[k].to);
      if (!mv) break;
      st = pmMyTurn(E.applyMove(st, mv));
    }
    return st;
  }
  function pmSan(mv, pos) {
    try { return toSAN(mv, pos); } catch (e) { return E.nameOf(mv.from) + E.nameOf(mv.to); }
  }
  function premoveTap(x, y) {
    const i = pointToSq(x, y);
    if (i < 0) return;
    const pos = pmPos();
    const p = pos.board[i];
    const mine = p && (p === p.toUpperCase()) === (mySide() === 'w');
    if (mine) {
      S.premoveSel = (S.premoveSel === i) ? -1 : i;
      S.selected = -1; S.legal = [];
      drawOverlay(S.state);
      return;
    }
    if (S.premoveSel >= 0) {
      const mv = pmMove(pos, S.premoveSel, i);
      if (!mv) { drawOverlay(S.state); return; }
      S.premoveQ.push({ from: mv.from, to: mv.to, san: pmSan(mv, pos) });
      S.premoveSel = -1;
      paintPremove();
      drawOverlay(S.state);
      return;
    }
    drawOverlay(S.state);
  }
  function clearPremove() { S.premoveQ = []; S.premoveSel = -1; paintPremove(); }
  function paintPremove() {
    const bar = $('pmq'), list = $('pmqList'), clr = $('pmqClear');
    if (!bar || !list) return;
    const q = S.premoveQ || [];
    /* the strip keeps its place in the layout for the whole game while premove is
       on, so a queued move can never push the board around */
    bar.hidden = !S.premoveOn;
    if (clr) { clr.hidden = !q.length; clr.textContent = t('pmClear'); }
    if (!q.length) { list.innerHTML = ''; return; }
    let html = '';
    for (let k = 0; k < q.length; k++) {
      html += '<button class="pm-chip" type="button" data-i="' + k + '">' +
        '<span class="pm-n">' + (k + 1) + '</span>' +
        '<span class="pm-san">' + q[k].san + '</span>' +
        '<span class="pm-x">\u00d7</span></button>';
    }
    list.innerHTML = html;
  }
  function runPremove() {
    if (!S.premoveQ.length) return;
    if (S.over) { clearPremove(); return; }
    if (S.state.turn !== mySide()) return;
    setTimeout(function () {
      if (S.over || S.state.turn !== mySide()) return;
      const mv = pmFind(S.state, S.premoveQ[0]);
      if (!mv) { clearPremove(); drawOverlay(S.state); render(); return; }
      S.premoveQ.shift();
      paintPremove();
      applyMove(mv, false);
    }, 130);
  }
  function selectSquare(i) {
    if (S.reviewGameId) return;
    const pos = S.state;
    const p = pos.board[i];
    if (!p || (p === p.toUpperCase()) !== (mySide() === 'w')) { S.selected = -1; S.legal = []; drawOverlay(pos); return; }
    S.selected = i;
    S.legal = E.legalMoves(pos).filter(function (m) { return m.from === i; });
    drawOverlay(pos);
  }
  function tryMove(from, to) {
    const cand = S.legal.filter(function (m) { return m.to === to; });
    if (!cand.length) { render(); return; }
    if (cand.length > 1 && cand[0].promotion) { showPromotion(cand); return; }
    applyMove(cand[0], false);
  }
  function showPromotion(cand) {
    const color = S.state.turn === 'w' ? 'w' : 'b';
    const body = '<div style="display:flex;gap:10px;justify-content:center;padding:6px 0">' +
      ['q', 'r', 'b', 'n'].map(function (k) {
        return '<button class="promo-btn" data-k="' + k + '" type="button" style="width:56px;height:56px;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;cursor:pointer;padding:4px">' +
          pieceMarkup(k, color) + '</button>';
      }).join('') + '</div>';
    openModal(t('ev_promotion'), body, '', function (root) {
      root.querySelectorAll('.promo-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          const k = b.dataset.k;
          const m = cand.find(function (x) { return x.promotion && x.promotion.toLowerCase() === k; });
          closeModal();
          if (m) applyMove(m, false);
        });
      });
    });
  }

  /* tap once, or hold to run the action over and over */
  function bindHold(el, fn) {
    let t1 = null, t2 = null;
    const stop = function () {
      if (t1) { clearTimeout(t1); t1 = null; }
      if (t2) { clearInterval(t2); t2 = null; }
    };
    el.addEventListener('pointerdown', function (e) {
      if (el.disabled) return;
      if (e.cancelable) e.preventDefault();
      fn();
      t1 = setTimeout(function () {
        t2 = setInterval(function () {
          if (el.disabled) { stop(); return; }
          fn();
        }, 85);
      }, 360);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { el.addEventListener(ev, stop); });
    el.addEventListener('click', function (e) { if (e.cancelable) e.preventDefault(); });
  }

  function bindPremoveBar() {
    const list = $('pmqList'), clr = $('pmqClear');
    if (list) list.addEventListener('click', function (ev) {
      const chip = ev.target && ev.target.closest ? ev.target.closest('.pm-chip') : null;
      if (!chip) return;
      const k = Number(chip.getAttribute('data-i'));
      if (!(k >= 0) || k >= S.premoveQ.length) return;
      S.premoveQ.splice(k, 1);
      paintPremove();
      drawOverlay(S.state);
    });
    if (clr) clr.addEventListener('click', function () {
      S.premoveQ = []; S.premoveSel = -1;
      paintPremove();
      drawOverlay(S.state);
    });
  }

  function bindBoard() {
    const board = $('board');
    /* one input path for both turns: press a piece and drag it, or tap it.
       Dragging is a move on my turn and a premove on the opponent's turn; a press
       that never moves falls back to tap-selection. A drag always wins over a tap,
       so dropping on a square that holds one of my own pieces is a premove to that
       square instead of a re-selection. */
    board.addEventListener('pointerdown', function (ev) {
      const pm = !canInteract() && canPremove();
      if (!canInteract() && !pm) return;
      const i = pointToSq(ev.clientX, ev.clientY);
      if (i < 0) return;
      const pos = pm ? pmPos() : S.state;
      const p = pos.board[i];
      const mine = p && (p === p.toUpperCase()) === (mySide() === 'w');
      dragEl = null; dragFrom = -1; dragPm = false; dragMoved = false;
      if (mine) {
        ev.preventDefault();
        dragFrom = i; dragPm = pm;
        dragStartX = ev.clientX; dragStartY = ev.clientY;
        dragEl = board.querySelector('.pc[data-sq="' + i + '"]');
        try { board.setPointerCapture(ev.pointerId); } catch (e) {}
        if (!pm) selectSquare(i);
        return;
      }
      if (pm) { ev.preventDefault(); premoveTap(ev.clientX, ev.clientY); return; }
      if (S.selected >= 0) {
        const cand = S.legal.filter(function (m) { return m.to === i; });
        if (cand.length) tryMove(S.selected, i);
        else { S.selected = -1; S.legal = []; drawOverlay(S.state); }
      }
    });
    board.addEventListener('pointermove', function (ev) {
      if (!dragEl) return;
      if (!dragMoved) {
        if (Math.abs(ev.clientX - dragStartX) < 6 && Math.abs(ev.clientY - dragStartY) < 6) return;
        dragMoved = true;
        dragEl.classList.add('drag');
        if (dragPm) { S.premoveSel = -1; S.selected = -1; S.legal = []; }
      }
      const r = board.getBoundingClientRect();
      const c = r.width / 8;
      let x = ev.clientX - r.left, y = ev.clientY - r.top;
      x = Math.max(c / 2, Math.min(r.width - c / 2, x));
      y = Math.max(c / 2, Math.min(r.height - c / 2, y));
      dragEl.style.transform = 'translate(' + (x - c / 2) + 'px,' + (y - c / 2) + 'px)';
    });
    function dropDrag(ev, cancelled) {
      if (dragFrom < 0) return;
      const from = dragFrom, wasPm = dragPm, moved = dragMoved, el = dragEl;
      dragEl = null; dragFrom = -1; dragPm = false; dragMoved = false;
      if (el) {
        el.classList.remove('drag');
        if (el.dataset.sq !== undefined) placeNode({ sq: +el.dataset.sq, el: el });
        else el.style.transform = '';
      }
      try { board.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (cancelled) { if (wasPm) drawOverlay(S.state); else render(); return; }
      if (!moved) { if (wasPm) premoveTap(ev.clientX, ev.clientY); return; }
      const i = pointToSq(ev.clientX, ev.clientY);
      if (i < 0 || i === from) { if (wasPm) drawOverlay(S.state); else render(); return; }
      if (wasPm) {
        const pos = pmPos();
        const mv = pmMove(pos, from, i);
        if (mv) {
          S.premoveQ.push({ from: mv.from, to: mv.to, san: pmSan(mv, pos) });
          S.premoveSel = -1;
          paintPremove();
        }
        drawOverlay(S.state);
        render();
        return;
      }
      tryMove(from, i);
    }
    board.addEventListener('pointerup', function (ev) { dropDrag(ev, false); });
    board.addEventListener('pointercancel', function (ev) { dropDrag(ev, true); });
  }


  /* ---------------- intro: motion-graphics open ---------------- */
  function runIntro() {
    window.__introT0 = performance.now();
    const splash = $('splash'), logo = $('splashLogo'), mark = $('homeMark');
    if (!splash || !logo || !mark) { window.__splashDone = true; return; }
    /* this file now loads after the open has already played as pure CSS: pick up where
       it left off instead of replaying it */
    if (window.__splashDone) {
      window.__introHold = false;
      if (window.Music && window.Music.gate) { try { window.Music.gate(200, 2200); } catch (e) {} }
      if (!window.__noIntro) {
        document.body.classList.add('intro-in');
        setTimeout(function () { document.body.classList.remove('intro-in'); }, 1100);
      }
      return;
    }
    const q = new URLSearchParams(location.hash.slice(1));
    const force = q.get('intro') === '1';
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    /* the open plays on every app open. The one case it is skipped is the reload the
       update check makes for us, which would otherwise play it twice in a row. */
    let afterReload = false;
    try {
      afterReload = sessionStorage.getItem('lc_intro_skip') === '1';
      if (afterReload) sessionStorage.removeItem('lc_intro_skip');
    } catch (e) {}
    if (q.has('demo')) { splash.classList.add('done'); window.__splashDone = true; return; }

    logo.src = (window.HM_LOGO || LOGO_SRC);

    const box = $('spPieces');
    if (box && !box.childElementCount) {
      const spec = [
        ['n', 66, '11%', '22%', '.02s', -40, '-12deg'],
        ['q', 84, '74%', '16%', '.10s',  34, '10deg'],
        ['r', 54, '80%', '68%', '.06s',  40, '8deg'],
        ['b', 60, '15%', '70%', '.14s', -32, '-14deg'],
        ['k', 46, '48%', '84%', '.19s',   8, '5deg'],
        ['p', 44, '33%', '12%', '.08s', -18, '-6deg']
      ];
      spec.forEach(function (o) {
        const el = document.createElement('span');
        el.className = 'sp-pc';
        el.innerHTML = pieceMarkup(o[0], 'w');
        el.style.cssText = '--s:' + o[1] + 'px;--d:' + o[4] + ';--dx:' + o[5] + 'px;--r:' + o[6] +
          ';left:' + o[2] + ';top:' + o[3] + ';margin-left:-' + (o[1] / 2) + 'px';
        box.appendChild(el);
      });
    }

    /* the music waits for the open, then rises as the splash dissolves */
    window.__introHold = true;
    requestAnimationFrame(function () { splash.classList.add('in'); });
    const freezeMode = q.has('t');
    if (freezeMode) {
      const T = Number(q.get('t')) || 0;
      const zoomAt = 2100;
      const freeze = function (ms, only) {
        document.getAnimations().forEach(function (a) {
          if (only && only.indexOf(a) >= 0) return;
          try { a.currentTime = ms; a.pause(); } catch (e) {}
        });
      };
      const zoom = function () {
        const a = logo.getBoundingClientRect(), b = mark.getBoundingClientRect();
        logo.style.animation = 'none';
        if (b.width > 4 && a.width > 4) {
          const s2 = b.width / a.width;
          const dx = (b.left + b.width / 2) - (a.left + a.width / 2);
          const dy = (b.top + b.height / 2) - (a.top + a.height / 2);
          logo.style.transition = 'transform .92s cubic-bezier(.34,.02,.2,1),opacity .7s ease .18s,filter .8s ease';
          logo.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + s2.toFixed(3) + ')';
          logo.style.opacity = '0';
          logo.style.filter = 'drop-shadow(0 2px 10px rgba(120,60,255,.2))';
        }
        splash.classList.add('out');
        document.body.classList.add('intro-in');
      };
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (T <= zoomAt) { freeze(T); window.__frozen = 1; return; }
          freeze(zoomAt);
          const known = document.getAnimations();
          zoom();
          requestAnimationFrame(function () { requestAnimationFrame(function () { freeze(T - zoomAt, known); window.__frozen = 1; }); });
        });
      });
      return;
    }

    /* The clock starts here, not at first paint. On a slow phone the script alone
       can take longer than the whole animation, and counting that time used to eat
       the splash completely: it vanished the instant boot finished, which is why
       nothing but a flash of the ring ever reached the screen. The splash is now
       guaranteed a visible stretch after boot, whatever the load took.
       Any touch still leaves immediately. */
    const introStart = performance.now();
    const target = afterReload ? 260 : (reduce ? 900 : 1500);
    const introLeft = Math.max(0, target - (performance.now() - introStart));
    let gone = false;
    const leave = function () {
      if (gone) return;
      gone = true;
      window.__introHold = false;
      if (window.Music && window.Music.gate) { try { window.Music.gate(200, 2200); } catch (e) {} }
      const a = logo.getBoundingClientRect();
      const b = mark.getBoundingClientRect();
      logo.style.animation = 'none';
      if (reduce) {
        logo.style.opacity = '0';
      } else if (b.width > 4 && a.width > 4) {
        const s = b.width / a.width;
        const dx = (b.left + b.width / 2) - (a.left + a.width / 2);
        const dy = (b.top + b.height / 2) - (a.top + a.height / 2);
        logo.style.transition = 'transform .92s cubic-bezier(.34,.02,.2,1),opacity .7s ease .18s';
        logo.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + s.toFixed(3) + ')';
        logo.style.opacity = '0';
      } else {
        logo.style.transition = 'transform 1s ease,opacity .8s ease';
        logo.style.transform = 'scale(.4)';
        logo.style.opacity = '0';
      }
      splash.classList.add('out');
      document.body.classList.add('intro-in');
      setTimeout(function () { splash.classList.add('done'); }, 700);
      setTimeout(function () {
        document.body.classList.remove('intro-in');
        logo.removeAttribute('style');
      }, 1000);
      /* the update check waits for this flag, so its reload can never cut the open */
      window.__splashDone = true;
      if (typeof window.__afterSplash === 'function') {
        const go = window.__afterSplash;
        window.__afterSplash = null;
        setTimeout(go, 120);
      }
    };
    if (introLeft <= 0) leave();
    else setTimeout(leave, Math.min(introLeft, 1100));
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, leave, { once: true, passive: true });
    });
  }

  /* ---------------- boot ---------------- */

  /* ---------------- online play: two players, one room code ----------------
     The server owns the match (online.js / matchapi.js / matchcore.js).
     This block is only the UI plus the glue that turns authoritative
     snapshots into the board the player sees. Nothing here decides what is
     legal, and nothing here is trusted by the server. */
  const Online = (function () {
    let code = null, roomRoot = null, subscribed = false, rmAskKey = '';
    let drawPending = false;

    function backendOk() { return typeof Match !== 'undefined' && Match.ready(); }
    function isSigned() { try { return !!(Cloud && Cloud.signedIn && Cloud.signedIn()); } catch (e) { return false; } }
    function me() { try { return Cloud.uid(); } catch (e) { return null; } }
    function snap() { return (typeof Match !== 'undefined') ? Match.current() : null; }
    function myColor() {
      const m = snap(), u = me();
      if (!m || !u) return S.playerColor;
      return m.white === u ? 'w' : (m.black === u ? 'b' : S.playerColor);
    }
    function myName() { return String(S.profile.name || S.profile.pid || '').slice(0, 24); }

    function statusLine() {
      const m = snap();
      if (!m) return t('onConnecting');
      if (m.status === 'waiting') return t('onWaiting');
      if (m.status === 'active') return t('onHere');
      if (m.status === 'finished') return t('gameOver');
      return t('onBye');
    }
    function paint() {
      if (!roomRoot) return;
      const s = roomRoot.querySelector('#roomStat');
      if (s) s.textContent = statusLine();
      const d = roomRoot.querySelector('#roomDot');
      const m = snap();
      if (d) d.className = 'roomdot' + (m && m.status === 'active' ? ' ok' : (m ? '' : ' bad'));
    }
    function copyText(txt) {
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (navigator.clipboard) { navigator.clipboard.writeText(txt).catch(function () {}); ok = true; }
      toast(ok ? t('copied') : txt);
    }

    function showRoom() {
      if (roomRoot) { paint(); return roomRoot; }
      const body =
        '<div class="roomwrap">' +
          '<div class="roomcode" id="roomCode">' + code + '</div>' +
          '<div class="roomstat"><span class="roomdot" id="roomDot"></span><span id="roomStat">' + statusLine() + '</span></div>' +
        '</div>';
      const foot = '<button class="btn ghost" id="roomCancel" type="button">' + t('onCancel') + '</button>' +
                   '<button class="btn primary" id="roomShare" type="button">' + t('onShareLink') + '</button>';
      roomRoot = openModal(t('onRoomTitle'), body, foot, function (root) {
        root.querySelector('#roomShare').addEventListener('click', function () { shareInvite(); });
        root.querySelector('#roomCode').addEventListener('click', function () { copyText(code); });
        root.querySelector('#roomCancel').addEventListener('click', function () { leave(); closeModal(); });
      });
      paint();
      return roomRoot;
    }

    function open() {
      if (!backendOk()) { toast(t('onNoBackend')); return; }
      if (!isSigned()) { toast(t('onSignInFirst')); showAuth(); return; }
      const body =
        '<div class="field col"><div class="field-label">' + t('onPick') + '</div>' +
          segHtml('segMode', [{ v: 'create', l: t('onCreate') }, { v: 'join', l: t('onJoin') }], 'create') + '</div>' +
        '<div id="onCreateBox">' +
          '<div class="field"><div><div class="field-label">' + t('side') + '</div></div>' +
            segHtml('segSide2', [{ v: 'w', l: t('white') }, { v: 'b', l: t('black') }, { v: 'r', l: t('random') }], 'w') + '</div>' +
          '<div class="field"><div><div class="field-label">' + t('clock') + '</div></div>' +
            segHtml('segClock2', [{ v: '5', l: '5' }, { v: '10', l: '10' }, { v: '15', l: '15' }], '10') + '</div>' +
        '</div>' +
        '<div id="onJoinBox" style="display:none">' +
          '<div class="field col"><div class="field-label">' + t('onCode') + '</div>' +
          '<input class="tin oncode" id="onCodeIn" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD2345"></div>' +
        '</div>';
      const foot = '<button class="btn ghost" data-close="1" type="button">' + t('cancel') + '</button>' +
                   '<button class="btn primary" id="onGo" type="button">' + t('onGo') + '</button>';
      openModal(t('onTitle'), body, foot, function (root) {
        let mode = 'create', side = 'w', cm = 10;
        bindSeg(root, 'segMode', function (v) {
          mode = v;
          root.querySelector('#onCreateBox').style.display = v === 'create' ? '' : 'none';
          root.querySelector('#onJoinBox').style.display = v === 'join' ? '' : 'none';
        });
        bindSeg(root, 'segSide2', function (v) { side = v; });
        bindSeg(root, 'segClock2', function (v) { cm = Number(v); });
        root.querySelector('#onGo').addEventListener('click', function () {
          const btn = this;
          if (mode === 'create') {
            const col = side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
            btn.disabled = true;
            create(col, cm).catch(function (e) { btn.disabled = false; toast(errText(e)); });
          } else {
            let raw = root.querySelector('#onCodeIn').value || '';
            const lm = raw.match(/[#?&](?:j|join)=([A-Za-z0-9]{4,12})/);
            if (lm) raw = lm[1];
            const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
            if (c.length !== 8) { toast(t('onBadCode')); return; }
            btn.disabled = true;
            join(c).catch(function (e) { btn.disabled = false; toast(errText(e)); });
          }
        });
      });
    }

    function errText(e) {
      const c = String((e && e.message) || e || '');
      if (c === 'full') return t('onRoomFull');
      if (c === 'not_found' || c === 'expired' || c === 'bad_code') return t('onRoomGone');
      if (c === 'no_session') return t('onSignInFirst');
      if (c === 'no_backend') return t('onNoBackend');
      return t('onError');
    }

    async function create(col, cm) {
      leave(true);
      const out = await Match.create({ color: col, clockMin: cm, name: myName() });
      code = out.code;
      S.net = { code: code, id: (out.match && out.match.id) || null, playing: false, moves: [], seq: 0 };
      showRoom();
      return out;
    }
    async function join(c) {
      leave(true);
      const out = await Match.join(c, { name: myName() });
      code = (out.match && out.match.code) || c;
      S.net = { code: code, id: (out.match && out.match.id) || null, playing: false, moves: [], seq: 0 };
      if (out.match && out.match.status === 'active') beginFromServer(out.match);
      else showRoom();
    }

    function inviteUrl() {
      const base = String(location.href).split('#')[0].split('?')[0];
      return base + '#j=' + code;
    }
    function shareInvite() {
      const url = inviteUrl();
      if (navigator.share) { navigator.share({ title: t('onTitle'), url: url }).catch(function () {}); return; }
      try { if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {}); } catch (e) {}
      toast(t('onLinkCopied'));
    }
    function fromLink() {
      const raw = String(location.hash || '') + '&' + String(location.search || '');
      const m = raw.match(/[#?&](?:j|join)=([A-Za-z0-9]{4,12})/);
      if (!m) return false;
      const c = m[1].toUpperCase();
      try { history.replaceState(null, '', String(location.href).split('#')[0]); } catch (e) {}
      if (!backendOk()) { toast(t('onNoBackend')); return true; }
      if (!isSigned()) { toast(t('onSignInFirst')); showAuth(); return true; }
      if (S.net && S.net.code === c) return true;
      join(c).catch(function (e) { toast(errText(e)); });
      return true;
    }

    function leave(quiet) {
      if (typeof Match !== 'undefined') Match.leave().catch(function () {});
      code = null; roomRoot = null;
      S.net = null;
      if (!quiet) toast(t('onBye'));
    }

    /* ---------- turning a snapshot into the visible game ---------- */
    function beginFromServer(m) {
      const col = myColor();
      hideEnd();
      if ($('modalRoot')) closeModal();
      roomRoot = null;
      code = m.code;
      S.net = { code: m.code, id: m.id, playing: true, moves: (m.moves || []).slice(), seq: m.seq, replay: true };
      newGame({ color: col, diff: S.diff, clockMin: m.clock_min });
      S.net = { code: m.code, id: m.id, playing: true, moves: [], seq: 0, replay: true };
      for (let i = 0; i < (m.moves || []).length; i++) {
        const mv = uciToMove(S.state, m.moves[i]);
        if (mv) applyMove(mv, false, true);
      }
      S.net.replay = false;
      S.net.seq = m.seq;
      S.net.moves = (m.moves || []).slice();
      applyClocks(m);
      render();
      toast(t('onStart'));
    }

    function applyClocks(m) {
      if (!m || !m.clocks) return;
      if (typeof m.clocks.w === 'number') S.clock.w = m.clocks.w;
      if (typeof m.clocks.b === 'number') S.clock.b = m.clocks.b;
      S.clock.last = Date.now();
      renderClocks();
    }

    function applyServerMoves(m) {
      const target = m.moves || [];
      const mine = S.history.map(function (h) { return moveUci(h.move); });
      let diverged = mine.length > target.length;
      for (let i = 0; i < mine.length && !diverged; i++) if (mine[i] !== target[i]) diverged = true;
      if (diverged) { resyncFromServer(m); return; }
      S.net.replay = true;
      for (let i = mine.length; i < target.length; i++) {
        const mv = uciToMove(S.state, target[i]);
        if (!mv) { S.net.replay = false; resyncFromServer(m); return; }
        applyMove(mv, false, true);
      }
      S.net.replay = false;
      S.net.seq = m.seq;
      S.net.moves = target.slice();
      applyClocks(m);
      render();
    }

    function resyncFromServer(m) {
      S.state = E.parseFen(E.START);
      S.startState = E.parseFen(E.START);
      S.history = []; S.redo = []; S.lastMove = null; S.anim = null; S.ghost = null;
      S.selected = -1; S.legal = []; S.review = -1;
      S.over = false; S.result = null; S.endReason = null;
      hideEnd();
      S.net.replay = true;
      for (let i = 0; i < (m.moves || []).length; i++) {
        const mv = uciToMove(S.state, m.moves[i]);
        if (mv) applyMove(mv, false, true);
      }
      S.net.replay = false;
      S.net.seq = m.seq;
      S.net.moves = (m.moves || []).slice();
      applyClocks(m);
      render();
      toast(t('onResynced'));
    }

    function endFromServer(m) {
      const col = myColor();
      drawPending = false;
      S.over = true;
      if (m.result === 'draw') { S.result = 'draw'; }
      else S.result = (m.result === (col === 'w' ? 'white' : 'black')) ? 'win' : 'lose';
      S.endReason = m.reason || 'checkmate';
      stopClock();
      if (!S.statDone) { S.statDone = true; bumpStats(); recordGame(); }
      render();
      setTimeout(function () {
        if (S.result === 'win') SoundSystem.fire('win');
        else if (S.result === 'lose') SoundSystem.fire('lose');
        else SoundSystem.fire('draw');
      }, 200);
      setTimeout(showGameOver, 380);
    }

    function onSync(m) {
      if (!m || !S.started && m.status === 'waiting') { paint(); return; }
      const col = myColor();
      if (!col) return;
      code = m.code;
      if (m.status === 'waiting') { paint(); if (!roomRoot && !S.net.playing) showRoom(); return; }
      if (m.status === 'active') {
        if (!S.net || !S.net.playing || (S.net.id && S.net.id !== m.id)) { beginFromServer(m); return; }
        if (m.seq !== S.net.seq) { applyServerMoves(m); }
        if (m.draw_offer_by && m.draw_offer_by !== me()) { askDraw(); }
        /* my own offer is no longer on the row and the game is still on: it
           was turned down */
        else if (drawPending && !m.draw_offer_by) { drawPending = false; toast(t('onDrawDeclined')); }
        return;
      }
      if (m.status === 'finished') {
        if (!S.net) return;
        if (S.net.id && S.net.id !== m.id) { beginFromServer(m); return; }
        if (m.seq !== S.net.seq) applyServerMoves(m);
        if (!S.over) endFromServer(m);
        if (m.rematch_offer_by && m.rematch_offer_by !== me()) askRematch();
        return;
      }
      if (m.status === 'abandoned') { if (S.net) { toast(t('onBye')); leave(true); } }
    }

    function onEvent(ev) {
      if (!ev) return;
      if (ev.type === 'sync') { onSync(ev.match); return; }
      if (ev.type === 'rejected') {
        const map = { illegal: 'onIllegal', out_of_turn: 'onOutOfTurn', stale: 'onResynced', gap: 'onResynced', not_active: 'onGameEnded' };
        toast(t(map[ev.code] || 'onMoveRejected'));
        if (ev.match) onSync(ev.match);
        return;
      }
      /* nothing to reconnect to unless an online match is actually live */
      if (ev.type === 'offline') { if (S.net && S.net.playing) toast(t('onReconnecting')); return; }
      if (ev.type === 'error') { if (ev.code === 'no_session') toast(t('onSignInFirst')); return; }
      if (ev.type === 'left') { code = null; roomRoot = null; return; }
    }

    function init() {
      if (subscribed || typeof Match === 'undefined') return;
      subscribed = true;
      Match.on(onEvent);
    }

    /* ---------- player actions ---------- */
    function submitMove(move) {
      if (!S.net || !S.net.playing) return false;
      const uci = moveUci(move);
      Match.submit(uci, { w: Math.round(S.clock.w), b: Math.round(S.clock.b) }).then(function (res) {
        if (res && res.match) onSync(res.match);
        else if (res && res.code === 'network') toast(t('onReconnecting'));
      });
      return true;
    }

    function resign() {
      if (!S.net) return;
      Match.resign().then(function (res) { if (res && res.match) onSync(res.match); });
    }

    function offerDraw() {
      if (!S.net || !S.net.playing || S.over) return;
      const m = snap();
      if (m && m.can_claim) {
        Match.claimDraw().then(function (res) {
          if (res && res.ok && res.match) { toast(t('onClaimed')); onSync(res.match); }
          else toast(t('onMoveRejected'));
        });
        return;
      }
      Match.offerDraw().then(function (res) {
        if (res && res.ok) { drawPending = true; toast(t('onDrawSent')); }
        else toast(t('onMoveRejected'));
      });
    }

    function askDraw() {
      if (document.getElementById('yesDraw')) return;
      const body = '<div style="font-size:13px;color:var(--muted);line-height:1.7">' + t('onDrawAsk') + '</div>';
      const foot = '<button class="btn ghost" id="noDraw" type="button">' + t('onDrawNo') + '</button>' +
                   '<button class="btn primary" id="yesDraw" type="button">' + t('onDrawYes') + '</button>';
      openModal(t('offerDraw'), body, foot, function (root) {
        root.querySelector('#yesDraw').addEventListener('click', function () {
          closeModal();
          Match.acceptDraw().then(function (res) { if (res && res.match) onSync(res.match); });
        });
        root.querySelector('#noDraw').addEventListener('click', function () {
          closeModal();
          Match.declineDraw().catch(function () {});
        });
      });
    }

    function rematch() {
      if (!S.net) return;
      Match.rematch().then(function (res) {
        if (res && res.match && res.match.status === 'active') { beginFromServer(res.match); return; }
        if (res && res.ok) { toast(t('onRematchSent')); const b = $('endRematch'); if (b) b.textContent = t('onRematchWaiting'); }
      });
    }
    function askRematch() {
      const m = snap();
      const key = (m ? m.id : '') + ':' + (m ? m.rematch_offer_by : '');
      if (rmAskKey === key) return;
      if (document.getElementById('yesRm')) return;
      rmAskKey = key;
      const body = '<div style="font-size:13px;color:var(--muted);line-height:1.7">' + t('onRematchAsk') + '</div>';
      const foot = '<button class="btn ghost" data-close="1" type="button">' + t('onDrawNo') + '</button>' +
                   '<button class="btn primary" id="yesRm" type="button">' + t('onDrawYes') + '</button>';
      openModal(t('rematch'), body, foot, function (root) {
        root.querySelector('#yesRm').addEventListener('click', function () {
          closeModal();
          Match.rematch().then(function (res) { if (res && res.match) beginFromServer(res.match); });
        });
      });
    }

    /* resume a match this device was in (refresh, app restart, reconnect) */
    async function resume() {
      /* offline at launch: come up quietly in local play, no connection attempt */
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      if (!backendOk() || !isSigned()) return false;
      const p = Match.pointer();
      if (!p || !p.id) return false;
      try {
        const m = await Match.sync();
        if (!m) return false;
        if (m.status === 'active' || m.status === 'finished') { onSync(m); return true; }
        if (m.status === 'waiting') { code = m.code; showRoom(); return true; }
      } catch (e) { return false; }
      return false;
    }

    return {
      open: open, leave: leave, resign: resign, offerDraw: offerDraw, rematch: rematch,
      create: create, join: join,
      fromLink: fromLink, invite: inviteUrl, init: init, resume: resume, onSync: onSync,
      submitMove: submitMove, askDraw: askDraw, askRematch: askRematch, snap: snap,
      isOn: function () { return !!S.net; }
    };
  })();

  function bootInner() {
    /* the sound pack is ~2.4 MB of base64 audio inlined in this page. Reading it
       is not part of the cold start: SoundSystem parses it on first play. */
    setTimeout(function () { try { SoundSystem.init(window.SOUND_PACK); } catch (e) {} }, 1800);
    try {
      Cloud.load();
      Cloud.fromHash();
    } catch (e) {}
    loadPrefs();
    loadProfile();
    applyLang();
    try {
      Match.configure({
        fnUrl: Cloud.functionsUrl(),
        key: Cloud.key(),
        realtimeUrl: Cloud.realtimeUrl()
      });
      Online.init();
      if (Match.onChat) Match.onChat(function (p) { chatReceive(p); });
    } catch (e) {}
    startChallengeWatch();
    $('wrap').classList.toggle('nocoords', !S.coords);

    $('brandMark').src = (window.HM_LOGO || LOGO_SRC);
    toolLabels();
    $('histChev').innerHTML = icon('chevron', 'chev');

    on('langBtn', 'click', function () {
      S.lang = S.lang === 'ar' ? 'en' : 'ar';
      savePrefs(); applyLang(); render();
    });
    on('flipBtn', 'click', function () {
      S.flipped = !S.flipped;
      if (isLocal()) S.playerColor = S.flipped ? 'b' : 'w';
      render();
    });
    on('newBtn', 'click', function () {
      /* starting a new game from inside one abandons the game on the board */
      if (S.started && !S.over) { askLeaveGame(function () { leaveLiveGame(); showNewGame(); }); return; }
      showNewGame();
    });
    on('undoBtn', 'click', undo);
    on('redoBtn', 'click', redo);
    on('drawBtn', 'click', offerDraw);
    on('resignBtn', 'click', showResign);
    on('settingsBtn', 'click', showSettings);
    on('moreBtn', 'click', function () { setMore(!$('moreSheet').classList.contains('show')); });
    on('chatBtn', 'click', function () { openChat(); });
    chatBind();
    on('moreClose', 'click', function () { setMore(false); });
    on('moreScrim', 'click', function () { setMore(false); });
    on('moreSheet', 'click', function (ev) {
      if (ev.target.closest('.mrow')) setMore(false);
    });
    on('liveBtn', 'click', exitReview);
    bindHold($('revPrev'), function () { reviewStep(-1); });
    bindHold($('revNext'), function () { reviewStep(1); });
    on('histToggle', 'click', function () { $('history').classList.toggle('open'); });
    on('histBody', 'click', function (ev) {
      const el = ev.target.closest('.hmove[data-ply]');
      if (!el) return;
      enterReview(Number(el.dataset.ply));
    });

    $('homeBtn').innerHTML = icon('home');
    syncMusicBtn();
    on('musicBtn', 'click', function () {
      S.music = !S.music;
      savePrefs();
      Music.setEnabled(S.music);
      if (S.music && S.view !== 'game') Music.play();
      syncMusicBtn();
      toast(S.music ? t('musicPlayed') : t('musicMuted'));
    });
    on('homePlay', 'click', function () { Home.start(); });
    Home.init();
    if ($('homeLogin')) on('homeLogin', 'click', showAuth);
    loadGuest();
    if ($('homeGuest')) on('homeGuest', 'click', function () {
      setGuest(true); applyGate(); refreshHome();
    });
    wireAuth();
    applyGate();
    ensurePid();
    /* an online match picks itself up from the server; an offline game comes back
       from its own small record through askResume() below (his call: closing the
       page must not lose the game he is in the middle of). */
    setTimeout(function () { try { Online.resume(); } catch (e) {} }, 800);
    try {
      Cloud.touchSeen();
      setInterval(function () { Cloud.touchSeen(); }, 120000);
      pushPresence();
      setInterval(pushPresence, 45000);
    } catch (e) {}
    on('homeProfile', 'click', showProfilePage);
    on('homeExit', 'click', showExit);
    on('byeBtn', 'click', function () { location.reload(); });
    $('byeLogo').src = LOGO_SRC;
    on('homeSettings', 'click', showSettings);
    on('homeBtn', 'click', function () {
      if (S.started && !S.over) { askLeaveGame(); return; }
      if (S.net) Online.leave();
      showView('home');
    });

    on('endRematch', 'click', function () {
      hideEnd();
      if (S.net) { Online.rematch(); return; }
      newGame({ color: S.playerColor, diff: S.diff, clockMin: S.clockMin });
    });
    on('endAnalyze', 'click', function () {
      /* the game that just finished is games[0]; the review screen is the one
         analysis surface, so this only opens it */
      hideEnd();
      if (S.net) Online.leave();
      if (games.length) openSavedGame(0);
    });
    on('endNew', 'click', function () { hideEnd(); if (S.net) Online.leave(); showNewGame(); });
    on('endHome', 'click', function () { hideEnd(); if (S.net) Online.leave(); showView('home'); });
    [['ccAnalyze', 'endAnalyze'], ['ccNew', 'endNew'], ['ccRematch', 'endRematch'], ['ccHome', 'endHome']]
      .forEach(function (p) {
        const a1 = $(p[0]), b1 = $(p[1]);
        if (a1 && b1) a1.addEventListener('click', function () { b1.click(); });
      });

    /* back: a normal match returns to the board with the last position still on
       it, a puzzle or challenge returns to the challenges page it came from */
    on('endBack', 'click', function () {
      const fromChal = (endOrigin === 'chal');
      hideEnd();
      if (fromChal) { showView('chal'); return; }
      showView('game');
    });

    loadGames();
    askResume();
    /* the background music is theme.ogg next to the page, not base64 inside the build.
       nothing of it is downloaded until the first real gesture (see Music.play). */
    let musicOn = false;
    const THEME_URL = (function () {
      try { return new URL('theme.ogg', location.href).href; } catch (e) { return 'theme.ogg'; }
    })();
    const startMusic = function () {
      if (musicOn) return;
      musicOn = true;
      try {
        Music.init({ base: './', music: [THEME_URL] });
        Music.setEnabled(S.music);
        Music.setVolume(S.musicVol);
        syncMusicBtn();
      } catch (e) {}
    };
    setTimeout(startMusic, 1200);
    /* once the tail of the page has arrived, sounds and music come up for good */
    window.addEventListener('load', function () {
      try { SoundSystem.init(window.SOUND_PACK); } catch (e) {}
      startMusic();
    }, { once: true });
    const unlock = function () { startMusic(); Music.unlock(); };
    /* touchend and click are the events mobile browsers grant media activation on;
       pointerdown/touchstart alone are not enough on Android. */
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, unlock, { passive: true });
    });

    bindBoard();
    bindPremoveBar();
    window.addEventListener('resize', function () { render(); });
    S.state = E.parseFen(E.START);
    S.startState = E.parseFen(E.START);
    S.started = false;
    showView('home');
    render();
    const markTap = $('homeMark');
    if (markTap) {
      markTap.style.cursor = 'pointer';
      markTap.addEventListener('click', function () {
        /* the logo tap makes no sound at all: the intro sound is deleted at the root,
           not muted, so nothing here calls it any more */
        markTap.classList.remove('tapped');
        void markTap.offsetWidth;
        markTap.classList.add('tapped');
      });
    }
    runIntro();

    window.addEventListener('hashchange', function () { Online.fromLink(); });
    setTimeout(function () { Online.fromLink(); }, 300);

    const addM = String(location.hash || '').match(/[#&]add=([A-Za-z0-9]{4,16})/);
    if (addM) {
      const who = addM[1].toUpperCase();
      try { history.replaceState(null, '', String(location.href).split('#')[0]); } catch (e) {}
      setTimeout(function () { if (signedIn()) showFriends(who); else showAuth(); }, 700);
    }

    /* test hook: drives the same functions the board and the toolbar call,
       so automated checks do not have to do pixel maths. It grants no
       authority — every online action still goes through the server. */
    window.__lcTest = {
      state: function () {
        return {
          turn: S.state.turn, color: S.playerColor, over: S.over, result: S.result,
          reason: S.endReason, san: S.history.map(function (h) { return h.san; }),
          fen: MC ? MC.toFen(S.state) : '', playing: !!(S.net && S.net.playing),
          seq: S.net ? S.net.seq : null, clock: { w: S.clock.w, b: S.clock.b }
        };
      },
      move: function (from, to) {
        const f = E.sqFromName(from), t2 = E.sqFromName(to);
        selectSquare(f); tryMove(f, t2); return true;
      },
      undo: undo, redo: redo, judge: judgeNow,
      match: function () { return (typeof Match !== 'undefined') ? Match.current() : null; },
      token: function () { try { return Cloud.token(); } catch (e) { return ''; } },
      uid: function () { try { return Cloud.uid(); } catch (e) { return null; } },
      offline: function (on) { if (on) Match.stopPolling(); else Match.startPolling(); },
      api: function () { return Match.resolveEndpoint(); }
    };

    // demo hooks for automated visual checks
    try { demo(); } catch (e) { window.__demoErr = String((e && e.stack) || e); }
  }


  /* one bad step must not take the page down with it: if anything inside the wiring
     throws, the app is still rendered instead of staying a blank shell */
  function boot() {
    try { bootInner(); } catch (e) { try { console.error('boot failed:', e); } catch (_) {} }
    try { render(); } catch (e) { try { console.error('render failed:', e); } catch (_) {} }
  }

  function demo() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.has('demo')) return;
    const kind = q.get('demo');
    if (kind === 'backup') { showBackup(); return; }
    if (kind === 'games' || kind === 'saved') {
      const now = Date.now();
      games = [
        { id: 'p1', ts: now - 3.2e6, result: 'win', reason: 'checkmate', diff: 'mid', color: 'w', moves: 4,
          plies: [{ f: 52, t: 36, san: 'e4' }, { f: 12, t: 28, san: 'e5' }, { f: 61, t: 34, san: 'Bc4' }, { f: 1, t: 18, san: 'Nc6' }, { f: 59, t: 31, san: 'Qh5' }, { f: 6, t: 21, san: 'Nf6' }, { f: 31, t: 13, san: 'Qxf7#' }] },
        { id: 'p2', ts: now - 9.1e6, result: 'lose', reason: 'resign', diff: 'hard', color: 'b', moves: 62, plies: [{ f: 52, t: 36, san: 'e4' }, { f: 4, t: 20, san: 'd5' }] },
        { id: 'p3', ts: now - 1.7e7, result: 'draw', reason: 'agreement', diff: 'easy', color: 'w', moves: 88, plies: [{ f: 52, t: 36, san: 'e4' }, { f: 52, t: 36, san: 'e5' }] }
      ];
      showGames();
      if (kind === 'saved') setTimeout(function () { closeModal(); openSavedGame(0); }, 120);
      return;
    }
    if (kind === 'end' || kind === 'mate') {
      const r = q.get('r') || 'win';
      S.over = true;
      S.result = (r === 'lose' || r === 'draw') ? r : 'win';
      S.endReason = kind === 'mate' ? 'checkmate' : (r === 'draw' ? 'agreement' : 'resign');
      S.started = true;
      showView('game');
      render();
      showGameOver();
      return;
    }
    const play = function (list) {
      list.forEach(function (u) {
        const from = E.sqFromName(u.slice(0, 2)), to = E.sqFromName(u.slice(2, 4));
        const m = E.legalMoves(S.state).find(function (x) { return x.from === from && x.to === to; });
        if (m) {
          const san = toSAN(m, S.state);
          S.state = E.applyMove(S.state, m);
          S.history.push({ move: m, san: san, stateAfter: S.state });
          S.lastMove = { from: from, to: to };
        }
      });
    };
    if (kind === 'king') {
      /* a real short game played out to a real mate, for the verdict screens */
      const r = q.get('r') || 'win';
      S.local = false; S.net = null;
      S.playerColor = (r === 'lose') ? 'b' : 'w';
      S.flipped = S.playerColor === 'b';
      S.diff = q.get('d') || 'mid';
      S.clockMin = 10;
      S.t0 = Date.now() - (Number(q.get('dur') || 428)) * 1000;
      S.over = false; S.recorded = false;
      showView('game');
      if (r === 'draw') {
        play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'e1g1', 'f8e7', 'f3e5', 'c6e5',
              'd2d4', 'e5c6', 'b5e2', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5', 'c1e3', 'c8e6']);
        S.result = 'draw'; S.endReason = 'agreement';
      } else {
        play(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
        S.result = r === 'lose' ? 'lose' : 'win'; S.endReason = 'checkmate';
      }
      S.over = true; S.started = true;
      render();
      showGameOver();
      return;
    }
    if (q.has('move')) {
      const u = q.get('move'), dl = Number(q.get('delay') || 0);
      setTimeout(function () {
        const from = E.sqFromName(u.slice(0, 2)), to = E.sqFromName(u.slice(2, 4));
        const m = E.legalMoves(S.state).find(function (x) { return x.from === from && x.to === to; });
        if (m) applyMove(m, false);
      }, dl);
    }
    if (kind === 'profile') { showView('home'); showProfile(); return; }
    if (kind === 'exit') { showView('home'); showExit(); return; }
    if (kind === 'home') { showView('home'); return; }
    if (['mid','over','review','clock','ai','promo','en','new','settings'].indexOf(kind) >= 0) showView('game');
    if (kind === 'mid') {
      play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f6e4', 'd2d4', 'b7b5']);
      render();
      if (q.has('sel')) { S.selected = E.sqFromName(q.get('sel')); S.legal = E.legalMoves(S.state).filter(function (m) { return m.from === S.selected; }); drawOverlay(S.state); }
    } else if (kind === 'over') {
      play(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
      render();
      const st = E.status(S.state);
      if (st.over) finishGame(st);
    } else if (kind === 'review') {
      play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
      render();
      enterReview(Number(q.get('ply') || 3));
    } else if (kind === 'new') {
      render(); showNewGame();
    } else if (kind === 'settings') {
      render(); showSettings();
    } else if (kind === 'clock') {
      S.clockMin = 5; newGame({ color: 'w', diff: 'mid', clockMin: 5 });
      S.clock.w = 34; S.clock.b = 287; renderClocks();
    } else if (kind === 'ai') {
      const m = E.legalMoves(S.state).find(function (x) { return x.from === E.sqFromName('e2') && x.to === E.sqFromName('e4'); });
      document.getElementById('history').classList.add('open');
      if (m) applyMove(m, false); else render();
    } else if (kind === 'en') {
      S.lang = 'en'; applyLang(); render();
    } else if (kind === 'promo') {
      S.state = E.parseFen('8/P6k/8/8/8/8/8/K7 w - - 0 1');
      S.startState = S.state; render();
      S.selected = E.sqFromName('a7');
      S.legal = E.legalMoves(S.state).filter(function (m) { return m.from === S.selected; });
      drawOverlay(S.state);
      showPromotion(S.legal.filter(function (m) { return m.to === E.sqFromName('a8'); }));
    } else {
      render();
    }
  }

  /* The two big payloads (the sound pack and the engine's wasm) sit after this
     script, so boot must not wait for DOMContentLoaded: everything boot touches
     is already above it. This is what lets the home screen appear while the
     tail of the file is still arriving. */

  /* =====================================================================
     HOME SCREEN — the approved reference, wired to the game's real data.
     Everything here reads: the player's name and rating, the friends list,
     today's online wins, and a live online match. Nothing is invented: when
     there is no unfinished match the card says so instead of showing one.
     ===================================================================== */
  const Home = (function () {
    let fcache = null, fat = 0, opaint = 0;

    function ic(n) { return window.hmi ? window.hmi(n) : ''; }
    function el(id) { return document.getElementById(id); }
    function tx(id, v) { const e = el(id); if (e) e.textContent = v; }
    function ht(id, v) { const e = el(id); if (e) e.innerHTML = v; }
    function vis(id, on) { const e = el(id); if (e) e.hidden = !on; }

    /* the mock-up showed 1520 at level 8: one level per 100 rating above 800 */
    function levelOf(r) {
      const v = (typeof r === 'number' && r > 0) ? r : 500;
      return Math.max(1, Math.min(99, Math.floor((v - 800) / 100) + 1));
    }
    function myRating() {
      const r = S.profile && S.profile.rating;
      return (typeof r === 'number' && r > 0) ? r : 500;
    }
    function myLabel() {
      const n = (S.profile && S.profile.name) || '';
      if (n) return String(n).slice(0, 22);
      return guest ? t('guestPlay') : t('hmPlayer');
    }
    function winsToday() {
      const d = new Date();
      const t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      return savedGames().filter(function (g) {
        return g.online && g.result === 'win' && g.ts >= t0;
      }).length;
    }
    function liveMatch() {
      try {
        const m = (typeof Online !== 'undefined' && Online.current) ? Online.current() : null;
        if (m && m.status === 'active') return m;
      } catch (e) {}
      return null;
    }

    /* ---- profile card ---- */
    function paintProfile() {
      /* the home card used to hardcode the stock avatar, so a photo uploaded on
         the profile page never showed up here. The stock art stays the default. */
      ht('hmPav', S.profile.avatar ? avatarInner() : '<img src="avatar-1.webp" alt="">');
      tx('hmName', myLabel());
      ht('hmPencil', ic('pencil-simple-fill'));
      tx('hmState', t('frOnline'));
      tx('hmRankLbl', t('hmRank'));
      tx('hmRank', String(myRating()));
      ht('hmRankIc', ic('chart-bar-fill'));
      ht('hmChev', ic('caret-right'));
    }

    /* ---- the card that asks for a game ---- */
    function paintPlay() {
      tx('hmBadge', t('hmReady'));
      tx('hmPtitle', t('hmTimeTitle'));
      tx('hmPsub', t('hmTimeSub'));
      tx('hmCtaTxt', t('hmStart'));
      ht('hmCtaIc', ic('swords'));
      ht('hmCtaChev', ic('caret-right'));
    }

    /* ---- friends ---- */
    /* the three portraits the design ships with, in order */
    function friendAvatar(i) {
      const n = [2, 3, 1][i % 3];
      return '<img src="avatar-' + n + '.webp" alt="">';
    }
    function friendTile(f, i) {
      const sub = f.online ? (ic('matches') + t('frOnline')) : esc(f.seenText || '');
      return '<div class="hm-f" data-uid="' + esc(f.id || '') + '">' +
        '<div class="hm-fava"><div class="hm-fav">' + friendAvatar(i || 0) + '</div>' +
        '<span class="hm-fdot' + (f.online ? '' : ' off') + '"></span></div>' +
        '<div class="hm-fname">' + esc(f.name || t('hmPlayer')) + '</div>' +
        '<div class="hm-fsub">' + sub + '</div>' +
      '</div>';
    }
    /* the card is the friends section: any tap opens the list, a tap on a
       portrait opens that player. The empty state is one calm line, no button. */
    function paintFriends(list) {
      const row = el('hmFrow');
      if (!row) return;
      const fr = (list || []).slice(0, 3);
      const on = (list || []).filter(function (f) { return f.online; }).length;
      let html;
      if (!fr.length) {
        html = '<div class="hm-fempty">' + ic('users-three-fill') +
               '<span><b>0</b> ' + t('hmFriendsOnline') + '</span></div>';
      } else {
        html = fr.map(function (f, i) { return friendTile(f, i); }).join('') +
               '<div class="hm-fdiv"></div>' +
               '<div class="hm-fonline">' + ic('users-three-fill') + '<b>' + on + '</b>' +
               '<span>' + t('hmFriendsOnline') + '</span></div>';
      }
      row.className = fr.length ? 'hm-frow' : 'hm-frow is-empty';
      row.innerHTML = html;
    }
    function refreshFriends() {
      if (fcache && Date.now() - fat < 30000) { paintFriends(fcache); return; }
      if (!signedIn() || typeof Cloud === 'undefined' || !Cloud.friendsList) { paintFriends([]); return; }
      const me = Cloud.uid();
      let rows = [];
      Cloud.friendsList().then(function (l) {
        rows = (l || []).filter(function (r) { return r.status === 'accepted'; });
        const ids = [];
        rows.forEach(function (r) { ids.push(r.requester); ids.push(r.addressee); });
        return Cloud.profilesByIds(ids);
      }).then(function (ps) {
        const map = {};
        (ps || []).forEach(function (x) { map[x.id] = x; });
        const others = rows.map(function (r) { return r.requester === me ? r.addressee : r.requester; });
        return Cloud.lastSeen(others).then(function (seen) {
          const list = rows.map(function (r) {
            const other = r.requester === me ? r.addressee : r.requester;
            const p = map[other] || {};
            const ls = seen && seen[other];
            const online = ls ? (Date.now() - Date.parse(ls) < 180000) : false;
            return {
              id: other,
              name: p.username || p.public_id || '',
              online: online,
              seenText: online ? '' : seenText(ls)
            };
          });
          fcache = list; fat = Date.now();
          paintFriends(list);
        });
      }).catch(function () { paintFriends([]); });
    }

    /* ---- today's challenge: online wins only, because only those are recorded ---- */
    function paintDaily() {
      tx('hmDayTitle', t('hmDaily'));
      ht('hmDayIc', ic('trophy-fill'));
      tx('hmDayText', t('hmDailyGoal'));
      const w = Math.min(3, winsToday());
      tx('hmDayNum', w + ' / 3');
      const bar = el('hmDayBar');
      if (bar) bar.style.width = (w / 3 * 100) + '%';
    }

    /* ---- the unfinished match: a real live online match, or an honest empty card ---- */
    function paintAch() {
      const row = el('hmAchRow'), line = el('hmAchLine');
      if (!row || !line) return;
      tx('hmAchTitle', t('pfAch'));
      ht('hmAchIc', ic('level'));
      const list = achDefs();
      const got = list.filter(function (a) { return a.on; });
      const rest = list.filter(function (a) { return !a.on; });
      const total = list.length;
      /* three badges always, earned ones first, the rest faded: an empty card
         still shows what is there to win */
      row.hidden = false;
      row.innerHTML = got.concat(rest).slice(0, 3).map(function (a) {
        return '<span class="hm-achb' + (a.on ? ' on' : '') + '" title="' + esc(t('a_' + a.id)) + '">' + ic(a.ic) + '</span>';
      }).join('');
      line.innerHTML = '<b>' + got.length + '</b> ' + t('hmAchOf') + ' ' + total + ' ' + t('hmAchUnit');
    }

    /* ---- nav labels ---- */
    function paintNav() {
      const set = function (id, iconName, label) {
        const b = el(id);
        if (!b) return;
        b.innerHTML = ic(iconName) + '<span>' + label + '</span>';
      };
      set('hmNavHome', 'house-fill', t('hmNavHome'));
      set('hmNavMatch', 'trophy-fill', t('hmNavChal'));
      set('hmNavFriends', 'users-fill', t('hmNavFriends'));
      set('hmNavAcc', 'user-fill', t('hmNavAcc'));
      tx('hmFhTxt', t('hmFriendsActivity'));
      ht('hmFhIc', ic('users-three-fill'));
      tx('hmSeeAllTxt', t('hmSeeAll'));
      ht('hmAllIc', ic('caret-left'));
      const frc = el('hmFriends');
      if (frc) frc.setAttribute('aria-label', t('hmFriendsActivity'));
    }

    function refresh() {
      if (!el('homeView')) return;
      ht('hmBell', ic('bell-fill'));
      ht('hmGear', ic('gear-six-fill'));
      paintProfile();
      paintPlay();
      paintNav();
      paintDaily();
      paintAch();
      paintFriends(fcache || []);
      refreshFriends();
    }

    /* ---- the sign-in / guest sheet ---- */
    function gateSheet(fn) {
      const root = el('modalRoot');
      if (!root) { fn(); return; }
      const wrap = document.createElement('div');
      wrap.className = 'hm-gate';
      wrap.innerHTML = '<div class="hm-gate-card">' +
        '<div class="hm-gate-t">' + t('hmGateTitle') + '</div>' +
        '<div class="hm-gate-s">' + t('hmGateSub') + '</div>' +
        '<button class="hm-gate-b pri" type="button" data-g="in">' + t('homeLogin') + '</button>' +
        '<button class="hm-gate-b" type="button" data-g="guest">' + t('guestPlay') + '</button>' +
        '<button class="hm-gate-x" type="button" data-g="x">' + t('hmClose') + '</button>' +
      '</div>';
      root.appendChild(wrap);
      root.classList.add('show');
      const shut = function (fromNav) {
        if (!fromNav) Nav.drop();
        wrap.remove();
        if (!root.children.length) root.classList.remove('show');
      };
      /* the gate is a level too: back closes it before it can leave the app */
      Nav.push(function () { shut(true); });
      wrap.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('[data-g]') : null;
        if (!b) { if (e.target === wrap) shut(); return; }
        const g = b.getAttribute('data-g');
        shut();
        if (g === 'in') { showAuth(); return; }
        if (g === 'guest') {
          setGuest(true); applyGate(); refreshHome();
          fn();
          return;
        }
      });
    }
    function gated(fn) {
      if (signedIn() || guest) { fn(); return; }
      gateSheet(fn);
    }

    function start() { gated(showPlayMenu); }

    function init() {
      const on = function (id, fn) {
        const e = el(id);
        if (e) e.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
      };
      on('hmBell', function () { toast(t('hmNoNotif')); });
      on('hmGear', function () { gated(showSettings); });
      on('hmSeeAll', function () { gated(function () { showFriends(); }); });
      const frCard = el('hmFriends');
      if (frCard) {
        const goFr = function () { gated(function () { showFriends(); }); };
        frCard.addEventListener('click', function (e) {
          const tg = e.target;
          if (tg.closest && tg.closest('#hmSeeAll')) return;
          const av = tg.closest ? tg.closest('.hm-f[data-uid]') : null;
          const uid = av && av.getAttribute('data-uid');
          if (uid) { e.preventDefault(); gated(function () { showPlayer(uid); }); return; }
          goFr();
        });
        frCard.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goFr(); }
        });
      }
      on('hmNavHome', function () { if (S.view !== 'home') showView('home'); });
      on('hmNavMatch', function () { showChalPage(); });
      const dayCard = el('hmDayCard');
      if (dayCard) {
        /* the whole card is the button: it opens the challenge page on the day
           tab, exactly like the trophy item in the bottom bar (which is not
           gated either, so browsing the challenge needs no account) */
        const goDay = function () { showChalPage('day'); };
        dayCard.addEventListener('click', goDay);
        dayCard.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goDay(); }
        });
        const press = function (on) {
          if (on) dayCard.classList.add('is-press'); else dayCard.classList.remove('is-press');
        };
        dayCard.addEventListener('pointerdown', function () { press(true); });
        dayCard.addEventListener('pointerup', function () { press(false); });
        dayCard.addEventListener('pointercancel', function () { press(false); });
        dayCard.addEventListener('pointerleave', function () { press(false); });
      }
      on('hmNavFriends', function () { gated(showFriendsPage); });
      on('hmNavAcc', function () { gated(showProfilePage); });
      const achCard = el('hmAchCard');
      if (achCard) {
        const goAch = function () { gated(showAchPage); };
        achCard.addEventListener('click', goAch);
        achCard.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goAch(); }
        });
      }
      on('homeProfile', function () { gated(showProfilePage); });
    }

    return { init: init, refresh: refresh, start: start };
  })();
  window.Home = Home;

  /* the app wrapper asks this before it closes the activity: true means the page
     consumed the back and moved one level up its own hierarchy */
  window.__appBack = function () {
    try {
      if (!Nav.depth()) return false;
      let st = null;
      try { st = history.state; } catch (e) {}
      /* one history entry per level, so a real back traversal is the normal path;
         if history and the stack ever disagree, pop the stack directly instead of
         letting the browser leave the app */
      if (st && st.lc) history.back(); else Nav.back();
      return true;
    } catch (e) { return false; }
  };

  boot();
})();

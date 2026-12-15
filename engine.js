// Moteur des quatre événements (séries de séries, alternances, dominantes,
// répétitions) sur les quatre familles (colonne, ligne, tiers 1, tiers 2).
// Spécification : docs/point-jp-2026-12-09.txt, ses réponses, et
// docs/questions-jp-2026-12-10.txt ; cas réglés par défaut :
// docs/a-transmettre-jp.txt. Dominantes et répétitions : règles de
// docs/point-jp-2026-12-11.txt, corrigées par les réponses de JP dans
// docs/Réponses - Etude numéros - nombre de tirages.txt (questions 1 à 10).
//
// Séries de séries et alternances sont désactivées pour l'instant
// (ACTIVE_EVENTS) : leur code est gardé, elles ne jouent plus.
//
// Pur calcul, sans DOM : chargé par index.html avant script.js, et par Node
// pour les tests (module.exports en bas de fichier).
//
// Chaque famille a trois valeurs, notées 0, 1, 2. Tout se joue en temps
// réel : stepFamily traite un tirage, donne le résultat du jeu joué sur ce
// tirage (+2 / -1, ou null si aucun jeu) puis la valeur à jouer au suivant.

// Tiers : secteurs du cylindre, chacun écrit dans sa case pour le repérer
const TIERS_1 = [
  { cls: "t1-fonce", label: "0/14", numbers: [0, 26, 3, 35, 12, 28, 7, 29, 18, 22, 9, 31, 14] },
  { cls: "t1-moyen", label: "20/36", numbers: [20, 1, 33, 16, 24, 5, 10, 23, 8, 30, 11, 36] },
  { cls: "t1-clair", label: "13/32", numbers: [13, 27, 6, 34, 17, 25, 2, 21, 4, 19, 15, 32] },
];
const TIERS_2 = [
  { cls: "t2-fonce", label: "2/7", numbers: [2, 21, 4, 19, 15, 32, 0, 26, 3, 35, 12, 28, 7] },
  { cls: "t2-moyen", label: "29/5", numbers: [29, 18, 22, 9, 31, 14, 20, 1, 33, 16, 24, 5] },
  { cls: "t2-clair", label: "10/25", numbers: [10, 23, 8, 30, 11, 36, 13, 27, 6, 34, 17, 25] },
];

const FAMILIES = ["column", "line", "tiers1", "tiers2"];
const EVENTS = ["series", "repetition", "dominance", "alternance"];
// Événements joués par défaut ; les autres renvoient { result: null, bet: null }
const ACTIVE_EVENTS = ["repetition", "dominance"];

// Valeur (0, 1, 2) d'un numéro dans une famille. Le 0 appartient à la
// colonne 1, à la ligne 1 et aux secteurs 0/14 et 2/7.
function familyValue(family, n) {
  switch (family) {
    case "column":
      return n === 0 ? 0 : Math.ceil(n / 12) - 1;
    case "line":
      return n === 0 ? 0 : (n - 1) % 3;
    case "tiers1":
      return TIERS_1.findIndex((s) => s.numbers.includes(n));
    case "tiers2":
      return TIERS_2.findIndex((s) => s.numbers.includes(n));
  }
  throw new Error(`famille inconnue : ${family}`);
}

// --- Blocs : suites maximales d'une même valeur ---
// Le 1er bloc de l'historique compte comme complet (début des tirages).

// Les derniers blocs ont-ils exactement ces longueurs ?
function endsWithLengths(blocks, lengths) {
  const off = blocks.length - lengths.length;
  if (off < 0) return false;
  return lengths.every((len, i) => blocks[off + i].len === len);
}

function partner(pair, v) {
  return pair[0] === v ? pair[1] : pair[0];
}

function isPair(pair, a, b) {
  return a !== b && pair.includes(a) && pair.includes(b);
}

// --- Séries de séries ---
// Déclenchement dès qu'une configuration est complète ; on joue la
// répétition du dernier tirage ; arrêt après deux -1, pas de reprise.
const SERIES_CONFIGS = [[4, 2], [2, 4], [3, 3], [2, 2, 2], [2, 3, 2], [3, 2, 2], [5]];

function stepSeries(s, ctx) {
  const { v, blocks } = ctx;
  let result = null;
  if (s.active) {
    result = v === s.bet ? 2 : -1;
    if (result > 0) s.neg = 0;
    else if (++s.neg === 2) s.active = false;
    s.bet = v;
  }
  if (!s.active && SERIES_CONFIGS.some((c) => endsWithLengths(blocks, c))) {
    Object.assign(s, { active: true, neg: 0, bet: v });
  }
  return { result, bet: s.active ? s.bet : null };
}

// --- Alternances ---
// Déclenchement sur 4 blocs de 1 ou 2 tirages, deux valeurs, sauf 2-2-2-2.
// On joue le partenaire, dans la paire, de la valeur du bloc en cours. Une
// 3e valeur forme une nouvelle paire avec le bloc précédent (la bascule).
// Après la reprise d'un 2-2 (cas « tout de suite »), la paire reste celle
// de la reprise (docs/a-transmettre-jp.txt, point 2).

function alternanceTrigger(blocks) {
  if (blocks.length < 4) return null;
  const [b0, b1, b2, b3] = blocks.slice(-4);
  const lens = [b0.len, b1.len, b2.len, b3.len];
  if (lens.some((l) => l > 2) || lens.every((l) => l === 2)) return null;
  if (b0.v !== b2.v || b1.v !== b3.v) return null;
  return [b2.v, b3.v];
}

function activateAlternance(a, pair, v) {
  Object.assign(a, { mode: "active", pair, trigPair: pair, neg: 0, bet: partner(pair, v) });
}

function stepAlternance(a, ctx) {
  const { v, t, hist, blocks } = ctx;
  let result = null;

  if (a.mode === "active") {
    const bet = a.bet;
    const pairBefore = a.pair;
    result = v === bet ? 2 : -1;
    if (!a.pair.includes(v)) a.pair = [hist[t - 1], v];
    a.bet = partner(a.pair, v);
    if (result > 0) {
      a.neg = 0;
    } else if (++a.neg === 1) {
      Object.assign(a, { firstLoss: v, firstLossBet: bet, firstLossPair: pairBefore });
    } else {
      // Deux -1 : arrêt, attente d'une reprise
      a.mode = "wait";
      a.wait = {
        kind: a.firstLoss === v ? "block" : "alternance",
        pairs: [a.trigPair, a.pair],
        lastLoss: v,
        blockValue: v,
        after: [],
        stopT: t,
      };
    }
  } else if (a.mode === "wait") {
    const w = a.wait;
    const resume = (pair) => activateAlternance(a, pair, v);
    const pairOf = (x, y) => w.pairs.find((p) => isPair(p, x, y));
    if (w.kind === "alternance") {
      // Seul le tirage suivant compte : il doit former une paire avec la 2e perte
      const p = pairOf(w.lastLoss, v);
      if (p) resume(p);
      else a.mode = "idle";
    } else if (!(w.after.length === 0 && v === w.blockValue)) {
      // Fin du bloc des pertes : jusqu'à 3 tirages pour reprendre
      w.after.push(v);
      const n = w.after.length;
      const p = n >= 2 ? pairOf(w.after[n - 2], v) : null;
      if (n === 1 && v === a.firstLossBet) resume(a.firstLossPair);
      else if (p) resume(p);
      else if (n === 3) a.mode = "idle";
    }
  }

  // Nouveau déclenchement (prioritaire sur une reprise en attente)
  if (a.mode !== "active") {
    const pair = alternanceTrigger(blocks);
    if (pair) activateAlternance(a, pair, v);
  }
  return { result, bet: a.mode === "active" ? a.bet : null };
}

// --- Dominantes ---
// 4/5, 4/6, 4/7, 5/9 (le 4/8 est supprimé, réponse 1) ; fenêtre commençant et
// finissant par la valeur ; quatre autres valeurs d'affilée seulement si
// elles sont identiques ; aucune suite hors dominante plus longue que le plus
// long bloc de la dominante (réponse 1).
// Un seul jeu joué à la fois ; chaque dominante compte ses propres -1, jouée
// ou en attente. Reprise (réponses 2 et 3) : on laisse finir le bloc du 2e -1,
// puis tirage suivant = la valeur, ou 2e et 3e tirages après ce bloc. Une
// reprise reprend la main (réponse 4).
const DOMINANCE_WINDOWS = [[5, 4], [6, 4], [7, 4], [9, 5]];

function dominanceTriggered(hist, t) {
  const a = hist[t];
  return DOMINANCE_WINDOWS.some(([size, min]) => {
    if (t - size + 1 < 0) return false;
    const w = hist.slice(t - size + 1, t + 1);
    if (w[0] !== a || w.filter((x) => x === a).length < min) return false;
    if (w.every((x) => x === a)) return false;
    let run = [];
    let longestOther = 0;
    let block = 0;
    let longestBlock = 0;
    for (const x of w) {
      if (x !== a) {
        run.push(x);
        block = 0;
        continue;
      }
      if (run.length >= 4 && new Set(run).size > 1) return false;
      longestOther = Math.max(longestOther, run.length);
      run = [];
      longestBlock = Math.max(longestBlock, ++block);
    }
    return longestOther <= longestBlock;
  });
}

function newDominanceState() {
  return {
    played: null,
    values: [0, 1, 2].map(() => ({ status: "idle", neg: 0, actT: -1, stopT: -1 })),
  };
}

// Jeu joué qui perd ou s'arrête : on passe sur une dominante active qui a
// gagné sur ce tirage, sinon (s'il s'est arrêté) sur la plus récente active
// (docs/a-transmettre-jp.txt, points 3 et 4)
function pickByRecency(candidates) {
  return candidates.reduce((best, c) => (best === null || c.actT > best.actT ? c : best), null);
}

function stepDominance(d, ctx) {
  const { v, t, hist } = ctx;
  const result = d.played === null ? null : v === d.played ? 2 : -1;

  d.values.forEach((s, a) => {
    if (s.status !== "active") return;
    if (v === a) s.neg = 0;
    else if (++s.neg === 2) Object.assign(s, { status: "wait", neg: 0, stopT: t, blockValue: v, after: 0 });
  });

  if (d.played !== null && v !== d.played) {
    const won = d.values[v].status === "active" ? v : null;
    if (won !== null) d.played = won;
  }

  // Reprises : on attend la fin du bloc du 2e -1, puis k = 1, 2, 3 tirages
  d.values.forEach((s, a) => {
    if (s.status !== "wait" || t === s.stopT) return;
    if (s.after === 0 && v === s.blockValue) return;
    const k = ++s.after;
    if ((k === 1 || k === 3) && v === a) {
      Object.assign(s, { status: "active", neg: 0, actT: t });
      d.played = a;
    } else if (k >= 2 && v !== a) {
      s.status = "idle";
    }
  });

  // Déclenchement : le dernier tirage doit être la valeur dominante
  const sv = d.values[v];
  if (sv.status === "idle" && dominanceTriggered(hist, t)) {
    Object.assign(sv, { status: "active", neg: 0, actT: t });
    d.played = v;
  }

  if (d.played !== null && d.values[d.played].status !== "active") {
    const active = d.values
      .map((s, a) => ({ a, actT: s.actT, status: s.status }))
      .filter((s) => s.status === "active");
    const best = pickByRecency(active);
    d.played = best ? best.a : null;
  }
  return { result, bet: d.played };
}

// --- Répétitions ---
// Un motif = blocs (longueurs + valeurs) qui ressortent à l'identique.
// trigger "full" : à la fin du 2e motif ; "half" : à la moitié du 2e motif,
// arrondie au-dessus ; "once" : 2-2-2, dès le 1er motif.
// On joue la suite du motif en boucle ; sur un -1 on reste sur ce qui devait
// être joué, sauf 2-2-2 et (1-1-1), (1-1-1-1) (l'ordre continue après le
// tirage sorti). 2-2-2 : si le tirage sorti commence un doublon du motif, on
// joue son 2e tirage, sinon on reste (réponses 7 et 8).
// Deux répétitions qui démarrent ensemble : la première de la liste, le
// 2-3-2 avant le 2-2-2 (réponse 9). Reprise : le motif ressort en entier,
// depuis n'importe lequel de ses blocs (réponse 10) ; elle reprend la main.
const REPETITION_MOTIFS = [
  { lens: [1, 2], trigger: "full" },
  { lens: [2, 1], trigger: "full" },
  { lens: [1, 3], trigger: "full" },
  { lens: [3, 1], trigger: "full" },
  { lens: [1, 1, 1], trigger: "full", kind: "sequence" },
  { lens: [1, 1, 1, 1], trigger: "full", kind: "sequence" },
  { lens: [2, 3], trigger: "half" },
  { lens: [3, 2], trigger: "half" },
  { lens: [2, 4], trigger: "half" },
  { lens: [1, 4], trigger: "half" },
  { lens: [2, 5], trigger: "half" },
  { lens: [2, 3, 2], trigger: "half" },
  { lens: [2, 2, 2], trigger: "once", kind: "twos" },
];

function sum(list) {
  return list.reduce((a, b) => a + b, 0);
}

// Blocs attendus pour les `total` premiers tirages du motif répété ; le
// dernier peut être partiel (sa longueur = tirages déjà sortis du bloc)
function expectedLengths(lens, total) {
  const out = [];
  for (let i = 0, left = total; left > 0; i++) {
    const len = Math.min(lens[i % lens.length], left);
    out.push(len);
    left -= len;
  }
  return out;
}

function expandLoop(lens, vals) {
  return lens.flatMap((len, i) => Array(len).fill(vals[i]));
}

// Les derniers blocs suivent-ils ces longueurs, avec des valeurs qui se
// répètent tous les `period` blocs ? Renvoie les valeurs du motif.
function matchBlocks(blocks, lengths, period) {
  if (!endsWithLengths(blocks, lengths)) return null;
  const tail = blocks.slice(-lengths.length);
  for (let i = period; i < tail.length; i++) {
    if (tail[i].v !== tail[i - period].v) return null;
  }
  return tail.slice(0, period).map((b) => b.v);
}

function sameLoop(a, b) {
  if (a.length !== b.length) return false;
  const key = a.join("");
  return b.some((_, i) => [...b.slice(i), ...b.slice(0, i)].join("") === key);
}

// Nouveau jeu pour un motif déclenché, ou null
function repetitionTrigger(blocks, motif) {
  const L = sum(motif.lens);
  const total =
    motif.trigger === "once" ? L : motif.trigger === "full" ? 2 * L : L + Math.ceil(L / 2);
  const vals = matchBlocks(blocks, expectedLengths(motif.lens, total), motif.lens.length);
  if (!vals) return null;

  if (motif.kind === "sequence" && motif.lens.length === 4 && vals[0] === vals[2] && vals[1] === vals[3]) {
    return null; // A B A B : c'est une alternance
  }
  if (motif.kind === "twos" && vals[0] === vals[2]) {
    // 2-2-2 sur deux valeurs (A A B B A A) : on joue B B, puis A A…
    return { loop: expandLoop([2, 2], vals.slice(0, 2)), pos: 2, kind: "pairs" };
  }
  return { loop: expandLoop(motif.lens, vals), pos: total % L, kind: motif.kind || "standard" };
}

// Motifs qui font reprendre un jeu arrêté : le motif en entier, depuis
// n'importe lequel de ses blocs, et la position à jouer ensuite. 2-2-2 sur
// trois valeurs : deux doublons de suite suffisent (A A B B -> on joue C C).
function reprisePatterns(game) {
  const blocks = [];
  game.loop.forEach((x, i) => {
    if (i > 0 && x === game.loop[i - 1]) blocks[blocks.length - 1].len++;
    else blocks.push({ v: x, len: 1, start: i });
  });
  const n = game.kind === "twos" ? 2 : blocks.length;
  return blocks.map((_, r) => {
    const part = Array.from({ length: n }, (_, i) => blocks[(r + i) % blocks.length]);
    return {
      lens: part.map((b) => b.len),
      vals: part.map((b) => b.v),
      pos: blocks[(r + n) % blocks.length].start,
    };
  });
}

// Position après un -1 (v : tirage sorti, prev : tirage d'avant)
function positionAfterLoss(game, v, prev) {
  const { loop, pos, kind } = game;
  const L = loop.length;
  if (kind === "twos" || kind === "pairs") {
    if (v === prev) return pos;
    const i = loop.findIndex((x, j) => j % 2 === 0 && x === v);
    return i < 0 ? pos : i + 1;
  }
  if (kind === "sequence") {
    for (let d = 0; d < L; d++) {
      if (loop[(pos + d) % L] === v) return (pos + d + 1) % L;
    }
  }
  return pos;
}

function newRepetitionState() {
  return { games: [], waits: [], played: null };
}

// Une reprise reprend la main sur le jeu en cours (variante de la question 6
// encore ouverte : false = le jeu en cours garde la main)
const REPRISE_TAKES_OVER = true;

function stepRepetition(r, ctx) {
  const { v, t, hist, blocks } = ctx;
  const played = r.played;
  const result = played ? (v === played.loop[played.pos] ? 2 : -1) : null;

  const won = [];
  r.games = r.games.filter((g) => {
    if (v === g.loop[g.pos]) {
      g.neg = 0;
      g.pos = (g.pos + 1) % g.loop.length;
      if (g !== played) won.push(g);
      return true;
    }
    g.pos = positionAfterLoss(g, v, hist[t - 1]);
    if (++g.neg < 2) return true;
    r.waits.push({ loop: g.loop, kind: g.kind, patterns: reprisePatterns(g), stopT: t });
    return false;
  });

  // Le jeu joué perd : on passe sur un jeu en attente qui a gagné ; s'il
  // s'arrête et qu'aucun n'a gagné, sur le plus récent encore en cours
  if (played && result < 0) {
    const alive = r.games.includes(played);
    r.played = pickByRecency(won) || (alive ? played : pickByRecency(r.games));
  }

  // Reprises : le motif ressort en entier, avec les mêmes valeurs
  r.waits = r.waits.filter((w) => {
    if (t === w.stopT) return true;
    const p = w.patterns.find((p) => {
      const vals = matchBlocks(blocks, p.lens, p.lens.length);
      return vals && vals.join("") === p.vals.join("");
    });
    if (!p) return true;
    const game = { loop: w.loop, pos: p.pos, kind: w.kind, neg: 0, actT: t };
    r.games.push(game);
    if (REPRISE_TAKES_OVER || !r.played || !r.games.includes(r.played)) r.played = game;
    return false;
  });

  // Nouveaux déclenchements : on bascule dessus, les reprises en attente
  // sont abandonnées
  let first = null;
  REPETITION_MOTIFS.forEach((motif) => {
    const game = repetitionTrigger(blocks, motif);
    if (!game || r.games.some((g) => sameLoop(g.loop, game.loop))) return;
    Object.assign(game, { neg: 0, actT: t });
    r.games.push(game);
    if (!first) first = game;
  });
  if (first) {
    r.waits = [];
    r.played = first;
  }

  return { result, bet: r.played ? r.played.loop[r.played.pos] : null };
}

// --- Une famille ---

// events : événements joués (par défaut ACTIVE_EVENTS)
function newFamilyState(events = ACTIVE_EVENTS) {
  return {
    events,
    hist: [],
    blocks: [],
    series: { active: false, neg: 0, bet: null },
    alternance: { mode: "idle" },
    dominance: newDominanceState(),
    repetition: newRepetitionState(),
  };
}

function stepFamily(state, v) {
  const t = state.hist.length;
  state.hist.push(v);
  const last = state.blocks[state.blocks.length - 1];
  if (last && last.v === v) last.len++;
  else state.blocks.push({ v, len: 1 });

  const ctx = { v, t, hist: state.hist, blocks: state.blocks };
  const steps = { series: stepSeries, repetition: stepRepetition, dominance: stepDominance, alternance: stepAlternance };
  return Object.fromEntries(
    EVENTS.map((e) => [e, state.events.includes(e) ? steps[e](state[e], ctx) : { result: null, bet: null }])
  );
}

// Rejoue tous les tirages. results[i][family][event] = { result, bet } :
// résultat du jeu sur le tirage i, puis valeur à jouer au tirage i + 1.
function runEngine(numbers) {
  const states = Object.fromEntries(FAMILIES.map((f) => [f, newFamilyState()]));
  return numbers.map((n) =>
    Object.fromEntries(FAMILIES.map((f) => [f, stepFamily(states[f], familyValue(f, n))]))
  );
}

// Mises à jouer au prochain tirage, pour les 37 numéros : +1 par jeu en
// cours qui contient le numéro, puis on retire autant de tours complets que
// le plus petit nombre du tableau
function computeStakes(lastStep) {
  const stakes = Array.from({ length: 37 }, (_, n) => {
    if (!lastStep) return 0;
    return FAMILIES.reduce(
      (total, f) =>
        total +
        EVENTS.filter((e) => {
          const bet = lastStep[f][e].bet;
          return bet !== null && bet === familyValue(f, n);
        }).length,
      0
    );
  });
  const min = Math.min(...stakes);
  return stakes.map((s) => s - min);
}

if (typeof module !== "undefined") {
  module.exports = {
    FAMILIES,
    EVENTS,
    ACTIVE_EVENTS,
    familyValue,
    newFamilyState,
    stepFamily,
    runEngine,
    computeStakes,
    dominanceTriggered,
  };
}

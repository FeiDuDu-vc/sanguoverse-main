'use strict';
/* 跨时空三国杀 · 胜率模拟
 * 用法：node test/balance.js [每组对局数=100] [normal|hard|easy] [1v1|2v2] [civA-civB=cn-eg]
 * 例：node test/balance.js 100 normal 1v1 cn-ind
 *     node test/balance.js 50 normal 2v2 ind-eg
 */
const { Game } = require('../lib/engine');
const { HEROES, CIVS } = require('../lib/catalog');

const trials = Math.max(1, Number(process.argv[2] || 100));
const difficulty = process.argv[3] || 'normal';
const mode = process.argv[4] || '1v1';
const pair = (process.argv[5] || 'cn-eg').split('-');
const civA = pair[0], civB = pair[1];
if (!CIVS[civA] || !CIVS[civB] || civA === civB) {
  console.error('文明参数应为两个不同文明，例如 cn-eg、cn-ind、ind-eg');
  process.exit(1);
}
const heroesA = HEROES.filter(h => h.civ === civA);
const heroesB = HEROES.filter(h => h.civ === civB);

function makePlayers(picksA, picksB) {
  const players = [];
  for (let i = 0; i < picksA.length + picksB.length; i++) {
    const inA = i < picksA.length;
    const list = inA ? picksA : picksB;
    const h = list[inA ? i : i - picksA.length];
    players.push({
      id: 'p' + i, name: h.name, isAI: true, civ: h.civ, heroId: h.id, seat: i,
      team: mode === '2v2' ? (i < 2 ? 'A' : 'B') : (i === 0 ? 'A' : 'B'), difficulty
    });
  }
  return players;
}

async function run1v1() {
  let games = 0, winA = 0, winB = 0, draws = 0, firstWins = 0, rounds = 0;
  const heroStats = Object.fromEntries([...heroesA, ...heroesB].map(h => [h.id, { name: h.name, wins: 0, games: 0 }]));
  for (const a of heroesA) for (const b of heroesB) {
    for (const aSeat of [true, false]) for (let i = 0; i < trials; i++) {
      const players = makePlayers(aSeat ? [a] : [b], aSeat ? [b] : [a]);
      const startingSeat = Math.floor(Math.random() * 2);
      const g = new Game({ mode: '1v1', difficulty, players, startingSeat });
      await g.start();
      games += 1; rounds += g.round;
      if (g.winnerTeam === g.players[startingSeat].team) firstWins += 1;
      const teamOfA = aSeat ? 'A' : 'B';
      if (g.winnerTeam === teamOfA) {
        winA += 1;
        heroStats[a.id].wins += 1;
      } else if (g.winnerTeam) {
        winB += 1;
        heroStats[b.id].wins += 1;
      } else draws += 1;
      heroStats[a.id].games += 1; heroStats[b.id].games += 1;
    }
  }
  return { games, winA, winB, draws, firstWins, rounds, heroStats };
}

function pairs(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i; j < list.length; j++) out.push([list[i], list[j]]);
  return out;
}

async function run2v2() {
  let games = 0, winA = 0, winB = 0, draws = 0, firstWins = 0, rounds = 0;
  for (const pairA of pairs(heroesA)) for (const pairB of pairs(heroesB)) {
    for (const aOnA of [true, false]) for (let i = 0; i < trials; i++) {
      const players = makePlayers(aOnA ? pairA : pairB, aOnA ? pairB : pairA);
      const startingSeat = Math.floor(Math.random() * 4);
      const g = new Game({ mode: '2v2', difficulty, players, startingSeat });
      await g.start();
      games += 1; rounds += g.round;
      if (g.winnerTeam === g.players[startingSeat].team) firstWins += 1;
      const teamOfA = aOnA ? 'A' : 'B';
      if (g.winnerTeam === teamOfA) winA += 1;
      else if (g.winnerTeam) winB += 1;
      else draws += 1;
    }
  }
  return { games, winA, winB, draws, firstWins, rounds };
}

(async () => {
  const r = mode === '2v2' ? await run2v2() : await run1v1();
  const pct = (n, d) => (n / d * 100).toFixed(1) + '%';
  console.log(`模式 ${mode} · 难度 ${difficulty} · ${CIVS[civA].name} vs ${CIVS[civB].name} · 每组对局 ${trials} · 共 ${r.games} 局 · 平均 ${(r.rounds / r.games).toFixed(1)} 轮`);
  console.log(`${CIVS[civA].name} ${r.winA} (${pct(r.winA, r.games)}) | ${CIVS[civB].name} ${r.winB} (${pct(r.winB, r.games)}) | 平局 ${r.draws} | 先手胜率 ${pct(r.firstWins, r.games)}`);
  if (r.heroStats) {
    const all = [...heroesA, ...heroesB];
    console.log('武将胜率：' + all.map(h => `${h.name} ${pct(r.heroStats[h.id].wins, r.heroStats[h.id].games)}`).join(' | '));
  }
})().catch(e => { console.error(e); process.exit(1); });

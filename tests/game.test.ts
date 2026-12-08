import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMAL_INFO,
  ANIMALS,
  BOARD_SIZE,
  createDailyChallenge,
  createCompleteRequest,
  formatShareResult,
  getChallengeOutcome,
  getRemainingMoves,
  getResultFeedback,
  hasRestoredTheEcosystem,
  MOVE_LIMIT,
  scoreBoard,
} from '../src/shared/game.ts';
import { recordDailyResult } from '../src/shared/stats.ts';
import {
  parseDailyResult,
  serializeDailyResult,
} from '../src/shared/result-store.ts';
import type { DailyResult, PlayerStats } from '../src/shared/api.ts';
import type { Cell } from '../src/shared/game.ts';

test('daily challenges are deterministic and use a balanced tile deck', () => {
  const challenge = createDailyChallenge('2026-12-06');

  assert.deepEqual(challenge, createDailyChallenge('2026-12-06'));
  assert.notDeepEqual(challenge, createDailyChallenge('2026-12-07'));
  assert.equal(challenge.board.length, BOARD_SIZE * BOARD_SIZE);
  assert.equal(challenge.tiles.length, 12);

  for (const terrain of ['forest', 'river', 'grassland', 'wetland']) {
    assert.equal(
      challenge.tiles.filter((tile) => tile === terrain).length,
      3
    );
  }
});

test('scoring rewards a suitable animal neighbor and connected terrain', () => {
  const board: Cell[] = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => ({
    terrain: null,
    animal: null,
  }));
  board[7]!.animal = 'deer';
  board[1]!.terrain = 'forest';

  assert.deepEqual(scoreBoard(board), {
    score: 8,
    placedCount: 1,
    connectedPairs: 0,
    diversityCount: 1,
    restoredAnimals: ['deer'],
  });

  board[2]!.terrain = 'forest';
  assert.equal(scoreBoard(board).connectedPairs, 1);

  board[1]!.terrain = 'river';
  assert.deepEqual(scoreBoard(board).restoredAnimals, []);
});

test('outcomes distinguish restored, partial, and failed challenges', () => {
  assert.equal(getChallengeOutcome(46, 3), 'completed');
  assert.equal(getChallengeOutcome(54, 2), 'partial');
  assert.equal(getChallengeOutcome(20, 1), 'partial');
  assert.equal(getChallengeOutcome(23, 0), 'partial');
  assert.equal(getChallengeOutcome(22, 0), 'failed');
  assert.equal(
    hasRestoredTheEcosystem({
      score: 54,
      placedCount: 12,
      connectedPairs: 8,
      diversityCount: 4,
      restoredAnimals: ['deer', 'fox'],
    }),
    false
  );
  assert.match(
    getResultFeedback({ score: 20, restoredHabitats: 1 }),
    /2 more habitats/
  );
  assert.match(
    getResultFeedback({ score: 54, restoredHabitats: 2 }),
    /points target\. Restore 1 more habitat/
  );
});

test('remaining moves are calculated from placements used', () => {
  assert.equal(getRemainingMoves(0), 12);
  assert.equal(getRemainingMoves(2), 10);
  assert.equal(getRemainingMoves(12), 0);
  assert.throws(() => getRemainingMoves(13), /between 0 and 12/);

  const board: Cell[] = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => ({
    terrain: null,
    animal: null,
  }));
  board[7]!.animal = 'deer';
  board[1]!.terrain = 'forest';
  assert.deepEqual(createCompleteRequest('2026-12-08', board, 2), {
    date: '2026-12-08',
    score: 8,
    restoredHabitats: 1,
    won: false,
    remainingMoves: 10,
  });
});

test('daily stats update streaks once and retain personal records', () => {
  const startingStats: PlayerStats = {
    played: 2,
    wins: 1,
    bestScore: 37,
    currentStreak: 2,
    longestStreak: 3,
    lastPlayedDate: '2026-12-06',
  };
  const nextResult: DailyResult = {
    date: '2026-12-07',
    score: 46,
    restoredHabitats: 3,
    won: true,
    remainingMoves: 1,
  };
  const nextStats = recordDailyResult(startingStats, nextResult);

  assert.deepEqual(nextStats, {
    played: 3,
    wins: 2,
    bestScore: 46,
    currentStreak: 3,
    longestStreak: 3,
    lastPlayedDate: '2026-12-07',
  });
  assert.equal(recordDailyResult(nextStats, nextResult), nextStats);
  assert.equal(
    recordDailyResult(nextStats, {
      ...nextResult,
      date: '2026-12-09',
      score: 12,
      won: false,
    }).currentStreak,
    1
  );
});

test('share text reflects the saved outcome, score, habitats, and remaining moves', () => {
  assert.equal(
    formatShareResult({
      date: '2026-12-07',
      score: 54,
      restoredHabitats: 2,
      remainingMoves: 10,
    }),
    [
      'Habitat Rush · 2026-12-07',
      'Partial restoration · 54/46 points',
      'Habitats restored: 2/4',
      'Moves remaining: 10/12',
    ].join('\n')
  );
  assert.match(
    formatShareResult({
      date: '2026-12-06',
      score: 8,
      restoredHabitats: 0,
      remainingMoves: null,
    }),
    /Moves remaining: not recorded/
  );
});

test('fresh result storage round-trip preserves remaining moves and share text', () => {
  const board: Cell[] = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => ({
    terrain: null,
    animal: null,
  }));
  board[7]!.animal = 'deer';
  board[1]!.terrain = 'forest';
  const request = createCompleteRequest('2026-12-09', board, 3);

  assert.equal(request.remainingMoves, 9);
  const persisted = serializeDailyResult(request);
  const returned = parseDailyResult(persisted, MOVE_LIMIT);

  assert.ok(returned);
  assert.deepEqual(returned, {
    ...request,
    remainingMoves: 9,
  });
  assert.match(formatShareResult(returned), /Moves remaining: 9\/12/);
});

test('legacy saved results remain readable without inventing moves', () => {
  const oldSavedResult =
    '{"date":"2026-12-08","score":54,"restoredHabitats":2,"won":false}';
  const returned = parseDailyResult(oldSavedResult, MOVE_LIMIT);

  assert.ok(returned);
  assert.deepEqual(returned, {
    date: '2026-12-08',
    score: 54,
    restoredHabitats: 2,
    won: false,
    remainingMoves: null,
  });
  assert.match(formatShareResult(returned), /Moves remaining: not recorded/);
});

test('every daily deck can restore the objective within its move limit', () => {
  for (let day = 1; day <= 20; day += 1) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    const challenge = createDailyChallenge(date);
    const board = challenge.board.map((cell) => ({ ...cell }));
    const restored = new Set<string>();

    for (const terrain of challenge.tiles) {
      const target = ANIMALS.find(
        (animal) =>
          !restored.has(animal) &&
          ['deer', 'fox', 'frog'].includes(animal) &&
          ANIMAL_INFO[animal].habitats.includes(terrain)
      );
      const targetIndex = target
        ? board.findIndex((cell) => cell.animal === target)
        : -1;
      const neighbors =
        targetIndex >= 0
          ? [
              targetIndex - BOARD_SIZE,
              targetIndex + BOARD_SIZE,
              targetIndex - 1,
              targetIndex + 1,
            ]
          : [];
      const targetCellIndex = neighbors.find((index) => {
        const row = Math.floor(targetIndex / BOARD_SIZE);
        const column = targetIndex % BOARD_SIZE;
        if (
          index < 0 ||
          index >= board.length ||
          (index === targetIndex - 1 && column === 0) ||
          (index === targetIndex + 1 && column === BOARD_SIZE - 1) ||
          (index === targetIndex - BOARD_SIZE && row === 0) ||
          (index === targetIndex + BOARD_SIZE && row === BOARD_SIZE - 1)
        ) {
          return false;
        }
        const cell = board[index];
        return Boolean(cell && !cell.animal && !cell.terrain);
      });
      const openCellIndex =
        targetCellIndex ??
        board.findIndex((cell) => !cell.animal && !cell.terrain);
      const cell = board[openCellIndex];

      assert.ok(cell, `No open placement for ${date}`);
      cell.terrain = terrain;
      if (target) restored.add(target);
    }

    assert.equal(challenge.tiles.length, 12);
    assert.ok(
      hasRestoredTheEcosystem(scoreBoard(board)),
      `The ${date} puzzle should be solvable`
    );
  }
});

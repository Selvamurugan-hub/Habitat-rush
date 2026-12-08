import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  CompleteRequest,
  CompleteResponse,
  DailyResult,
  ErrorResponse,
  InitResponse,
  PlayerStats,
} from '../../shared/api';
import { recordDailyResult } from '../../shared/stats';
import {
  parseDailyResult,
  serializeDailyResult,
} from '../../shared/result-store';
import {
  createDailyChallenge,
  getDateKey,
  MOVE_LIMIT,
  REQUIRED_HABITATS,
  TARGET_SCORE,
} from '../../shared/game';

const emptyStats = (): PlayerStats => ({
  played: 0,
  wins: 0,
  bestScore: 0,
  currentStreak: 0,
  longestStreak: 0,
  lastPlayedDate: null,
});

const statsKeyFor = (username: string): string =>
  `habitat-rush:stats:${encodeURIComponent(username.toLowerCase())}`;

const resultKeyFor = (username: string, date: string): string =>
  `habitat-rush:result:${encodeURIComponent(username.toLowerCase())}:${date}`;

const parseStats = (value: string | undefined, key: string): PlayerStats => {
  if (value === undefined) return emptyStats();

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    console.error(`Invalid saved Habitat Rush stats at ${key}:`, error);
    throw new Error('Saved player statistics could not be read', {
      cause: error,
    });
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('played' in parsed) ||
    !('wins' in parsed) ||
    !('bestScore' in parsed) ||
    !('currentStreak' in parsed) ||
    !('longestStreak' in parsed) ||
    !('lastPlayedDate' in parsed) ||
    typeof parsed.played !== 'number' ||
    typeof parsed.wins !== 'number' ||
    typeof parsed.bestScore !== 'number' ||
    typeof parsed.currentStreak !== 'number' ||
    typeof parsed.longestStreak !== 'number' ||
    (typeof parsed.lastPlayedDate !== 'string' &&
      parsed.lastPlayedDate !== null)
  ) {
    console.error(`Invalid saved Habitat Rush stats at ${key}`);
    throw new Error('Saved player statistics have an invalid format');
  }

  return {
    played: parsed.played,
    wins: parsed.wins,
    bestScore: parsed.bestScore,
    currentStreak: parsed.currentStreak,
    longestStreak: parsed.longestStreak,
    lastPlayedDate: parsed.lastPlayedDate,
  };
};

const isCompleteRequest = (value: unknown): value is CompleteRequest => {
  if (typeof value !== 'object' || value === null) return false;
  if (
    !('date' in value) ||
    !('score' in value) ||
    !('restoredHabitats' in value) ||
    !('won' in value) ||
    !('remainingMoves' in value)
  ) {
    return false;
  }
  return (
    typeof value.date === 'string' &&
    typeof value.score === 'number' &&
    Number.isInteger(value.score) &&
    value.score >= 0 &&
    value.score <= 1000 &&
    typeof value.restoredHabitats === 'number' &&
    Number.isInteger(value.restoredHabitats) &&
    value.restoredHabitats >= 0 &&
    value.restoredHabitats <= 4 &&
    typeof value.remainingMoves === 'number' &&
    Number.isInteger(value.remainingMoves) &&
    value.remainingMoves >= 0 &&
    value.remainingMoves <= MOVE_LIMIT &&
    typeof value.won === 'boolean'
  );
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'A Reddit post is required to start a game.' },
      400
    );
  }

  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Sign in to Reddit to play and save your personal stats.',
        },
        401
      );
    }

    const date = getDateKey(new Date());
    const statsKey = statsKeyFor(username);
    const resultKey = resultKeyFor(username, date);
    const [statsValue, resultValue] = await Promise.all([
      redis.get(statsKey),
      redis.get(resultKey),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      challenge: createDailyChallenge(date),
      stats: parseStats(statsValue, statsKey),
      todayResult: parseDailyResult(resultValue, MOVE_LIMIT),
    });
  } catch (error) {
    console.error('Habitat Rush initialization failed:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'Could not load today’s habitat challenge. Please try again.',
      },
      500
    );
  }
});

api.post('/complete', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'A Reddit post is required to save a result.' },
      400
    );
  }

  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Sign in to Reddit to save your personal stats.',
        },
        401
      );
    }

    const body: unknown = await c.req.json();
    if (!isCompleteRequest(body)) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'The result data is invalid.' },
        400
      );
    }

    const date = getDateKey(new Date());
    const won =
      body.score >= TARGET_SCORE &&
      body.restoredHabitats >= REQUIRED_HABITATS;
    if (body.date !== date || body.won !== won) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'The result does not match today’s puzzle.' },
        400
      );
    }

    const statsKey = statsKeyFor(username);
    const resultKey = resultKeyFor(username, date);
    let existingResult = parseDailyResult(
      await redis.get(resultKey),
      MOVE_LIMIT
    );
    if (existingResult) {
      if (
        existingResult.remainingMoves === null &&
        existingResult.score === body.score &&
        existingResult.restoredHabitats === body.restoredHabitats &&
        existingResult.won === body.won
      ) {
        existingResult = {
          ...existingResult,
          remainingMoves: body.remainingMoves,
        };
        await redis.set(resultKey, serializeDailyResult(existingResult));
      }

      const previousStats = parseStats(await redis.get(statsKey), statsKey);
      const nextStats = recordDailyResult(previousStats, existingResult);
      if (nextStats !== previousStats) {
        await redis.set(statsKey, JSON.stringify(nextStats));
      }
      return c.json<CompleteResponse>({
        type: 'complete',
        result: existingResult,
        stats: nextStats,
        alreadyCompleted: true,
      });
    }

    const result: DailyResult = {
      date,
      score: body.score,
      restoredHabitats: body.restoredHabitats,
      won,
      remainingMoves: body.remainingMoves,
    };
    const previousStats = parseStats(await redis.get(statsKey), statsKey);
    const nextStats = recordDailyResult(previousStats, result);

    const savedResult = await redis.set(
      resultKey,
      serializeDailyResult(result),
      { nx: true }
    );
    if (savedResult !== 'OK') {
      const concurrentResult = parseDailyResult(
        await redis.get(resultKey),
        MOVE_LIMIT
      );
      if (!concurrentResult) {
        throw new Error('Daily result was not saved');
      }
      return c.json<CompleteResponse>({
        type: 'complete',
        result: concurrentResult,
        stats: parseStats(await redis.get(statsKey), statsKey),
        alreadyCompleted: true,
      });
    }

    await redis.set(statsKey, JSON.stringify(nextStats));

    return c.json<CompleteResponse>({
      type: 'complete',
      result,
      stats: nextStats,
      alreadyCompleted: false,
    });
  } catch (error) {
    console.error('Habitat Rush result save failed:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'Could not save your result. Please retry in a moment.',
      },
      500
    );
  }
});

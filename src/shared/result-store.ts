import type { DailyResult } from './api';

export const serializeDailyResult = (result: DailyResult): string =>
  JSON.stringify(result);

export const parseDailyResult = (
  value: string | undefined,
  moveLimit: number
): DailyResult | null => {
  if (value === undefined) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    throw new Error('Saved daily result could not be read', {
      cause: error,
    });
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('date' in parsed) ||
    !('score' in parsed) ||
    !('restoredHabitats' in parsed) ||
    !('won' in parsed) ||
    typeof parsed.date !== 'string' ||
    typeof parsed.score !== 'number' ||
    typeof parsed.restoredHabitats !== 'number' ||
    typeof parsed.won !== 'boolean' ||
    ('remainingMoves' in parsed &&
      parsed.remainingMoves !== null &&
      (typeof parsed.remainingMoves !== 'number' ||
        !Number.isInteger(parsed.remainingMoves) ||
        parsed.remainingMoves < 0 ||
        parsed.remainingMoves > moveLimit))
  ) {
    throw new Error('Saved daily result has an invalid format');
  }

  return {
    date: parsed.date,
    score: parsed.score,
    restoredHabitats: parsed.restoredHabitats,
    won: parsed.won,
    remainingMoves:
      'remainingMoves' in parsed &&
      typeof parsed.remainingMoves === 'number'
        ? parsed.remainingMoves
        : null,
  };
};

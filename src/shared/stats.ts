import type { DailyResult, PlayerStats } from './api';

export const recordDailyResult = (
  stats: PlayerStats,
  result: DailyResult
): PlayerStats => {
  if (stats.lastPlayedDate === result.date) return stats;

  const previousDate = new Date(`${result.date}T00:00:00.000Z`);
  previousDate.setUTCDate(previousDate.getUTCDate() - 1);
  const yesterday = previousDate.toISOString().slice(0, 10);
  const currentStreak =
    stats.lastPlayedDate === yesterday ? stats.currentStreak + 1 : 1;

  return {
    played: stats.played + 1,
    wins: stats.wins + (result.won ? 1 : 0),
    bestScore: Math.max(stats.bestScore, result.score),
    currentStreak,
    longestStreak: Math.max(stats.longestStreak, currentStreak),
    lastPlayedDate: result.date,
  };
};

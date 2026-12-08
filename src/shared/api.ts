import type { DailyChallenge } from './game';

export type PlayerStats = {
  played: number;
  wins: number;
  bestScore: number;
  currentStreak: number;
  longestStreak: number;
  lastPlayedDate: string | null;
};

export type DailyResult = {
  date: string;
  score: number;
  restoredHabitats: number;
  won: boolean;
  remainingMoves: number | null;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  challenge: DailyChallenge;
  stats: PlayerStats;
  todayResult: DailyResult | null;
};

export type CompleteRequest = Omit<DailyResult, 'remainingMoves'> & {
  remainingMoves: number;
};

export type CompleteResponse = {
  type: 'complete';
  result: DailyResult;
  stats: PlayerStats;
  alreadyCompleted: boolean;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};

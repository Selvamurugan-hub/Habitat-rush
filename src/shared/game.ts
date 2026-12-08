import type { CompleteRequest } from './api';

export const BOARD_SIZE = 6;
export const MOVE_LIMIT = 12;
export const TARGET_SCORE = 46;
export const REQUIRED_HABITATS = 3;

export type Terrain = 'forest' | 'river' | 'grassland' | 'wetland';
export type Animal = 'deer' | 'fox' | 'frog' | 'duck';

export type Cell = {
  terrain: Terrain | null;
  animal: Animal | null;
};

export type DailyChallenge = {
  date: string;
  seed: number;
  board: Cell[];
  tiles: Terrain[];
};

export type ScoreSummary = {
  score: number;
  placedCount: number;
  connectedPairs: number;
  diversityCount: number;
  restoredAnimals: Animal[];
};

export type ChallengeOutcome = 'completed' | 'partial' | 'failed';

export const TERRAIN_INFO: Record<
  Terrain,
  { label: string; icon: string }
> = {
  forest: { label: 'Forest', icon: '🌲' },
  river: { label: 'River', icon: '💧' },
  grassland: { label: 'Grassland', icon: '🌾' },
  wetland: { label: 'Wetland', icon: '🌿' },
};

export const ANIMAL_INFO: Record<
  Animal,
  { label: string; icon: string; habitats: readonly Terrain[] }
> = {
  deer: { label: 'Deer', icon: '🦌', habitats: ['forest', 'grassland'] },
  fox: { label: 'Fox', icon: '🦊', habitats: ['forest', 'grassland'] },
  frog: { label: 'Frog', icon: '🐸', habitats: ['river', 'wetland'] },
  duck: { label: 'Duck', icon: '🦆', habitats: ['river', 'wetland'] },
};

const ANCHOR_CELLS = [7, 10, 25, 28];
export const ANIMALS: Animal[] = ['deer', 'fox', 'frog', 'duck'];
const TERRAIN_TYPES: Terrain[] = [
  'forest',
  'river',
  'grassland',
  'wetland',
];

const seedForDate = (date: string): number => {
  let seed = 2166136261;
  for (let index = 0; index < date.length; index += 1) {
    seed ^= date.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
};

const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = <T>(items: readonly T[], random: () => number): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const item = result[index];
    const swapItem = result[swapIndex];
    if (item !== undefined && swapItem !== undefined) {
      result[index] = swapItem;
      result[swapIndex] = item;
    }
  }
  return result;
};

export const createDailyChallenge = (date: string): DailyChallenge => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Challenge date must use YYYY-MM-DD format');
  }

  const seed = seedForDate(date);
  const random = createRandom(seed);
  const board: Cell[] = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => ({
    terrain: null,
    animal: null,
  }));
  const animalOrder = shuffled(ANIMALS, random);
  const animalCells = shuffled(ANCHOR_CELLS, random);

  for (let index = 0; index < ANIMALS.length; index += 1) {
    const animal = animalOrder[index];
    const cellIndex = animalCells[index];
    if (animal !== undefined && cellIndex !== undefined) {
      const cell = board[cellIndex];
      if (cell) cell.animal = animal;
    }
  }

  const tiles = shuffled(
    TERRAIN_TYPES.flatMap((terrain) => [terrain, terrain, terrain]),
    random
  );

  return { date, seed, board, tiles };
};

const neighborsOf = (index: number): number[] => {
  const row = Math.floor(index / BOARD_SIZE);
  const column = index % BOARD_SIZE;
  const neighbors: number[] = [];
  if (row > 0) neighbors.push(index - BOARD_SIZE);
  if (row < BOARD_SIZE - 1) neighbors.push(index + BOARD_SIZE);
  if (column > 0) neighbors.push(index - 1);
  if (column < BOARD_SIZE - 1) neighbors.push(index + 1);
  return neighbors;
};

export const scoreBoard = (board: readonly Cell[]): ScoreSummary => {
  let placedCount = 0;
  let connectedPairs = 0;
  const terrainTypes = new Set<Terrain>();
  const restoredAnimals: Animal[] = [];

  for (let index = 0; index < board.length; index += 1) {
    const cell = board[index];
    if (!cell) continue;

    if (cell.terrain) {
      placedCount += 1;
      terrainTypes.add(cell.terrain);

      const rightCell = index % BOARD_SIZE < BOARD_SIZE - 1
        ? board[index + 1]
        : undefined;
      const lowerCell = board[index + BOARD_SIZE];
      if (rightCell?.terrain === cell.terrain) connectedPairs += 1;
      if (lowerCell?.terrain === cell.terrain) connectedPairs += 1;
    }

    const animal = cell.animal;
    if (animal) {
      const suitableNeighbor = neighborsOf(index).some((neighborIndex) => {
        const terrain = board[neighborIndex]?.terrain;
        return terrain ? ANIMAL_INFO[animal].habitats.includes(terrain) : false;
      });
      if (suitableNeighbor) restoredAnimals.push(animal);
    }
  }

  const diversityBonus =
    terrainTypes.size >= 4 ? 10 : terrainTypes.size >= 3 ? 5 : 0;

  return {
    score:
      placedCount * 2 +
      connectedPairs * 2 +
      restoredAnimals.length * 6 +
      diversityBonus,
    placedCount,
    connectedPairs,
    diversityCount: terrainTypes.size,
    restoredAnimals,
  };
};

export const hasRestoredTheEcosystem = (summary: ScoreSummary): boolean =>
  summary.score >= TARGET_SCORE &&
  summary.restoredAnimals.length >= REQUIRED_HABITATS;

export const getChallengeOutcome = (
  score: number,
  restoredHabitats: number
): ChallengeOutcome => {
  if (
    score >= TARGET_SCORE &&
    restoredHabitats >= REQUIRED_HABITATS
  ) {
    return 'completed';
  }
  return restoredHabitats > 0 || score >= Math.ceil(TARGET_SCORE / 2)
    ? 'partial'
    : 'failed';
};

export const getRemainingMoves = (movesUsed: number): number => {
  if (
    !Number.isInteger(movesUsed) ||
    movesUsed < 0 ||
    movesUsed > MOVE_LIMIT
  ) {
    throw new Error(`Moves used must be between 0 and ${MOVE_LIMIT}`);
  }
  return MOVE_LIMIT - movesUsed;
};

export const createCompleteRequest = (
  date: string,
  board: readonly Cell[],
  movesUsed: number
): CompleteRequest => {
  const summary = scoreBoard(board);
  return {
    date,
    score: summary.score,
    restoredHabitats: summary.restoredAnimals.length,
    won: hasRestoredTheEcosystem(summary),
    remainingMoves: getRemainingMoves(movesUsed),
  };
};

export const formatShareResult = (result: {
  date: string;
  score: number;
  restoredHabitats: number;
  remainingMoves: number | null;
}): string => {
  const outcome = getChallengeOutcome(
    result.score,
    result.restoredHabitats
  );
  const outcomeLabel =
    outcome === 'completed'
      ? 'Ecosystem restored'
      : outcome === 'partial'
        ? 'Partial restoration'
        : 'Challenge not restored';
  const moves =
    result.remainingMoves === null
      ? 'Moves remaining: not recorded'
      : `Moves remaining: ${result.remainingMoves}/${MOVE_LIMIT}`;

  return [
    `Habitat Rush · ${result.date}`,
    `${outcomeLabel} · ${result.score}/${TARGET_SCORE} points`,
    `Habitats restored: ${result.restoredHabitats}/${ANIMALS.length}`,
    moves,
  ].join('\n');
};

export const getResultFeedback = (result: {
  score: number;
  restoredHabitats: number;
}): string => {
  const outcome = getChallengeOutcome(
    result.score,
    result.restoredHabitats
  );
  const missingHabitats = Math.max(
    0,
    REQUIRED_HABITATS - result.restoredHabitats
  );
  const missingPoints = Math.max(0, TARGET_SCORE - result.score);

  if (outcome === 'completed') {
    return `You met both goals: at least ${REQUIRED_HABITATS} habitats and ${TARGET_SCORE} points.`;
  }
  if (outcome === 'partial') {
    if (missingPoints === 0) {
      return `You reached the points target. Restore ${missingHabitats} more habitat${missingHabitats === 1 ? '' : 's'} to complete the reserve.`;
    }
    if (missingHabitats === 0) {
      return `All wildlife habitats are restored. Earn ${missingPoints} more point${missingPoints === 1 ? '' : 's'} to reach the score target.`;
    }
    return `A promising recovery: restore ${missingHabitats} more habitat${missingHabitats === 1 ? '' : 's'} and earn ${missingPoints} more point${missingPoints === 1 ? '' : 's'} to complete the reserve.`;
  }
  return `The reserve needs more care. Restore ${REQUIRED_HABITATS} habitats and reach ${TARGET_SCORE} points next time.`;
};

export const getDateKey = (date: Date): string =>
  date.toISOString().slice(0, 10);


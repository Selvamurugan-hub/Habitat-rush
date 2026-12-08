import './index.css';

import { showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  CompleteRequest,
  CompleteResponse,
  DailyResult,
  ErrorResponse,
  InitResponse,
  PlayerStats,
} from '../shared/api';
import {
  ANIMALS,
  ANIMAL_INFO,
  createCompleteRequest,
  formatShareResult,
  getChallengeOutcome,
  getResultFeedback,
  MOVE_LIMIT,
  REQUIRED_HABITATS,
  scoreBoard,
  TARGET_SCORE,
  TERRAIN_INFO,
} from '../shared/game';
import type { Animal, Cell, Terrain } from '../shared/game';

type GameSnapshot = {
  board: Cell[];
  moves: Terrain[];
};

type GameState = GameSnapshot & {
  history: GameSnapshot[];
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isTerrain = (value: unknown): value is Terrain =>
  value === 'forest' ||
  value === 'river' ||
  value === 'grassland' ||
  value === 'wetland';

const isAnimal = (value: unknown): value is Animal =>
  value === 'deer' || value === 'fox' || value === 'frog' || value === 'duck';

const isCell = (value: unknown): value is Cell =>
  isRecord(value) &&
  'terrain' in value &&
  'animal' in value &&
  (value.terrain === null || isTerrain(value.terrain)) &&
  (value.animal === null || isAnimal(value.animal));

const isPlayerStats = (value: unknown): value is PlayerStats =>
  isRecord(value) &&
  typeof value.played === 'number' &&
  Number.isInteger(value.played) &&
  value.played >= 0 &&
  typeof value.wins === 'number' &&
  Number.isInteger(value.wins) &&
  value.wins >= 0 &&
  typeof value.bestScore === 'number' &&
  Number.isInteger(value.bestScore) &&
  value.bestScore >= 0 &&
  typeof value.currentStreak === 'number' &&
  Number.isInteger(value.currentStreak) &&
  value.currentStreak >= 0 &&
  typeof value.longestStreak === 'number' &&
  Number.isInteger(value.longestStreak) &&
  value.longestStreak >= 0 &&
  (typeof value.lastPlayedDate === 'string' || value.lastPlayedDate === null);

const isDailyResult = (value: unknown): value is DailyResult =>
  isRecord(value) &&
  typeof value.date === 'string' &&
  typeof value.score === 'number' &&
  Number.isInteger(value.score) &&
  value.score >= 0 &&
  typeof value.restoredHabitats === 'number' &&
  Number.isInteger(value.restoredHabitats) &&
  value.restoredHabitats >= 0 &&
  value.restoredHabitats <= 4 &&
  (value.remainingMoves === null ||
    (typeof value.remainingMoves === 'number' &&
      Number.isInteger(value.remainingMoves) &&
      value.remainingMoves >= 0 &&
      value.remainingMoves <= MOVE_LIMIT)) &&
  typeof value.won === 'boolean';

const errorMessageFrom = (value: unknown, fallback: string): string => {
  if (isRecord(value) && typeof value.message === 'string') {
    return value.message;
  }
  return fallback;
};

const isInitResponse = (value: unknown): value is InitResponse =>
  isRecord(value) &&
  value.type === 'init' &&
  typeof value.postId === 'string' &&
  typeof value.username === 'string' &&
  isRecord(value.challenge) &&
  typeof value.challenge.date === 'string' &&
  typeof value.challenge.seed === 'number' &&
  Array.isArray(value.challenge.board) &&
  value.challenge.board.length === 36 &&
  value.challenge.board.every(isCell) &&
  Array.isArray(value.challenge.tiles) &&
  value.challenge.tiles.length === MOVE_LIMIT &&
  value.challenge.tiles.every(isTerrain) &&
  isPlayerStats(value.stats) &&
  (value.todayResult === null || isDailyResult(value.todayResult));

const isCompleteResponse = (value: unknown): value is CompleteResponse =>
  isRecord(value) &&
  value.type === 'complete' &&
  isDailyResult(value.result) &&
  typeof value.result.remainingMoves === 'number' &&
  isPlayerStats(value.stats) &&
  typeof value.alreadyCompleted === 'boolean';

const isErrorResponse = (value: unknown): value is ErrorResponse =>
  isRecord(value) &&
  value.status === 'error' &&
  typeof value.message === 'string';

const fetchSession = async (): Promise<InitResponse> => {
  const response = await fetch('/api/init');
  const payload: unknown = await response.json();
  if (!response.ok || !isInitResponse(payload)) {
    throw new Error(
      isErrorResponse(payload)
        ? payload.message
        : 'Could not load today’s challenge.'
    );
  }
  return payload;
};

const newGameState = (board: readonly Cell[]): GameState => ({
  board: board.map((cell) => ({ ...cell })),
  moves: [],
  history: [],
});

export const App = () => {
  const [session, setSession] = useState<InitResponse | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [result, setResult] = useState<DailyResult | null>(null);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastMovePoints, setLastMovePoints] = useState<number | null>(null);
  const [tutorialVisible, setTutorialVisible] = useState(() => {
    try {
      return window.localStorage.getItem('habitat-rush-tutorial') !== 'seen';
    } catch (error) {
      console.warn('Could not read the Habitat Rush tutorial preference:', error);
      return true;
    }
  });

  const loadSession = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const payload = await fetchSession();
      setSession(payload);
      setStats(payload.stats);
      setGame(newGameState(payload.challenge.board));
      setResult(payload.todayResult);
      setSaveState(payload.todayResult ? 'saved' : 'idle');
    } catch (error) {
      console.error('Failed to load Habitat Rush:', error);
      setLoadError(errorMessageFrom(error, 'Could not load today’s challenge.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchSession()
      .then((payload) => {
        if (!active) return;
        setSession(payload);
        setStats(payload.stats);
        setGame(newGameState(payload.challenge.board));
        setResult(payload.todayResult);
        setSaveState(payload.todayResult ? 'saved' : 'idle');
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('Failed to load Habitat Rush:', error);
        setLoadError(
          errorMessageFrom(error, 'Could not load today’s challenge.')
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const score = useMemo(
    () => (game ? scoreBoard(game.board) : null),
    [game]
  );
  const currentTile =
    session && game ? session.challenge.tiles[game.moves.length] : undefined;
  const completedMoves = game?.moves.length ?? 0;
  const restoredSet = new Set(score?.restoredAnimals ?? []);

  const dismissTutorial = () => {
    setTutorialVisible(false);
    try {
      window.localStorage.setItem('habitat-rush-tutorial', 'seen');
    } catch (error) {
      console.warn('Could not save the Habitat Rush tutorial preference:', error);
    }
  };

  const submitResult = async (board: readonly Cell[], movesUsed: number) => {
    if (!session) return;

    const finalResult: CompleteRequest = createCompleteRequest(
      session.challenge.date,
      board,
      movesUsed
    );

    setResult(finalResult);
    setSaveState('saving');
    setSaveError(null);

    try {
      const response = await fetch('/api/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalResult),
      });
      const payload: unknown = await response.json();
      if (!response.ok || !isCompleteResponse(payload)) {
        throw new Error(
          isErrorResponse(payload)
            ? payload.message
            : 'Could not save your result.'
        );
      }
      setResult(payload.result);
      setStats(payload.stats);
      setSaveState('saved');
    } catch (error) {
      console.error('Failed to save Habitat Rush result:', error);
      setSaveState('error');
      setSaveError(errorMessageFrom(error, 'Could not save your result.'));
    }
  };

  const placeTile = (index: number) => {
    if (!session || !game || !currentTile || result) return;
    const cell = game.board[index];
    if (!cell || cell.terrain) return;

    const nextBoard = game.board.map((item, cellIndex) =>
      cellIndex === index ? { ...item, terrain: currentTile } : item
    );
    const nextMoves = [...game.moves, currentTile];
    const nextScore = scoreBoard(nextBoard);
    setLastMovePoints(nextScore.score - (score?.score ?? 0));
    setGame({
      board: nextBoard,
      moves: nextMoves,
      history: [...game.history, { board: game.board, moves: game.moves }],
    });

    if (nextMoves.length === MOVE_LIMIT) {
      void submitResult(nextBoard, nextMoves.length);
    }
  };

  const undoMove = () => {
    if (!game || result || game.history.length === 0) return;
    const previous = game.history[game.history.length - 1];
    if (!previous) return;
    setGame({
      board: previous.board,
      moves: previous.moves,
      history: game.history.slice(0, -1),
    });
    setLastMovePoints(null);
  };

  const finishChallenge = () => {
    if (!game || result || game.moves.length === 0) return;
    void submitResult(game.board, game.moves.length);
  };

  const shareResult = async () => {
    if (!result) return;
    const shareText = formatShareResult(result);

    try {
      await navigator.clipboard.writeText(shareText);
      showToast('Result copied — share your daily restoration!');
    } catch (error) {
      console.error('Could not copy Habitat Rush result:', error);
      showToast('Copy is unavailable here. Select the result text to share it.');
    }
  };

  if (loading) {
    return (
      <main className="app-shell centered-state" aria-live="polite">
        <div className="loading-mark" aria-hidden="true">🌱</div>
        <p>Preparing today’s habitat…</p>
      </main>
    );
  }

  if (loadError || !session || !game) {
    return (
      <main className="app-shell centered-state">
        <div className="brand-mark" aria-hidden="true">🌿</div>
        <p className="eyebrow">Habitat Rush</p>
        <h1>Let’s get nature back on track.</h1>
        <p className="muted">{loadError ?? 'Game data is unavailable.'}</p>
        <button className="button button-primary" onClick={() => void loadSession()}>
          Try again
        </button>
      </main>
    );
  }

  const activeScore = score ?? scoreBoard(game.board);
  const outcome = result
    ? getChallengeOutcome(result.score, result.restoredHabitats)
    : null;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="wordmark" aria-label="Habitat Rush">
          <span className="brand-mark" aria-hidden="true">🌿</span>
          <span>HABITAT<span className="wordmark-accent"> RUSH</span></span>
        </div>
        <div className="daily-label">
          <span className="live-dot" aria-hidden="true" />
          <span>DAILY FIELD NOTE</span>
          <time dateTime={session.challenge.date}>{session.challenge.date}</time>
        </div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">A little wildness goes a long way</p>
          <h1>Restore nature,<br /><em>one puzzle a day.</em></h1>
          <p className="hero-copy">
            Place the right landscapes beside the wildlife that needs them.
            Every tile brings this corner of the world back to life.
          </p>
        </div>
        <aside className="stats-card" aria-label="Your personal statistics">
          <div className="stats-title"><span>YOUR FIELD JOURNAL</span><span>✦</span></div>
          <div className="stats-grid">
            <div><strong>{stats?.currentStreak ?? 0}</strong><span>Current streak · days</span></div>
            <div><strong>{stats?.bestScore ?? 0}</strong><span>Personal best · points</span></div>
            <div><strong>{stats?.played ?? 0}</strong><span>Challenges played</span></div>
          </div>
        </aside>
      </section>

      {tutorialVisible && !result && (
        <section className="tutorial-card" aria-label="How to play">
          <div className="tutorial-icon" aria-hidden="true">🧭</div>
          <div className="tutorial-copy">
            <strong>How to play</strong>
            <p>
              Place each of your 12 landscape tiles on an empty square. Match
              neighboring terrain to animal needs, connect like habitats, and
              diversify your reserve. Restore 3 wildlife habitats and reach
              {` ${TARGET_SCORE} `}points to win.
            </p>
          </div>
          <button className="icon-button" onClick={dismissTutorial} aria-label="Dismiss tutorial">×</button>
        </section>
      )}

      {result ? (
        <section className={`result-card result-${outcome ?? 'failed'}`}>
          <div className="result-symbol" aria-hidden="true">
            {outcome === 'completed' ? '🌱' : outcome === 'partial' ? '🌿' : '🍂'}
          </div>
          <p className={`result-status result-status-${outcome ?? 'failed'}`}>
            {outcome === 'completed'
              ? 'CHALLENGE COMPLETED'
              : outcome === 'partial'
                ? 'PARTIAL RESTORATION'
                : 'CHALLENGE FAILED'}
          </p>
          <p className="eyebrow">TODAY’S RESTORATION</p>
          <h2>
            {outcome === 'completed'
              ? 'A habitat reborn.'
              : outcome === 'partial'
                ? 'The valley is recovering.'
                : 'The wild will wait.'}
          </h2>
          <p className="result-copy">{getResultFeedback(result)}</p>
          <div className="result-metrics">
            <div><strong>{result.score}<small>/{TARGET_SCORE}</small></strong><span>points · target {TARGET_SCORE}</span></div>
            <div><strong>{result.restoredHabitats}<small>/{ANIMALS.length}</small></strong><span>wildlife habitats restored</span></div>
            <div>
              <strong className={result.remainingMoves === null ? 'metric-unknown' : ''}>
                {result.remainingMoves === null
                  ? 'Not recorded'
                  : result.remainingMoves}
                {result.remainingMoves !== null && <small>/{MOVE_LIMIT}</small>}
              </strong>
              <span>moves remaining</span>
            </div>
          </div>
          <section className="result-journal" aria-label="Personal statistics">
            <h3>Your field journal</h3>
            <div>
              <span>Challenges played</span><strong>{stats?.played ?? 0}</strong>
              <span>Successful restorations</span><strong>{stats?.wins ?? 0}</strong>
              <span>Current streak</span>
              <strong>
                {stats?.currentStreak ?? 0} day
                {(stats?.currentStreak ?? 0) === 1 ? '' : 's'}
              </strong>
              <span>Longest streak</span>
              <strong>
                {stats?.longestStreak ?? 0} day
                {(stats?.longestStreak ?? 0) === 1 ? '' : 's'}
              </strong>
              <span>Personal best</span><strong>{stats?.bestScore ?? 0} points</strong>
            </div>
          </section>
          <label className="share-label" htmlFor="share-result">YOUR SHAREABLE FIELD NOTE</label>
          <textarea
            id="share-result"
            className="share-text"
            readOnly
            rows={3}
            value={formatShareResult(result)}
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="result-actions">
            <button className="button button-primary" onClick={() => void shareResult()}>
              Copy result
            </button>
            {saveState === 'saving' && <span className="save-note">Saving your field journal…</span>}
            {saveState === 'saved' && <span className="save-note">Saved to your field journal</span>}
            {saveState === 'error' && (
              <div className="save-retry">
                <span role="alert">{saveError}</span>
                <button
                  className="text-button"
                  onClick={() => void submitResult(game.board, game.moves.length)}
                >
                  Retry save
                </button>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="game-layout">
          <section className="board-panel" aria-label="Daily ecosystem puzzle">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">TODAY’S RESERVE</p>
                <h2>Make room for life</h2>
              </div>
              <div className="move-count">
                <strong>{MOVE_LIMIT - completedMoves}</strong>
                <span>moves left</span>
              </div>
            </div>

            <div className="board-wrap">
              <div className="board-grid" role="group" aria-label="6 by 6 habitat board">
                {game.board.map((cell, index) => {
                  const terrain = cell.terrain;
                  const animal = cell.animal;
                  const available = !terrain && Boolean(currentTile) && !result;
                  const cellClasses = [
                    'board-cell',
                    terrain ? `terrain-${terrain}` : 'terrain-empty',
                    animal ? 'animal-cell' : '',
                    animal && restoredSet.has(animal) ? 'animal-restored' : '',
                    available ? 'cell-available' : '',
                  ].filter(Boolean).join(' ');
                  const label = [
                    terrain ? `${TERRAIN_INFO[terrain].label} tile` : 'Empty square',
                    animal ? `${ANIMAL_INFO[animal].label} habitat challenge` : '',
                    available && currentTile
                      ? `Place ${TERRAIN_INFO[currentTile].label}`
                      : '',
                  ].filter(Boolean).join(', ');

                  return (
                    <button
                      className={cellClasses}
                      key={index}
                      type="button"
                      aria-label={label}
                      disabled={!available}
                      onClick={() => placeTile(index)}
                    >
                      {terrain && <span className="terrain-glyph" aria-hidden="true">{TERRAIN_INFO[terrain].icon}</span>}
                      {animal && (
                        <span className="animal-marker" aria-hidden="true">
                          {ANIMAL_INFO[animal].icon}
                          {restoredSet.has(animal) && <span className="restored-check">✓</span>}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="board-caption">
                <span><i className="legend-dot legend-wildlife" /> Wildlife needs a home</span>
                <span><i className="legend-dot legend-ready" /> Empty land is ready</span>
              </div>
            </div>

            <div className="tile-control">
              <div className="next-tile">
                <span className="eyebrow">NEXT LANDSCAPE</span>
                {currentTile ? (
                  <div className={`tile-preview terrain-${currentTile}`}>
                    <span aria-hidden="true">{TERRAIN_INFO[currentTile].icon}</span>
                    <div><strong>{TERRAIN_INFO[currentTile].label}</strong><small>Choose any empty square</small></div>
                  </div>
                ) : (
                  <div className="tile-preview tile-complete"><span>✓</span><strong>All tiles placed</strong></div>
                )}
              </div>
              <div className="turn-buttons">
                <button
                  className="button button-soft"
                  onClick={undoMove}
                  disabled={game.history.length === 0}
                >
                  ↶ Undo
                </button>
                <button
                  className="button button-outline"
                  onClick={finishChallenge}
                  disabled={game.moves.length === 0}
                >
                  Finish day
                </button>
              </div>
            </div>
          </section>

          <aside className="sidebar">
            <section className="score-card">
              <div className="score-head">
                <div><p className="eyebrow">ECOSYSTEM SCORE</p><span className="score-caption">The valley is coming back</span></div>
                <div className="score-total" aria-live="polite">{activeScore.score}<small>pts</small></div>
              </div>
              {lastMovePoints !== null && (
                <p className="move-feedback" aria-live="polite">+{lastMovePoints} on your last placement</p>
              )}
              <div className="score-meter" aria-label={`${activeScore.score} of ${TARGET_SCORE} points`}>
                <span style={{ width: `${Math.min(100, (activeScore.score / TARGET_SCORE) * 100)}%` }} />
              </div>
              <div className="score-target"><span>Win target</span><strong>{TARGET_SCORE} points</strong></div>
              <div className="score-breakdown">
                <div><span>Terrain placed</span><strong>{activeScore.placedCount * 2}</strong></div>
                <div><span>Connected habitats</span><strong>{activeScore.connectedPairs * 2}</strong></div>
                <div><span>Wildlife returned</span><strong>{activeScore.restoredAnimals.length * 6}</strong></div>
                <div><span>Landscape diversity</span><strong>{activeScore.diversityCount >= 4 ? 10 : activeScore.diversityCount >= 3 ? 5 : 0}</strong></div>
              </div>
            </section>

            <section className="wildlife-card">
              <div className="sidebar-heading">
                <div><p className="eyebrow">WILDLIFE WATCH</p><h3>Who needs you?</h3></div>
                <span className="habitat-count">{activeScore.restoredAnimals.length}/4</span>
              </div>
              <div className="animal-list">
                {ANIMALS.map((animal: Animal) => {
                  const info = ANIMAL_INFO[animal];
                  const restored = restoredSet.has(animal);
                  return (
                    <div className={`animal-row ${restored ? 'animal-row-restored' : ''}`} key={animal}>
                      <span className="animal-icon" aria-hidden="true">{info.icon}</span>
                      <span className="animal-description">
                        <strong>{info.label}</strong>
                        <small>{info.habitats.map((habitat) => TERRAIN_INFO[habitat].label).join(' or ')}</small>
                      </span>
                      <span className="animal-status">{restored ? 'Home' : 'Seeking'}</span>
                    </div>
                  );
                })}
              </div>
              <p className="win-condition">
                Restore <strong>{REQUIRED_HABITATS} habitats</strong> and reach <strong>{TARGET_SCORE} points</strong> to bring the reserve back.
              </p>
            </section>
          </aside>
        </div>
      )}

      <footer className="footer-note">
        <span>One small patch of wild can change everything.</span>
        <button className="footer-help" onClick={() => setTutorialVisible((visible) => !visible)}>
          How to play
        </button>
      </footer>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

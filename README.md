# Habitat Rush

**Restore Nature, One Puzzle a Day** is a daily ecosystem puzzle built as a Reddit
Devvit Interactive Post. The existing Vite, React, Hono, and Devvit Web setup is
preserved: `splash.html` is the lightweight inline entrypoint and `game.html` is
the expanded game.

## Play

Place the day’s 12 forest, river, grassland, and wetland tiles on empty squares
of the 6×6 reserve. Connect matching terrain, diversify the landscape, and put
the four wildlife challenges (deer, fox, frog, and duck) beside a compatible
habitat. Restore at least three animals and score 46 points to win. You can
undo your most recent placement or finish early to record the result.

The challenge date is set in UTC by the server. Its wildlife positions and tile
order are generated from that date, so every player gets the same daily puzzle.
Personal streaks, wins, and best scores are saved with Devvit Redis for the
signed-in Reddit account. There is no leaderboard.

The app remains configured for the `habitat_rush_dev` playtest subreddit in
`devvit.json`; no upload or publish is performed by these commands.

## Development

The project’s `.nvmrc` selects Node 24.18.0.

- `npm run dev`: Start a Reddit playtest session.
- `npm run type-check`: Check the client, server, and shared TypeScript projects.
- `npm run lint`: Lint TypeScript source.
- `npm run build`: Build the Devvit client and server bundles.
- `npm run test:unit`: Run any Node.js unit tests.

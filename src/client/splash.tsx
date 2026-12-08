import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => (
  <main className="splash-shell">
    <div className="splash-art" aria-hidden="true">
      <span className="splash-sun" />
      <span className="splash-hill splash-hill-back" />
      <span className="splash-hill splash-hill-front" />
      <span className="splash-tree splash-tree-one">🌲</span>
      <span className="splash-tree splash-tree-two">🌳</span>
      <span className="splash-water">〰</span>
      <span className="splash-animal">🦌</span>
    </div>
    <div className="splash-content">
      <p className="splash-brand"><span>🌿</span> HABITAT RUSH</p>
      <p className="eyebrow">A DAILY ECOSYSTEM PUZZLE</p>
      <h1>Restore nature,<br /><em>one puzzle a day.</em></h1>
      <p className="splash-copy">
        Give the wildlife a place to call home. One thoughtful landscape at a
        time.
      </p>
      <button
        className="button button-primary splash-button"
        onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
      >
        Step into the wild <span aria-hidden="true">→</span>
      </button>
      <p className="splash-greeting">Today’s field note is ready.</p>
    </div>
  </main>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

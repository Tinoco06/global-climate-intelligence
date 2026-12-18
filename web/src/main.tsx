import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/public-sans';
import './styles/tokens.css';
import './styles/base.css';
import './styles/glass.css';
import './styles/shell.css';
import './styles/timeline.css';
import './styles/panel-frame.css';
import './styles/map.css';
import './styles/map-legend.css';
import './styles/map-tip.css';
import './styles/panel.css';
import './styles/charts.css';
import './styles/motion.css';
import './styles/brand.css';
import { App } from './App';
import { applyPrefs } from './hooks/usePrefs';
import { browserStore, readPrefs } from './prefs';

// Theme and language go on the document before the first paint, so a saved light theme never flashes dark.
applyPrefs(readPrefs(browserStore()));

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

import { config } from '@fortawesome/fontawesome-svg-core';
import '@fortawesome/fontawesome-svg-core/styles.css';
import '@fontsource/roboto-condensed/latin-400.css';
import '@fontsource/roboto-condensed/latin-500.css';
import '@fontsource/roboto-condensed/latin-700.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.jsx';
import { watchFields } from './lib/fieldMarker.js';
import './index.css';
import './components/sheetMandala.css';

// the icon stylesheet is imported above, so the runtime must not inject a second copy
config.autoAddCss = false;

// every form field carries the empty-looking placeholder the filled-field tint is read from
watchFields();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dancing-script';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/fraunces/soft.css';
import '@fontsource-variable/fraunces/soft-italic.css';
// Dinner & Awards Night look (the flyer): Roman capitals, an ornate display face and a flowing script.
import '@fontsource-variable/cinzel';
import '@fontsource/cinzel-decorative/700.css';
import '@fontsource/cinzel-decorative/900.css';
import '@fontsource/great-vibes/latin-400.css';
import App from './App';
import { loadConfig } from './config';
import './styles.css';
import './dinner.css';

const root = createRoot(document.getElementById('root')!);

loadConfig()
  .then(() =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
  .catch((err: Error) =>
    root.render(
      <div className="fatal">
        <h1 className="script-title">Evincers Vision Board</h1>
        <p>{err.message}</p>
      </div>,
    ),
  );

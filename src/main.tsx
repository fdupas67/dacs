/** Point d'entrée : monte l'application React. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/app.css';
import './styles/skills-setup.css';
import './styles/themes.css';
import './styles/loading-tables.css';
import './styles/gallery.css';
import './styles/grand.css';
import './styles/help.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { initTheme } from './ui/theme';
import './ui/tokens.css';
import './ui/app.css';
import './ui/legacy.css';

initTheme();
createRoot(document.getElementById('root')!).render(<App />);

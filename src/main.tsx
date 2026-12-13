import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { App } from './App';
import { applyInitialTheme } from './workspace/usePreferences';

const PreviewWindow = lazy(() => import('./components/original/PreviewWindow'));
const token = new URLSearchParams(location.search).get('preview');
applyInitialTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {token ? <Suspense><PreviewWindow token={token}/></Suspense> : <App />}
  </StrictMode>,
);

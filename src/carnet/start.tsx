import { createRoot } from 'react-dom/client';
import Library from './Library';
if (window.self !== window.top) {
  document.body.textContent = 'Ouvre directement la bibliothèque dans ton navigateur.';
} else createRoot(document.getElementById('library')!).render(<Library />);

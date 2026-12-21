import { createRoot } from 'react-dom/client';
import Library from './Library';
if (window.self !== window.top) {
  document.body.textContent = 'Open the library directly in your browser.';
} else createRoot(document.getElementById('library')!).render(<Library />);

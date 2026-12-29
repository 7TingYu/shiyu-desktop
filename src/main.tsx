import { createRoot } from 'react-dom/client';
import { App } from './App';
import { QuickCapture } from './QuickCapture';
import './styles.css';

const params = new URLSearchParams(window.location.search);
const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');

createRoot(container).render(params.get('window') === 'quick' ? <QuickCapture /> : <App />);

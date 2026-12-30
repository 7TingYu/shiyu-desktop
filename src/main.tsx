import { createRoot } from 'react-dom/client';
import { AlertPopup } from './AlertPopup';
import { App } from './App';
import { QuickCapture } from './QuickCapture';
import './styles.css';

const params = new URLSearchParams(window.location.search);
const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');

const windowKind = params.get('window');
const rootNode = windowKind === 'quick' ? <QuickCapture /> : windowKind === 'alert' ? <AlertPopup /> : <App />;

createRoot(container).render(rootNode);

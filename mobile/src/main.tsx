import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from '@/App';
import '@/estilos/tokens.css';
import '@/estilos/app.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

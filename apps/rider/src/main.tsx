import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { applyThemeChoice, readThemeChoice, toastStyle } from '@fastfood/ui';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles/tokens.css';
import './styles/globals.css';
import 'leaflet/dist/leaflet.css';

applyThemeChoice(readThemeChoice('ff-rider-theme', 'system'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000 } },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <Toaster position="top-center" toastOptions={{ style: { ...toastStyle, border: '1px solid var(--border)' } }} />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);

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
import './styles/motion.css';
import 'leaflet/dist/leaflet.css';

applyThemeChoice(readThemeChoice('ff-customer-theme', 'system'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <Toaster position="top-center" toastOptions={{ style: toastStyle }} />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);

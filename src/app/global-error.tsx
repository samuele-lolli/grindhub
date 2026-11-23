'use client';

import React, { useEffect, useSyncExternalStore } from 'react';

interface GlobalErrorProps {
  error: unknown;
  retry?: () => void;
  reset: () => void;
}

function subscribeNoop() {
  return () => {};
}

function getStoredLocale(): 'en' | 'it' {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem('grindhub-locale') === 'it' ? 'it' : 'en';
  } catch {
    return 'en';
  }
}

function getServerLocale(): 'en' | 'it' {
  return 'en';
}

export default function GlobalError({ error, retry, reset }: GlobalErrorProps) {
  const locale = useSyncExternalStore(subscribeNoop, getStoredLocale, getServerLocale);
  const isIt = locale === 'it';

  useEffect(() => {
    console.error('GrindHub Root Global Error Boundary caught:', error);
  }, [error]);

  const handleRecover = () => {
    if (typeof retry === 'function') {
      retry();
    } else {
      reset();
    }
  };

  return (
    <html lang={locale}>
      <head>
        <title>{isIt ? 'GrindHub — Ripristino di Sistema' : 'GrindHub — System Recovery'}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body
        style={{
          margin: 0,
          padding: 0,
          background: '#0a0e17',
          color: '#f0f4f8',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Open Sans", "Helvetica Neue", sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
        }}
      >
        <div
          style={{
            background: '#121824',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '16px',
            padding: '40px 32px',
            maxWidth: '480px',
            width: '90%',
            textAlign: 'center',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.7)',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
              color: '#ef4444',
              fontSize: '28px',
            }}
          >
            ♠
          </div>

          <h1
            style={{
              fontSize: '20px',
              fontWeight: 800,
              color: '#ffffff',
              marginBottom: '10px',
            }}
          >
            {isIt ? 'Interruzione Critica di Sistema' : 'Critical System Interruption'}
          </h1>

          <p
            style={{
              fontSize: '14px',
              color: '#94a3b8',
              lineHeight: 1.6,
              marginBottom: '24px',
            }}
          >
            {isIt
              ? 'GrindHub ha riscontrato un errore nel layout principale. I tuoi dati sul database restano intatti e al sicuro.'
              : 'GrindHub encountered a root-level layout error. Your database records remain intact and secure.'}
          </p>

          <button
            type="button"
            onClick={handleRecover}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '10px 24px',
              borderRadius: '8px',
              background: '#00d2ff',
              color: '#0a0e17',
              fontSize: '14px',
              fontWeight: 700,
              border: 'none',
              cursor: 'pointer',
              transition: 'opacity 0.2s',
            }}
          >
            {isIt ? 'Ricarica Applicazione' : 'Reload Application'}
          </button>
        </div>
      </body>
    </html>
  );
}

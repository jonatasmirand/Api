'use client';

import React, { useEffect, useRef } from 'react';

const PLUGGY_CONNECT_SCRIPT_URL =
  process.env.NEXT_PUBLIC_PLUGGY_CONNECT_SCRIPT_URL ||
  'https://cdn.pluggy.ai/pluggy-connect/v2.7.0/pluggy-connect.js';

interface PluggyItemPayload {
  item?: {
    id?: string;
  };
  id?: string;
}

interface PluggyConnectInstance {
  init: () => void;
  destroy?: () => void;
}

interface PluggyConnectConstructor {
  new (options: {
    connectToken: string;
    updateItem?: string;
    includeSandbox?: boolean;
    onSuccess?: (itemData: PluggyItemPayload) => void;
    onError?: (error: { message?: string; code?: string }) => void;
    onClose?: () => void;
  }): PluggyConnectInstance;
}

declare global {
  interface Window {
    PluggyConnect?: PluggyConnectConstructor;
  }
}

let scriptLoadPromise: Promise<void> | null = null;

function loadPluggyConnectScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Pluggy Connect requer ambiente de navegador.'));
  }

  if (window.PluggyConnect) {
    return Promise.resolve();
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PLUGGY_CONNECT_SCRIPT_URL}"]`
    );

    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Não foi possível carregar o script oficial do Pluggy Connect.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PLUGGY_CONNECT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Não foi possível carregar o script oficial do Pluggy Connect.'));
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

export interface PluggyConnectWidgetProps {
  open: boolean;
  connectToken: string | null;
  updateItemId?: string | null;
  includeSandbox?: boolean;
  onSuccess: (externalItemId: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

/**
 * Wrapper Client Component para o widget oficial Pluggy Connect via CDN,
 * sem conflitos com React 19 / Next.js 16 SSR.
 */
export const PluggyConnectWidget: React.FC<PluggyConnectWidgetProps> = ({
  open,
  connectToken,
  updateItemId,
  includeSandbox = process.env.NODE_ENV !== 'production',
  onSuccess,
  onError,
  onClose,
}) => {
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
    onCloseRef.current = onClose;
  }, [onSuccess, onError, onClose]);

  useEffect(() => {
    if (!open || !connectToken) return;

    let cancelled = false;
    let instance: PluggyConnectInstance | null = null;

    loadPluggyConnectScript()
      .then(() => {
        if (cancelled) return;
        const PluggyConnectCtor = window.PluggyConnect;
        if (!PluggyConnectCtor) {
          onErrorRef.current('Widget Pluggy Connect indisponível no navegador.');
          return;
        }

        instance = new PluggyConnectCtor({
          connectToken,
          ...(updateItemId ? { updateItem: updateItemId } : {}),
          includeSandbox,
          onSuccess: (payload) => {
            const itemId = payload?.item?.id || payload?.id;
            if (itemId) {
              onSuccessRef.current(String(itemId));
            } else {
              onErrorRef.current(
                'Conexão concluída, mas não foi possível identificar o item retornado pela Pluggy.'
              );
            }
          },
          onError: (err) => {
            onErrorRef.current(
              err?.message || 'Ocorreu um erro durante a autenticação no Pluggy Connect.'
            );
          },
          onClose: () => {
            onCloseRef.current();
          },
        });

        instance.init();
      })
      .catch((err) => {
        if (cancelled) return;
        onErrorRef.current(
          err instanceof Error
            ? err.message
            : 'Falha ao inicializar o widget Pluggy Connect.'
        );
      });

    return () => {
      cancelled = true;
      try {
        instance?.destroy?.();
      } catch {
        // Ignora erro de teardown do widget
      }
    };
  }, [open, connectToken, updateItemId, includeSandbox]);

  return null;
};

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { FinancialAccountContext } from '@/types';

const STORAGE_KEY = 'fingestao_financial_context';

interface FinancialContextValue {
  context: FinancialAccountContext;
  setContext: (nextContext: FinancialAccountContext) => void;
  contextLabel: string;
  isHydrated: boolean;
}

const FinancialContextReact = createContext<FinancialContextValue | undefined>(undefined);

export function FinancialContextProvider({ children }: { children: React.ReactNode }) {
  const [context, setContextState] = useState<FinancialAccountContext>('personal');
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'personal' || stored === 'business') {
        queueMicrotask(() => setContextState(stored));
      }
    } catch {
      // Ignora indisponibilidade de storage
    } finally {
      queueMicrotask(() => setIsHydrated(true));
    }
  }, []);

  const setContext = useCallback((nextContext: FinancialAccountContext) => {
    setContextState(nextContext);
    try {
      localStorage.setItem(STORAGE_KEY, nextContext);
    } catch {
      // Ignora erro de persistência
    }
  }, []);

  const value = useMemo<FinancialContextValue>(
    () => ({
      context,
      setContext,
      contextLabel: context === 'personal' ? 'Pessoal' : 'Empresarial',
      isHydrated,
    }),
    [context, setContext, isHydrated]
  );

  return (
    <FinancialContextReact.Provider value={value}>
      {children}
    </FinancialContextReact.Provider>
  );
}

export function useFinancialContext(): FinancialContextValue {
  const ctx = useContext(FinancialContextReact);
  if (!ctx) {
    throw new Error('useFinancialContext deve ser utilizado dentro de um FinancialContextProvider');
  }
  return ctx;
}

export function useOptionalFinancialContext(): FinancialContextValue | undefined {
  return useContext(FinancialContextReact);
}

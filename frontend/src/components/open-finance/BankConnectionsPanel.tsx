'use client';

import React from 'react';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/feedback/Skeleton';
import { BankConnection } from '@/types';
import { ConnectionStatusBadge } from './ConnectionStatusBadge';

export interface BankConnectionsPanelProps {
  connections: BankConnection[];
  isLoading: boolean;
  syncingId: number | null;
  contextLabel: string;
  onConnectNew: () => void;
  onSync: (connection: BankConnection) => void;
  onReconnect: (connection: BankConnection) => void;
  onDisconnect: (connection: BankConnection) => void;
}

function formatDateTime(dateString?: string | null): string {
  if (!dateString) return 'Nunca sincronizada';
  return new Date(dateString).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BankConnectionsPanel: React.FC<BankConnectionsPanelProps> = ({
  connections,
  isLoading,
  syncingId,
  contextLabel,
  onConnectNew,
  onSync,
  onReconnect,
  onDisconnect,
}) => {
  if (!isLoading && connections.length === 0) {
    return null;
  }

  return (
    <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#202522]">
              Instituições Conectadas (Open Finance)
            </h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#E8F5EC] text-[#1F6B43]">
              {contextLabel}
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">
            Gerencie suas conexões bancárias via Pluggy, sincronize saldos ou desconecte instituições.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={onConnectNew}
          className="border-[#E3E9E4] self-start sm:self-auto"
        >
          + Conectar outra instituição
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Skeleton width="100%" height="76px" variant="rectangular" />
          <Skeleton width="100%" height="76px" variant="rectangular" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {connections.map((conn) => {
            const isSyncing = syncingId === conn.id || conn.status === 'syncing';
            const needsReconnect =
              conn.status === 'reconnection_required' ||
              conn.status === 'consent_revoked' ||
              conn.status === 'action_required';

            return (
              <div
                key={conn.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-[#E3E9E4] bg-[#F6F9F6]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#E3E9E4] flex items-center justify-center shrink-0 overflow-hidden">
                    {conn.institution_logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={conn.institution_logo_url}
                        alt={conn.institution_name}
                        className="w-7 h-7 object-contain"
                      />
                    ) : (
                      <svg
                        className="w-5 h-5 text-[#2E9658]"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75Z"
                        />
                      </svg>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-[#202522] truncate">
                        {conn.institution_name}
                      </p>
                      <ConnectionStatusBadge status={conn.status} />
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      {conn.accounts_count ?? 0}{' '}
                      {(conn.accounts_count ?? 0) === 1 ? 'conta importada' : 'contas importadas'} •{' '}
                      Última sync: {formatDateTime(conn.last_synced_at)}
                    </p>
                    {conn.last_error_message && (
                      <p className="text-[11px] text-amber-700 mt-0.5 truncate" title={conn.last_error_message}>
                        {conn.last_error_message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  {needsReconnect ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onReconnect(conn)}
                      className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                    >
                      Reconectar
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={isSyncing}
                      disabled={isSyncing}
                      onClick={() => onSync(conn)}
                      className="border-[#E3E9E4]"
                    >
                      Sincronizar
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDisconnect(conn)}
                    disabled={isSyncing}
                    className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                    title="Desconectar instituição"
                    aria-label={`Desconectar ${conn.institution_name}`}
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.8}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M13.181 8.68a4.503 4.503 0 0 1 1.903 6.405m-9.768-2.782L3.56 14.06a4.5 4.5 0 0 0 6.364 6.365l3.129-3.129m5.614-5.615 1.757-1.757a4.5 4.5 0 0 0-6.364-6.365l-4.5 4.5c-.258.26-.479.541-.661.84m1.903 6.405a4.495 4.495 0 0 1-1.242-.88 4.483 4.483 0 0 1-1.062-1.683m6.587 2.345 5.907 5.907m-5.907-5.907L8.898 8.898M2.991 2.99 8.898 8.9"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};

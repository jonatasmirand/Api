'use client';

import React from 'react';
import { Badge } from '@/components/data-display/Badge';
import { BankConnectionStatus } from '@/types';

const STATUS_META: Record<
  BankConnectionStatus,
  { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'default' }
> = {
  connected: { label: 'Conectada', variant: 'success' },
  syncing: { label: 'Sincronizando', variant: 'info' },
  connecting: { label: 'Conectando', variant: 'info' },
  action_required: { label: 'Ação necessária', variant: 'warning' },
  reconnection_required: { label: 'Reconectar', variant: 'warning' },
  consent_revoked: { label: 'Consentimento revogado', variant: 'error' },
  error_temporary: { label: 'Instabilidade temporária', variant: 'warning' },
  disconnected: { label: 'Desconectada', variant: 'default' },
};

export interface ConnectionStatusBadgeProps {
  status: BankConnectionStatus;
}

export const ConnectionStatusBadge: React.FC<ConnectionStatusBadgeProps> = ({ status }) => {
  const meta = STATUS_META[status] || { label: status, variant: 'default' as const };
  return (
    <Badge variant={meta.variant} size="sm">
      {meta.label}
    </Badge>
  );
};

import React from 'react';
import { getQuickLoginProfiles } from '@/src/backend/modules/auth/quick-login.config';
import { LoginClient } from './LoginClient';
import { QuickLoginPanel } from './QuickLoginPanel';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const quickLoginProfiles = getQuickLoginProfiles();

  return (
    <LoginClient
      quickLoginSlot={
        quickLoginProfiles.length > 0 ? (
          <QuickLoginPanel profiles={quickLoginProfiles} />
        ) : null
      }
    />
  );
}

'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import type { QuickLoginProfileOption } from '@/src/backend/modules/auth/quick-login.config';
import type { AuthResponseDto, UserRole } from '@/src/backend/modules/auth/auth.types';
import { UserCheck, Shield, Wrench, Loader2 } from 'lucide-react';

interface QuickLoginPanelProps {
  profiles: QuickLoginProfileOption[];
}

function getProfileIcon(roleId: UserRole) {
  switch (roleId) {
    case 'ADMINISTRATEUR':
      return <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />;
    case 'GESTIONNAIRE':
      return <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />;
    default:
      return <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
}

export function QuickLoginPanel({ profiles }: QuickLoginPanelProps) {
  const router = useRouter();
  const toast = useToast();
  const [loadingRole, setLoadingRole] = useState<UserRole | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (profiles.length === 0) {
    return null;
  }

  const handleQuickLogin = async (roleId: UserRole) => {
    setErrorMessage(null);
    setLoadingRole(roleId);

    try {
      const res = await apiClient.post<AuthResponseDto>('/api/auth/quick-login', {
        role_id: roleId,
      });

      if (res.success && res.data?.user) {
        const { user, token } = res.data;
        if (token) {
          apiClient.setToken(token);
        }
        const resolvedRole = user.roleId || user.role;

        toast.success(
          'Connexion rapide réussie',
          `Bienvenue sur votre espace ${
            resolvedRole === 'ADMINISTRATEUR'
              ? 'administrateur'
              : resolvedRole === 'GESTIONNAIRE'
                ? 'gestionnaire'
                : 'citoyen'
          } PubliLoc.`,
        );

        if (resolvedRole === 'GESTIONNAIRE') {
          router.push('/gestionnaire');
        } else if (resolvedRole === 'ADMINISTRATEUR') {
          router.push('/admin');
        } else {
          router.push('/mon-compte');
        }
      } else {
        const msg =
          res.error?.message ||
          "Ce compte de démonstration n'est pas encore présent en base. Exécutez 'npm run seed:demo' sur le serveur.";
        setErrorMessage(msg);
        toast.warning('Connexion rapide indisponible', msg);
      }
    } catch {
      const msg =
        "Erreur de connexion rapide. Vérifiez que les comptes de démonstration sont initialisés ('npm run seed:demo').";
      setErrorMessage(msg);
      toast.warning('Erreur réseau', msg);
    } finally {
      setLoadingRole(null);
    }
  };

  return (
    <section
      aria-label="Connexion rapide hors production"
      data-testid="quick-login-panel"
      className="p-4 bg-amber-50/70 rounded-2xl border border-amber-200/90 space-y-3"
    >
      <div className="text-center space-y-0.5">
        <span className="text-xxs font-bold text-amber-900 uppercase tracking-wider block">
          Accès rapide de test — Hors production (1 clic)
        </span>
        <p className="text-xxs text-amber-800/80">
          Connectez-vous directement sur chaque profil sans saisir d&apos;identifiants.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xxs text-red-700"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {profiles.map(profile => {
          const isCurrentLoading = loadingRole === profile.role_id;
          return (
            <button
              key={profile.role_id}
              type="button"
              disabled={loadingRole !== null}
              data-testid={`quick-login-${profile.role_id.toLowerCase()}`}
              onClick={() => handleQuickLogin(profile.role_id)}
              className="p-2.5 bg-white border border-amber-200 rounded-xl text-left hover:border-[var(--theme-primary)] hover:shadow-xs transition-all disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
            >
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-xs">
                {isCurrentLoading ? (
                  <Loader2
                    className="w-4 h-4 animate-spin text-[var(--theme-primary)] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="text-[var(--theme-primary)]">
                    {getProfileIcon(profile.role_id)}
                  </span>
                )}
                <span className="truncate">{profile.label}</span>
              </div>
              <p className="mt-1 text-xxs text-slate-500 leading-snug">{profile.description}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}

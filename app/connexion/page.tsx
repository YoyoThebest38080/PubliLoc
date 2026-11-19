'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { Lock, Mail, ArrowRight, Landmark, AlertCircle, ShieldCheck, KeyRound, ArrowLeft } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // État du second facteur d'authentification (MFA / TOTP)
  const [mfaChallenge, setMfaChallenge] = useState<{ ticket: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      const msg = 'Veuillez renseigner votre adresse courriel et votre mot de passe.';
      setLoginError(msg);
      toast.error('Champs requis', msg);
      return;
    }

    setIsLoading(true);

    try {
      const res = await apiClient.post<any>('/api/auth/login', {
        email: trimmedEmail,
        password,
      });

      // 1. Détection du défi second facteur (MFA actif sur compte GESTIONNAIRE / ADMINISTRATEUR)
      if (res.success && res.data?.mfaRequired && res.data?.mfaTicket) {
        setMfaChallenge({ ticket: res.data.mfaTicket });
        toast.info(
          'Second facteur requis',
          'Veuillez renseigner votre code TOTP ou un code de secours.'
        );
        return;
      }

      if (res.success && res.data?.user) {
        const user = res.data.user;
        const token = res.data.token;
        if (token) {
          apiClient.setToken(token);
        }
        const role = user.roleId || user.role;

        toast.success(
          'Connexion réussie',
          `Bienvenue sur votre espace ${
            role === 'ADMINISTRATEUR'
              ? 'administrateur'
              : role === 'GESTIONNAIRE'
                ? 'gestionnaire'
                : 'citoyen'
          } PubliLoc.`
        );

        if (role === 'GESTIONNAIRE') {
          router.push('/gestionnaire');
        } else if (role === 'ADMINISTRATEUR') {
          router.push('/admin');
        } else {
          router.push('/mon-compte');
        }
      } else {
        const errorMsg =
          res.error?.message ||
          'Identifiants invalides ou compte introuvable. Veuillez vérifier votre saisie.';
        setLoginError(errorMsg);
        toast.error('Échec de connexion', errorMsg);
      }
    } catch {
      const netError = 'Erreur de communication avec le serveur d’authentification.';
      setLoginError(netError);
      toast.error('Erreur réseau', netError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setLoginError(null);

    const cleanCode = mfaCode.trim();
    if (!cleanCode) {
      const msg = 'Veuillez saisir le code à 6 chiffres ou un code de secours.';
      setLoginError(msg);
      toast.error('Code requis', msg);
      return;
    }

    setIsLoading(true);

    try {
      const res = await apiClient.post<any>('/api/auth/login/mfa', {
        mfaTicket: mfaChallenge.ticket,
        code: cleanCode,
      });

      if (res.success && res.data?.user) {
        const user = res.data.user;
        const token = res.data.token;
        if (token) {
          apiClient.setToken(token);
        }
        const role = user.roleId || user.role;

        toast.success(
          'Authentification à deux facteurs validée',
          `Bienvenue sur votre espace sécurisé ${
            role === 'ADMINISTRATEUR' ? 'administrateur' : 'gestionnaire'
          } PubliLoc.`
        );

        if (role === 'GESTIONNAIRE') {
          router.push('/gestionnaire');
        } else if (role === 'ADMINISTRATEUR') {
          router.push('/admin');
        } else {
          router.push('/mon-compte');
        }
      } else {
        const errorMsg =
          res.error?.message ||
          'Code de vérification invalide ou expiré. Veuillez vérifier votre saisie ou utiliser un code de secours.';
        setLoginError(errorMsg);
        toast.error('Code MFA erroné', errorMsg);
      }
    } catch {
      const netError = 'Erreur de communication lors de la vérification du second facteur.';
      setLoginError(netError);
      toast.error('Erreur réseau', netError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemoQuickLogin = async (role: 'citoyen' | 'gestionnaire' | 'admin') => {
    setLoginError(null);
    const demoEmails = {
      citoyen: 'camille.vial@gmail.com',
      gestionnaire: 'agent.fetes@mairie-ida.fr',
      admin: 'admin.dsi@mairie-ida.fr',
    };

    const targetEmail = demoEmails[role];
    const demoPassword = 'Demo2026!PubliLoc';
    setEmail(targetEmail);
    setPassword(demoPassword);

    setIsLoading(true);
    try {
      const res = await apiClient.post<any>('/api/auth/login', {
        email: targetEmail,
        password: demoPassword,
      });

      if (res.success && res.data?.user) {
        const user = res.data.user;
        const token = res.data.token;
        if (token) {
          apiClient.setToken(token);
        }
        const userRole = user.roleId || user.role;

        toast.success(
          'Connexion réussie',
          `Bienvenue sur votre espace ${
            userRole === 'ADMINISTRATEUR'
              ? 'administrateur'
              : userRole === 'GESTIONNAIRE'
                ? 'gestionnaire'
                : 'citoyen'
          } PubliLoc.`
        );

        if (userRole === 'GESTIONNAIRE') {
          router.push('/gestionnaire');
        } else if (userRole === 'ADMINISTRATEUR') {
          router.push('/admin');
        } else {
          router.push('/mon-compte');
        }
      } else {
        const errorMsg =
          "Ce compte de démonstration n'est pas encore présent en base. Exécutez 'npm run seed:demo' sur le serveur.";
        setLoginError(errorMsg);
        toast.warning('Compte non initialisé', errorMsg);
      }
    } catch {
      const errorMsg =
        "Erreur de connexion. Si le compte n'a pas encore été injecté, exécutez 'npm run seed:demo'.";
      setLoginError(errorMsg);
      toast.warning('Compte non initialisé', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Espace Usager & Authentification', href: '/connexion', isCurrent: true },
      ]}
      containerClassName="max-w-xl mx-auto px-4 py-12"
    >
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center mx-auto shadow-2xs">
            <Landmark className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Connexion à votre espace PubliLoc
          </h1>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Accédez à vos réservations, justificatifs de résidence et conventions de mise à disposition.
          </p>
        </div>

        {/* Vue 1 : Saisie du second facteur MFA */}
        {mfaChallenge ? (
          <Card className="border-[var(--theme-primary)]/30 shadow-md">
            <CardHeader className="text-center pb-2">
              <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center mx-auto mb-2 shadow-2xs">
                <ShieldCheck className="w-6 h-6" aria-hidden="true" />
              </div>
              <CardTitle className="text-lg">Double Authentification (MFA / TOTP)</CardTitle>
              <CardDescription>
                Un second facteur de sécurité est actif sur votre compte agent. Veuillez saisir le code à 6 chiffres affiché sur votre application d&apos;authentification ou un code de secours à usage unique.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6 pt-2 space-y-4">
              {loginError && (
                <div
                  className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700"
                  role="alert"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <Input
                  label="Code d'authentification ou code de secours"
                  type="text"
                  isRequired
                  autoFocus
                  placeholder="Ex : 123456 ou ABCD-1234"
                  leftIcon={<KeyRound className="w-4 h-4" aria-hidden="true" />}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  helperText="Code TOTP à 6 chiffres ou code d'urgence alphanumérique à 8 caractères."
                />

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full sm:w-1/3"
                    onClick={() => {
                      setMfaChallenge(null);
                      setMfaCode('');
                      setLoginError(null);
                    }}
                    leftIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
                  >
                    Retour
                  </Button>
                  <Button
                    type="submit"
                    className="w-full sm:w-2/3"
                    isLoading={isLoading}
                    rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  >
                    Valider la connexion
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* FranceConnect Republican Card */}
            <Card className="border-blue-200 bg-blue-50/40">
              <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg bg-blue-700 text-white font-black flex items-center justify-center text-xs tracking-tighter shrink-0"
                    aria-hidden="true"
                  >
                    FC
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-bold text-slate-900 leading-tight">
                      S&apos;identifier avec FranceConnect
                    </p>
                    <p className="text-xxs text-slate-500">
                      Le service de l&apos;État pour vous connecter facilement
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDemoQuickLogin('citoyen')}
                  className="bg-blue-700 text-white border-blue-700 hover:bg-blue-800 hover:text-white shrink-0"
                >
                  FranceConnect
                </Button>
              </CardContent>
            </Card>

            {/* Standard Credentials Form */}
            <Card>
              <CardHeader>
                <CardTitle>Identifiant communal</CardTitle>
                <CardDescription>
                  Connectez-vous avec votre adresse courriel et votre mot de passe.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                {loginError && (
                  <div
                    className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700"
                    role="alert"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                )}
                <form onSubmit={handleLogin} className="space-y-4">
                  <Input
                    label="Adresse courriel"
                    type="email"
                    isRequired
                    leftIcon={<Mail className="w-4 h-4" aria-hidden="true" />}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />

                  <Input
                    label="Mot de passe"
                    type="password"
                    isRequired
                    leftIcon={<Lock className="w-4 h-4" aria-hidden="true" />}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />

                  <div className="flex items-center justify-between text-xs pt-1">
                    <label
                      htmlFor="remember-me"
                      className="flex items-center gap-2 cursor-pointer select-none text-slate-600"
                    >
                      <input
                        id="remember-me"
                        type="checkbox"
                        defaultChecked
                        className="rounded border-slate-300 focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] focus-visible:outline-hidden"
                      />
                      <span>Se souvenir de moi</span>
                    </label>

                    <a
                      href="#oublie"
                      onClick={(e) => {
                        e.preventDefault();
                        toast.info('Lien de réinitialisation', 'Un courriel d’aide a été simulé.');
                      }}
                      className="text-[var(--theme-primary)] hover:underline font-semibold"
                    >
                      Mot de passe oublié ?
                    </a>
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    isLoading={isLoading}
                    rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  >
                    Se connecter à mon compte
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Demo Fast Access Buttons for easy review */}
            <div className="p-4 bg-slate-100 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider block text-center">
                Accès rapide de démonstration (1 clic)
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoQuickLogin('citoyen')}
                  className="p-2 bg-white border border-slate-200 rounded-lg text-xxs font-semibold text-slate-700 hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
                >
                  Usager Résident
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoQuickLogin('gestionnaire')}
                  className="p-2 bg-white border border-slate-200 rounded-lg text-xxs font-semibold text-slate-700 hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
                >
                  Gestionnaire Mairie
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoQuickLogin('admin')}
                  className="p-2 bg-white border border-slate-200 rounded-lg text-xxs font-semibold text-slate-700 hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
                >
                  Administrateur
                </button>
              </div>
            </div>

            {/* Register link */}
            <p className="text-center text-xs text-slate-500">
              Vous n&apos;avez pas encore de compte communal ?{' '}
              <Link
                href="/inscription"
                className="font-bold text-[var(--theme-primary)] hover:underline"
              >
                Créer un compte en 2 minutes
              </Link>
            </p>
          </>
        )}
      </div>
    </PublicLayout>
  );
}

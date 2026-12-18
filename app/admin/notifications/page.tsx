'use client';

import React, { useState, useEffect, useId } from 'react';
import Link from 'next/link';
import {
  Bell,
  Mail,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Save,
  RefreshCw,
  Sliders,
  Server,
  Terminal,
  CalendarCheck,
  Lock,
} from 'lucide-react';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { apiClient } from '@/src/frontend/services/api-client';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Textarea } from '@/src/ui/components/Textarea';
import { Alert } from '@/src/ui/components/Alert';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/src/ui/components/Card';
import { StatusBadge } from '@/src/ui/components/StatusBadge';

interface NotificationConfigResponse {
  provider: string;
  supportedProviders: string[];
  configuration?: Record<string, unknown>;
  notificationConfig?: Record<string, unknown>;
  updatedAt: string;
}

export default function AdminNotificationsPage() {
  const providerSelectId = useId();
  const testToId = useId();
  const testSubjectId = useId();
  const testTextId = useId();

  // Identifiants uniques pour les champs SMTP dédiés
  const smtpHostId = useId();
  const smtpPortId = useId();
  const smtpSecureId = useId();
  const smtpUserId = useId();
  const smtpPasswordId = useId();
  const smtpFromId = useId();

  // Authentification & droits
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);

  // Configuration de notification
  const [configData, setConfigData] = useState<NotificationConfigResponse | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<string>('log');

  // Champs de paramétrage SMTP dédiés
  const [smtpHost, setSmtpHost] = useState<string>('');
  const [smtpPort, setSmtpPort] = useState<string>('587');
  const [smtpSecure, setSmtpSecure] = useState<boolean>(false);
  const [smtpUser, setSmtpUser] = useState<string>('');
  const [smtpPassword, setSmtpPassword] = useState<string>('');
  const [smtpFrom, setSmtpFrom] = useState<string>('');
  const [hasStoredPassword, setHasStoredPassword] = useState<boolean>(false);

  // Formulaire de test
  const [testTo, setTestTo] = useState<string>('');
  const [testSubject, setTestSubject] = useState<string>(
    '[PubliLoc] Test de notification administrative',
  );
  const [testText, setTestText] = useState<string>(
    "Ceci est un courriel de test généré depuis la console d'administration de PubliLoc.",
  );

  // États d'interaction
  const [isLoadingConfig, setIsLoadingConfig] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    messageId?: string;
    timestamp?: string;
    provider?: string;
    error?: string;
  } | null>(null);

  // Fonction utilitaire pour alimenter les états à partir de la réponse API
  const applyConfigToState = (data: NotificationConfigResponse) => {
    setConfigData(data);
    setSelectedProvider(data.provider || 'log');
    const cfg = (data.configuration || data.notificationConfig || {}) as Record<string, unknown>;
    setSmtpHost(typeof cfg.host === 'string' ? cfg.host : '');
    setSmtpPort(
      cfg.port !== undefined && cfg.port !== null && cfg.port !== ''
        ? String(cfg.port)
        : cfg.secure === true || String(cfg.secure) === 'true'
          ? '465'
          : '587',
    );
    setSmtpSecure(cfg.secure === true || String(cfg.secure) === 'true');
    setSmtpUser(
      typeof cfg.user === 'string'
        ? cfg.user
        : typeof cfg.username === 'string'
          ? cfg.username
          : '',
    );
    // Le mot de passe n'est jamais réaffiché après enregistrement (reste vide)
    setSmtpPassword('');
    setHasStoredPassword(Boolean(cfg.hasPassword));
    setSmtpFrom(typeof cfg.from === 'string' ? cfg.from : '');
  };

  // 1. Chargement authentification et configuration initiale
  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (!isMounted) return;
        if (res.success && res.data) {
          const u = res.data?.user || (res.data?.id ? res.data : null);
          const role = u?.roleId || u?.role || null;
          setCurrentUser(u);
          if (u?.email) {
            setTestTo(prev => prev || u.email);
          }

          if (role === 'ADMINISTRATEUR') {
            apiClient
              .get<NotificationConfigResponse>('/api/notification-config')
              .then(cRes => {
                if (!isMounted) return;
                if (cRes.success && cRes.data) {
                  applyConfigToState(cRes.data);
                }
              })
              .catch(() => {
                // Erreur ignorée en initialisation
              })
              .finally(() => {
                if (isMounted) setIsLoadingConfig(false);
              });
          } else {
            setIsLoadingConfig(false);
          }
        } else {
          setCurrentUser(null);
          setIsLoadingConfig(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setCurrentUser(null);
          setIsLoadingConfig(false);
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingAuth(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Rechargement manuel de la configuration (bouton Actualiser)
  const fetchConfig = async () => {
    setIsLoadingConfig(true);
    setStatusMessage(null);
    try {
      const res = await apiClient.get<NotificationConfigResponse>('/api/notification-config');
      if (res.success && res.data) {
        applyConfigToState(res.data);
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error?.message || 'Impossible de charger la configuration des notifications.',
        });
      }
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors du chargement de la configuration.',
      });
    } finally {
      setIsLoadingConfig(false);
    }
  };

  // 3. Sauvegarde de la configuration (fournisseur + paramètres dédiés)
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setStatusMessage(null);

    try {
      let configurationPayload: Record<string, unknown> | undefined = undefined;

      if (selectedProvider === 'smtp') {
        const parsedPort = parseInt(smtpPort, 10);
        configurationPayload = {
          host: smtpHost.trim(),
          port: isNaN(parsedPort) ? (smtpSecure ? 465 : 587) : parsedPort,
          secure: smtpSecure,
          user: smtpUser.trim(),
          from: smtpFrom.trim() || 'PubliLoc <ne-pas-repondre@publiloc.fr>',
        };

        // Si l'administrateur a renseigné un mot de passe, on l'inclut pour mise à jour
        if (smtpPassword.trim()) {
          configurationPayload.password = smtpPassword.trim();
        }
      }

      const res = await apiClient.patch<NotificationConfigResponse>('/api/notification-config', {
        provider: selectedProvider,
        configuration: configurationPayload,
      });

      if (res.success && res.data) {
        applyConfigToState(res.data);
        if (smtpPassword.trim()) {
          setHasStoredPassword(true);
        }
        setStatusMessage({
          type: 'success',
          text: 'Configuration des notifications enregistrée avec succès.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error?.message || 'Erreur lors de la mise à jour de la configuration.',
        });
      }
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur de communication avec le serveur.',
      });
    } finally {
      setIsSavingConfig(false);
    }
  };

  // 4. Envoi d'une notification de test
  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingTest(true);
    setTestResult(null);

    try {
      const res = await apiClient.post<any>('/api/notification-config/test', {
        to: testTo.trim() || undefined,
        subject: testSubject.trim() || undefined,
        text: testText.trim() || undefined,
      });

      if (res.success && res.data) {
        setTestResult(res.data);
      } else {
        setTestResult({
          success: false,
          error: res.error?.message || 'Échec lors de l’envoi du test.',
        });
      }
    } catch (err: unknown) {
      setTestResult({
        success: false,
        error: err instanceof Error ? err.message : 'Erreur réseau lors du test.',
      });
    } finally {
      setIsSendingTest(false);
    }
  };

  // Vue de chargement de l'authentification
  if (isLoadingAuth) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[var(--theme-primary)] mx-auto" />
            <p className="text-sm text-slate-500 font-medium">
              Vérification des droits d&apos;accès...
            </p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  // Vue de repli : accès non autorisé
  const userRole = currentUser?.roleId || currentUser?.role;
  if (!currentUser || userRole !== 'ADMINISTRATEUR') {
    return (
      <AdminLayout>
        <div className="max-w-2xl mx-auto mt-12">
          <Card className="border-rose-200 bg-rose-50/50 shadow-sm" id="card-access-denied">
            <CardHeader className="text-center pb-2">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <CardTitle className="text-xl text-rose-950 font-bold">
                Accès Strictement Réservé
              </CardTitle>
              <CardDescription className="text-rose-700 mt-1">
                La configuration du service de notifications est exclusivement réservée aux
                administrateurs généraux de la commune.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-center pt-2 pb-6">
              <p className="text-xs text-slate-600 mb-6">
                Votre profil actuel ({userRole || 'Non authentifié'}) ne dispose pas des privilèges
                nécessaires pour consulter ou modifier les passerelles d&apos;envoi de courriels.
              </p>
              <div className="flex justify-center gap-3">
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-sm"
                >
                  Retour au tableau de bord
                </Link>
                <Link
                  href="/auth/connexion"
                  className="inline-flex items-center justify-center px-4 py-2 bg-[var(--theme-primary)] text-white text-xs font-semibold rounded-lg hover:opacity-90 transition-opacity shadow-sm"
                >
                  Changer de compte
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-5xl mx-auto pb-12">
        {/* En-tête de page */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xxs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                <Shield className="w-3 h-3" />
                Administration Système
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
              <Bell className="w-6 h-6 text-[var(--theme-primary)]" />
              <span>Passerelle de Notifications &amp; Courriels</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Pilotage à chaud du fournisseur d&apos;envoi sans redéploiement applicatif.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              id="btn-refresh-notif-config"
              aria-label="Actualiser la configuration des notifications"
              variant="outline"
              size="sm"
              onClick={fetchConfig}
              disabled={isLoadingConfig || isSavingConfig}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 mr-1.5 ${isLoadingConfig ? 'animate-spin' : ''}`}
              />
              Actualiser
            </Button>
            <Link
              href="/admin"
              className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Settings className="w-3.5 h-3.5 mr-1.5" />
              Retour Administration
            </Link>
          </div>
        </div>

        {/* Message de notification d'état */}
        {statusMessage && (
          <div id="notif-status-banner">
            <Alert variant={statusMessage.type === 'error' ? 'error' : 'success'}>
              <p className="text-xs font-medium">{statusMessage.text}</p>
            </Alert>
          </div>
        )}

        {/* Section 1 : Statut du service et sélecteur de fournisseur */}
        <Card id="card-notification-provider">
          <CardHeader className="bg-slate-50 border-b border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-slate-900">
                  <Mail className="w-5 h-5 text-[var(--theme-primary)]" />
                  <span>Fournisseur d&apos;Envoi Actif</span>
                </CardTitle>
                <CardDescription>
                  Sélectionnez le fournisseur responsable de la transmission des courriels
                  (confirmations de réservation, conventions, rappels).
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">Fournisseur actuel :</span>
                <StatusBadge
                  status={selectedProvider === 'log' ? 'secondary' : 'success'}
                  label={selectedProvider.toUpperCase()}
                />
              </div>
            </div>
          </CardHeader>
          <form onSubmit={handleSaveConfig}>
            <CardContent className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label
                    htmlFor={providerSelectId}
                    className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2"
                  >
                    Fournisseur d&apos;envoi
                  </label>
                  <select
                    id={providerSelectId}
                    value={selectedProvider}
                    onChange={e => setSelectedProvider(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--theme-primary)] focus:border-transparent bg-white font-medium"
                    disabled={isLoadingConfig || isSavingConfig}
                  >
                    <option value="log">
                      Journal applicatif / Log (Mode Développement / Démo / Test)
                    </option>
                    <option value="smtp">Serveur SMTP Réel (Envoi effectif de courriels)</option>
                  </select>
                  <p className="text-xxs text-slate-500 mt-2">
                    {selectedProvider === 'smtp'
                      ? 'Le mode SMTP achemine les courriels vers un serveur de messagerie externe pour distribution réelle aux destinataires.'
                      : 'Le mode log consigne les messages dans les journaux système structurés sans faire appel à un serveur SMTP externe. Idéal pour les déploiements cloud sandboxed.'}
                  </p>
                </div>

                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 flex flex-col justify-center">
                  <div className="flex items-start gap-3">
                    <Server className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">
                        Architecture Indépendante du Fournisseur
                      </h4>
                      <p className="text-xxs text-slate-600 mt-1 leading-relaxed">
                        L&apos;interface standard <code>INotificationSender</code> garantit une
                        portabilité totale sur tout environnement (serveur bare-metal, VM ou
                        conteneur cloud) sans dépendance propriétaire.
                      </p>
                      {configData?.updatedAt && (
                        <p className="text-xxs text-slate-400 mt-2">
                          Dernière mise à jour :{' '}
                          {new Date(configData.updatedAt).toLocaleString('fr-FR')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Champs de configuration dédiés au fournisseur SMTP */}
              {selectedProvider === 'smtp' && (
                <div
                  id="smtp-configuration-fields"
                  className="border-t border-slate-200 pt-6 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Server className="w-4 h-4 text-[var(--theme-primary)]" />
                        <span>Paramètres de Connexion SMTP</span>
                      </h3>
                      <p className="text-xxs text-slate-500 mt-0.5">
                        Renseignez les paramètres de liaison vers votre serveur de messagerie
                        sortant.
                      </p>
                    </div>
                    {hasStoredPassword && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xxs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 self-start sm:self-auto">
                        <Lock className="w-3 h-3" />
                        Mot de passe configuré
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      id={smtpHostId}
                      label="Hôte SMTP (Serveur)"
                      type="text"
                      value={smtpHost}
                      onChange={e => setSmtpHost(e.target.value)}
                      placeholder="smtp.votredomaine.fr ou mail.gandi.net"
                      helperText="Nom d'hôte ou adresse IP du serveur sortant"
                      isRequired
                      disabled={isLoadingConfig || isSavingConfig}
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        id={smtpPortId}
                        label="Port SMTP"
                        type="number"
                        value={smtpPort}
                        onChange={e => setSmtpPort(e.target.value)}
                        placeholder="587"
                        helperText="587 (STARTTLS) ou 465 (SSL/TLS)"
                        isRequired
                        disabled={isLoadingConfig || isSavingConfig}
                      />

                      <div className="w-full space-y-1.5">
                        <label
                          htmlFor={smtpSecureId}
                          className="block text-xs font-semibold text-slate-700 tracking-tight"
                        >
                          Sécurisation
                        </label>
                        <select
                          id={smtpSecureId}
                          value={smtpSecure ? 'true' : 'false'}
                          onChange={e => {
                            const secure = e.target.value === 'true';
                            setSmtpSecure(secure);
                            if (secure && smtpPort === '587') {
                              setSmtpPort('465');
                            } else if (!secure && smtpPort === '465') {
                              setSmtpPort('587');
                            }
                          }}
                          disabled={isLoadingConfig || isSavingConfig}
                          className="w-full h-10 px-3 text-sm rounded-lg bg-white border border-slate-300 focus:border-[var(--theme-primary)] focus:ring-1 focus:ring-[var(--theme-primary)] text-slate-900"
                        >
                          <option value="false">STARTTLS (Port 587 conseillé)</option>
                          <option value="true">SSL / TLS direct (Port 465)</option>
                        </select>
                        <p className="text-xs text-slate-500 mt-1">Chiffrement du flux</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      id={smtpUserId}
                      label="Identifiant / Compte SMTP"
                      type="text"
                      value={smtpUser}
                      onChange={e => setSmtpUser(e.target.value)}
                      placeholder="contact@commune.fr"
                      helperText="Nom d'utilisateur pour l'authentification SMTP (optionnel si relais ouvert)"
                      disabled={isLoadingConfig || isSavingConfig}
                    />

                    <Input
                      id={smtpPasswordId}
                      label="Mot de passe SMTP"
                      type="password"
                      value={smtpPassword}
                      onChange={e => setSmtpPassword(e.target.value)}
                      placeholder={
                        hasStoredPassword
                          ? '•••••••••••• (Inchangé si laissé vide)'
                          : 'Saisir le mot de passe'
                      }
                      helperText="Le mot de passe actuel ne sera pas modifié si ce champ est laissé vide."
                      disabled={isLoadingConfig || isSavingConfig}
                    />
                  </div>

                  <div>
                    <Input
                      id={smtpFromId}
                      label="Adresse d'expédition (From)"
                      type="text"
                      value={smtpFrom}
                      onChange={e => setSmtpFrom(e.target.value)}
                      placeholder="PubliLoc <ne-pas-repondre@commune.fr>"
                      helperText="Nom d'affichage et adresse email apparaissant comme expéditeur auprès des usagers"
                      isRequired
                      disabled={isLoadingConfig || isSavingConfig}
                    />
                  </div>
                </div>
              )}
            </CardContent>
            <CardFooter className="bg-slate-50 border-t border-slate-200 px-6 py-3 flex items-center justify-between">
              <span className="text-xxs text-slate-500 flex items-center gap-1">
                <Shield className="w-3 h-3 text-slate-400" />
                Sauvegarde auditée dans les journaux administratifs
              </span>
              <Button
                id="btn-save-notif-config"
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSavingConfig || isLoadingConfig}
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                {isSavingConfig ? 'Enregistrement...' : 'Enregistrer la configuration'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Section 2 : Test d'envoi en direct */}
        <Card id="card-notification-test">
          <CardHeader className="bg-slate-50 border-b border-slate-200">
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <Send className="w-5 h-5 text-[var(--theme-primary)]" />
              <span>Test d&apos;Envoi Immédiat</span>
            </CardTitle>
            <CardDescription>
              Vérifiez la chaîne de transmission sans créer de réservation. Le message sera traité
              par le fournisseur actif ({selectedProvider.toUpperCase()}).
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSendTest}>
            <CardContent className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={testToId}
                    className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                  >
                    Adresse destinataire
                  </label>
                  <Input
                    id={testToId}
                    type="email"
                    value={testTo}
                    onChange={e => setTestTo(e.target.value)}
                    placeholder="admin@commune.fr"
                    required
                    disabled={isSendingTest}
                  />
                </div>
                <div>
                  <label
                    htmlFor={testSubjectId}
                    className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                  >
                    Objet du courriel
                  </label>
                  <Input
                    id={testSubjectId}
                    type="text"
                    value={testSubject}
                    onChange={e => setTestSubject(e.target.value)}
                    placeholder="[PubliLoc] Test de notification"
                    required
                    disabled={isSendingTest}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={testTextId}
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Contenu texte brut du message
                </label>
                <Textarea
                  id={testTextId}
                  value={testText}
                  onChange={e => setTestText(e.target.value)}
                  rows={3}
                  required
                  disabled={isSendingTest}
                />
              </div>

              {testResult && (
                <div
                  id="notif-test-result"
                  className={`p-4 rounded-lg border text-xs ${
                    testResult.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="space-y-1">
                    <p className="font-bold">
                      {testResult.success
                        ? 'Notification prise en charge avec succès'
                        : 'Échec de la notification'}
                    </p>
                    {testResult.success ? (
                      <div className="space-y-0.5 text-xxs font-mono text-emerald-800">
                        <p>Fournisseur : {testResult.provider}</p>
                        <p>Identifiant message : {testResult.messageId}</p>
                        <p>Horodatage : {testResult.timestamp}</p>
                      </div>
                    ) : (
                      <p className="text-xxs text-rose-700 mt-1">{testResult.error}</p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
            <CardFooter className="bg-slate-50 border-t border-slate-200 px-6 py-3 flex items-center justify-between">
              <span className="text-xxs text-slate-500 flex items-center gap-1">
                <Terminal className="w-3 h-3 text-slate-400" />
                En mode log, vérifiez les journaux console du serveur applicatif
              </span>
              <Button
                id="btn-send-notif-test"
                type="submit"
                variant="outline"
                size="sm"
                disabled={isSendingTest || !testTo.trim()}
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {isSendingTest ? 'Expédition en cours...' : 'Envoyer un courriel de test'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Section 3 : Événements métier connectés */}
        <Card id="card-notification-events">
          <CardHeader className="bg-slate-50 border-b border-slate-200">
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <Sliders className="w-5 h-5 text-[var(--theme-primary)]" />
              <span>Déclencheurs d&apos;Événements &amp; Automatismes Métier</span>
            </CardTitle>
            <CardDescription>
              Vue d&apos;ensemble des événements du cycle de vie des réservations connectés aux
              notifications automatiques.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="space-y-4">
              <div className="flex items-start gap-4 p-4 rounded-lg border border-slate-200 bg-white">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900">
                      Validation d&apos;une réservation par le gestionnaire
                    </h4>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xxs font-medium bg-emerald-100 text-emerald-800">
                      Actif (Non-bloquant)
                    </span>
                  </div>
                  <p className="text-xxs text-slate-600 mt-1">
                    Déclenché automatiquement lors de l&apos;instruction favorable dans{' '}
                    <code>ReservationsService.validerReservation</code>. Transmet le récapitulatif
                    complet des dates, montants et informe de la disponibilité de la convention
                    d&apos;occupation temporaire.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-lg border border-slate-200 bg-slate-50 opacity-75">
                <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-700">
                      Rappels automatiques (J-7 avant l&apos;événement)
                    </h4>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xxs font-medium bg-slate-200 text-slate-700">
                      Planifié (Tâche CRON / Worker)
                    </span>
                  </div>
                  <p className="text-xxs text-slate-500 mt-1">
                    Prévu au cahier des charges : notification récapitulative des formalités
                    d&apos;accès, de caution et consignes de sécurité.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}

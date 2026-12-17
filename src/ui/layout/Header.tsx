/**
 * =============================================================================
 * PubliLoc — En-tête de navigation principale (Header)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '../theme/ThemeProvider';
import { useCommuneConfig, formatShortCommuneName } from '../commune/CommuneConfigProvider';
import { apiClient } from '@/src/frontend/services/api-client';
import {
  Landmark,
  Calendar,
  Layers,
  Menu,
  X,
  User,
  Shield,
  Palette,
  Eye,
  LogOut,
  ChevronDown,
  CreditCard,
} from 'lucide-react';
import { DropdownMenu } from '../components/DropdownMenu';
import { Modal } from '../components/Modal';
import { ThemeSwitcher } from '../theme/ThemeSwitcher';

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { currentTheme, setThemeId, isHighContrast } = useTheme();
  const { commune } = useCommuneConfig();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  interface CurrentUserInfo {
    id: string;
    email: string;
    roleId?: string;
    role?: string;
    profile?: {
      nom?: string;
      prenom?: string;
      profileType?: string;
      organisationNom?: string;
    };
  }

  const [currentUser, setCurrentUser] = useState<CurrentUserInfo | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(true);
  const hasLoadedAuth = useRef(false);

  useEffect(() => {
    let isMounted = true;
    const fetchMe = () => {
      apiClient
        .get<any>('/api/auth/me')
        .then(res => {
          if (!isMounted) return;
          const u = res.data?.user || (res.data?.id ? res.data : null);
          if (res.success && u && u.email) {
            setCurrentUser(u);
          } else {
            setCurrentUser(null);
          }
        })
        .catch(() => {
          if (isMounted) setCurrentUser(null);
        })
        .finally(() => {
          if (isMounted) {
            setIsLoadingAuth(false);
            hasLoadedAuth.current = true;
          }
        });
    };

    // Chargement initial ou re-vérification après navigation vers connexion/inscription
    if (!hasLoadedAuth.current || pathname === '/connexion' || pathname === '/inscription') {
      fetchMe();
    }

    const handleAuthChanged = () => {
      fetchMe();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('publiloc-auth-changed', handleAuthChanged);
    }

    return () => {
      isMounted = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('publiloc-auth-changed', handleAuthChanged);
      }
    };
  }, [pathname]);

  const userRole = currentUser?.roleId || currentUser?.role || null;
  const isAuthorized = userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR';

  const userInitials = React.useMemo(() => {
    if (!currentUser) return '';
    const prenom = currentUser.profile?.prenom?.trim();
    const nom = currentUser.profile?.nom?.trim();
    if (prenom && nom) {
      return `${prenom[0]}${nom[0]}`.toUpperCase();
    }
    if (prenom) return prenom.substring(0, 2).toUpperCase();
    if (currentUser.email) {
      return currentUser.email.substring(0, 2).toUpperCase();
    }
    return 'US';
  }, [currentUser]);

  const userDisplayName = React.useMemo(() => {
    if (!currentUser) return '';
    const prenom = currentUser.profile?.prenom?.trim();
    const nom = currentUser.profile?.nom?.trim();
    if (prenom && nom) {
      return `${prenom} ${nom}`;
    }
    if (currentUser.email) {
      return currentUser.email;
    }
    return 'Compte Utilisateur';
  }, [currentUser]);

  const userRoleLabel = React.useMemo(() => {
    if (!currentUser) return '';
    if (userRole === 'ADMINISTRATEUR') return 'Administrateur';
    if (userRole === 'GESTIONNAIRE') return 'Gestionnaire Mairie';
    return (
      currentUser.profile?.organisationNom ||
      `Résident ${formatShortCommuneName(commune.nomCommune)}`
    );
  }, [currentUser, userRole, commune.nomCommune]);

  const handleLogout = async () => {
    try {
      await apiClient.post('/api/auth/logout', {});
    } catch {
      // Ignore network errors on logout
    } finally {
      apiClient.clearToken();
      setCurrentUser(null);
      window.location.href = '/connexion';
    }
  };

  const navLinks = [
    { label: 'Accueil', href: '/' },
    { label: 'Salles & Espaces', href: '/salles' },
    { label: 'Disponibilités', href: '/calendrier' },
    { label: 'Mes réservations', href: '/mes-reservations' },
  ];

  const isActive = (path: string) => {
    if (path === '/' && pathname === '/') return true;
    if (path !== '/' && pathname?.startsWith(path)) return true;
    return false;
  };

  const isAdminArea = pathname?.startsWith('/gestionnaire') || pathname?.startsWith('/admin');

  return (
    <>
      {/* Skip Link for Accessibility (RGAA 4.1) */}
      <a href="#contenu-principal" className="skip-link">
        Aller directement au contenu principal
      </a>

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs">
        {/* Main Navigation Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          {/* Logo & Identity */}
          <div className="flex items-center gap-4">
            <Link
              href="/"
              prefetch={true}
              className="flex items-center gap-3 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring)] rounded-lg p-1"
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-primary)] text-white flex items-center justify-center shadow-xs shrink-0">
                <Landmark className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-base font-extrabold text-slate-900 tracking-tight">
                    PubliLoc
                  </span>
                  <span className="text-xxs font-bold px-1.5 py-0.5 rounded bg-[var(--theme-primary-light)] text-[var(--theme-primary)] border border-[var(--theme-primary-border)]">
                    Collectivité
                  </span>
                </div>
                <span className="text-xxs text-slate-500 font-medium line-clamp-1">
                  {commune.nomCommune}
                </span>
              </div>
            </Link>
          </div>

          {/* Desktop Navigation */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-1"
          >
            {navLinks.map(link => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={true}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isActive(link.href)
                    ? 'bg-slate-100 text-[var(--theme-primary)] font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {link.label}
              </Link>
            ))}

            {/* Back-office Quick Link */}
            {isAuthorized && (
              <Link
                href="/gestionnaire"
                prefetch={true}
                className={`ml-2 px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isAdminArea
                    ? 'bg-[var(--theme-primary)] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Espace Gestionnaire</span>
              </Link>
            )}
          </nav>

          {/* Outils d'accessibilité & Thèmes (Relocalisés au même niveau que la navigation principale) */}
          <div className="hidden lg:flex items-center gap-1.5 border-l border-slate-200 pl-3">
            {/* High Contrast Quick Toggle (RGAA) */}
            <button
              type="button"
              id="btn-high-contrast-toggle"
              onClick={() =>
                setThemeId(isHighContrast ? 'lisledabeau' : 'contraste')
              }
              aria-label={
                isHighContrast
                  ? 'Désactiver le mode contraste élevé'
                  : 'Activer le mode contraste élevé (RGAA)'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                isHighContrast
                  ? 'bg-amber-400 text-black border border-amber-500 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isHighContrast ? 'Contraste Standard' : 'Contraste Élevé'}</span>
            </button>

            {/* Theme Selector Modal Trigger */}
            <button
              type="button"
              id="btn-theme-selector-trigger"
              onClick={() => setIsThemeModalOpen(true)}
              aria-label="Ouvrir le sélecteur des 8 thèmes visuels"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 cursor-pointer transition-colors"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--theme-accent,#d97706)]" aria-hidden="true" />
              <span className="hidden xl:inline">Thème :</span>
              <span className="font-semibold text-slate-800 truncate max-w-[110px]">
                {currentTheme.name.split(' ')[0]}
              </span>
            </button>
          </div>

          {/* User Account / Profile Menu or Login Button */}
          <div className="hidden sm:flex items-center gap-2">
            {currentUser ? (
              <DropdownMenu
                trigger={
                  <button
                    type="button"
                    aria-label="Menu utilisateur"
                    className="flex items-center gap-2 p-1.5 pl-2.5 pr-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-bold text-xs">
                      {userInitials}
                    </div>
                    <div className="text-left hidden lg:block">
                      <p className="text-xs font-semibold text-slate-800 leading-tight">
                        {userDisplayName}
                      </p>
                      <p className="text-xxs text-slate-500 leading-none">
                        {userRoleLabel}
                      </p>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  </button>
                }
                items={[
                  {
                    id: 'account',
                    label: 'Mon compte usager',
                    icon: <User className="w-4 h-4" />,
                    onClick: () => router.push('/mon-compte'),
                  },
                  ...(userRole === 'CITOYEN'
                    ? [
                        {
                          id: 'reservations',
                          label: 'Mes réservations',
                          icon: <Calendar className="w-4 h-4" />,
                          onClick: () => router.push('/mes-reservations'),
                        },
                      ]
                    : []),
                  ...(isAuthorized
                    ? [
                        {
                          id: 'manager',
                          label: 'Tableau de bord agent',
                          icon: <Layers className="w-4 h-4" />,
                          onClick: () => router.push('/gestionnaire'),
                        },
                      ]
                    : []),
                  ...(userRole === 'ADMINISTRATEUR'
                    ? [
                        {
                          id: 'admin',
                          label: 'Administration système & Thèmes',
                          icon: <Shield className="w-4 h-4" />,
                          onClick: () => router.push('/admin'),
                        },
                        {
                          id: 'admin-facturation',
                          label: 'Facturation & Prestataires',
                          icon: <CreditCard className="w-4 h-4" />,
                          onClick: () => router.push('/admin/facturation'),
                        },
                      ]
                    : []),
                  {
                    id: 'logout',
                    label: 'Se déconnecter',
                    icon: <LogOut className="w-4 h-4" />,
                    danger: true,
                    onClick: handleLogout,
                  },
                ]}
              />
            ) : !isLoadingAuth ? (
              <Link
                href="/connexion"
                prefetch={true}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
              >
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>Connexion</span>
              </Link>
            ) : null}
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={isMobileMenuOpen}
              className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              {isMobileMenuOpen ? (
                <X className="w-6 h-6" aria-hidden="true" />
              ) : (
                <Menu className="w-6 h-6" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <nav aria-label="Navigation mobile" className="flex flex-col gap-1">
              {navLinks.map(link => (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={true}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                    isActive(link.href)
                      ? 'bg-slate-100 text-[var(--theme-primary)]'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {link.label}
                </Link>
              ))}

              <div className="pt-2 border-t border-slate-100 mt-2 flex flex-col gap-1">
                {currentUser ? (
                  <>
                    <div className="px-3 py-2 bg-slate-50 rounded-lg flex items-center gap-2.5 mb-1">
                      <div className="w-7 h-7 rounded bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-bold text-xs">
                        {userInitials}
                      </div>
                      <div className="text-left overflow-hidden">
                        <p className="text-xs font-semibold text-slate-800 truncate">
                          {userDisplayName}
                        </p>
                        <p className="text-xxs text-slate-500 truncate">
                          {userRoleLabel}
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/mon-compte"
                      prefetch={true}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <User className="w-4 h-4 text-slate-400" />
                      <span>Mon compte usager</span>
                    </Link>
                    {isAuthorized && (
                      <Link
                        href="/gestionnaire"
                        prefetch={true}
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="px-3 py-2 rounded-lg text-sm font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-primary-light)] flex items-center gap-2"
                      >
                        <Shield className="w-4 h-4" />
                        <span>Espace Gestionnaire Mairie</span>
                      </Link>
                    )}
                    {userRole === 'ADMINISTRATEUR' && (
                      <>
                        <Link
                          href="/admin"
                          prefetch={true}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <Palette className="w-4 h-4 text-slate-400" />
                          <span>Administration &amp; Thèmes (8)</span>
                        </Link>
                        <Link
                          href="/admin/facturation"
                          prefetch={true}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <CreditCard className="w-4 h-4 text-slate-400" />
                          <span>Facturation &amp; Prestataires</span>
                        </Link>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleLogout();
                      }}
                      className="px-3 py-2 rounded-lg text-sm text-rose-600 hover:bg-rose-50 flex items-center gap-2 text-left"
                    >
                      <LogOut className="w-4 h-4 text-rose-500" />
                      <span>Se déconnecter</span>
                    </button>
                  </>
                ) : (
                  <Link
                    href="/connexion"
                    prefetch={true}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="px-3 py-2 rounded-lg text-sm font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-primary-light)] flex items-center gap-2"
                  >
                    <User className="w-4 h-4" />
                    <span>Se connecter / Accès démo</span>
                  </Link>
                )}
              </div>

              {/* Accessibilité & Thème (Mobile) */}
              <div className="pt-2 border-t border-slate-100 flex flex-col gap-1.5">
                <span className="text-xxs font-bold uppercase tracking-wider text-slate-400 px-3">
                  Accessibilité &amp; Personnalisation
                </span>
                <div className="flex items-center gap-2 px-3">
                  <button
                    type="button"
                    onClick={() => {
                      setThemeId(isHighContrast ? 'lisledabeau' : 'contraste');
                    }}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      isHighContrast
                        ? 'bg-amber-400 text-black border border-amber-500'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>{isHighContrast ? 'Contraste Standard' : 'Contraste Élevé'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsThemeModalOpen(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition-colors"
                  >
                    <Palette className="w-4 h-4 text-[var(--theme-accent,#d97706)]" />
                    <span>Thème : {currentTheme.name.split(' ')[0]}</span>
                  </button>
                </div>
              </div>
            </nav>
          </div>
        )}
      </header>

      {/* 8 Themes Selector Modal */}
      <Modal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        title="Système de Thèmes Graphiques PubliLoc"
        description="PubliLoc dispose d'une architecture multi-thèmes personnalisable pour adapter le portail à l'identité visuelle de votre collectivité."
        size="xl"
      >
        <ThemeSwitcher />
      </Modal>
    </>
  );
}

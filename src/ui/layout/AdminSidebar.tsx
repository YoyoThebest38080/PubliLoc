'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarCheck,
  Calendar,
  Building2,
  Package,
  Receipt,
  Settings,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Shield,
  Bell,
  CreditCard,
  Palette,
  Wrench,
  X,
  BarChart3,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider';
import { apiClient } from '@/src/frontend/services/api-client';

export interface AdminSidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function AdminSidebar({ mobileOpen = false, onMobileClose }: AdminSidebarProps = {}) {
  const pathname = usePathname();
  const { currentTheme } = useTheme();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [roomsCount, setRoomsCount] = useState<number | null>(null);
  const [equipmentCount, setEquipmentCount] = useState<number | null>(null);

  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onMobileCloseRef = useRef(onMobileClose);
  const mobileOpenRef = useRef(mobileOpen);

  useEffect(() => {
    onMobileCloseRef.current = onMobileClose;
  }, [onMobileClose]);

  useEffect(() => {
    mobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  // Fermeture automatique du tiroir lors du changement d'URL / navigation
  useEffect(() => {
    if (mobileOpenRef.current) {
      onMobileCloseRef.current?.();
    }
  }, [pathname]);

  // Focus initial sur le bouton de fermeture lors de l'ouverture du tiroir mobile
  useEffect(() => {
    if (mobileOpen) {
      const timer = setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [mobileOpen]);

  // Piégeage du focus (Focus Trap), fermeture sur Escape et verrouillage du scroll arrière-plan
  useEffect(() => {
    if (!mobileOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onMobileClose?.();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen, onMobileClose]);

  useEffect(() => {
    let isMounted = true;
    if (userRole) return; // Évite les appels redondants lors des navigations internes

    apiClient
      .get<any>('/api/auth/me')
      .then((res) => {
        if (isMounted && res.success) {
          const u = res.data?.user || (res.data?.id ? res.data : null);
          const role = u?.roleId || u?.role || null;
          setUserRole(role);
        }
      })
      .catch(() => {
        if (isMounted) setUserRole(null);
      });

    return () => {
      isMounted = false;
    };
  }, [userRole]);

  const fetchPendingCount = useCallback(() => {
    apiClient
      .get<any>('/api/reservations?statut=EN_ATTENTE_INSTRUCTION&limit=1')
      .then((res) => {
        if (res.success && res.data) {
          const total = res.pagination?.total ?? (Array.isArray(res.data) ? res.data.length : 0);
          setPendingCount(total);
        }
      })
      .catch(() => {
        // Silently keep current count
      });
  }, []);

  const fetchRoomsCount = useCallback(() => {
    apiClient
      .get<any[]>('/api/rooms?actif=true')
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setRoomsCount(res.data.length);
        }
      })
      .catch(() => {
        // Silently keep current count
      });
  }, []);

  const fetchEquipmentCount = useCallback(() => {
    apiClient
      .get<any[]>('/api/equipment?actif=true')
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setEquipmentCount(res.data.length);
        }
      })
      .catch(() => {
        // Silently keep current count
      });
  }, []);

  useEffect(() => {
    if (userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR') {
      fetchPendingCount();
      fetchRoomsCount();
      fetchEquipmentCount();
    }
  }, [userRole, fetchPendingCount, fetchRoomsCount, fetchEquipmentCount]);

  useEffect(() => {
    const handleReservationsChanged = () => {
      fetchPendingCount();
    };
    const handleRoomsChanged = () => {
      fetchRoomsCount();
    };
    const handleEquipmentChanged = () => {
      fetchEquipmentCount();
    };

    window.addEventListener('publiloc-reservations-changed', handleReservationsChanged);
    window.addEventListener('publiloc-rooms-changed', handleRoomsChanged);
    window.addEventListener('publiloc-equipment-changed', handleEquipmentChanged);

    return () => {
      window.removeEventListener('publiloc-reservations-changed', handleReservationsChanged);
      window.removeEventListener('publiloc-rooms-changed', handleRoomsChanged);
      window.removeEventListener('publiloc-equipment-changed', handleEquipmentChanged);
    };
  }, [fetchPendingCount, fetchRoomsCount, fetchEquipmentCount]);

  const navSections = [
    {
      title: 'Pilotage & Cérémonies',
      items: [
        {
          label: 'Tableau de bord',
          href: '/gestionnaire',
          icon: LayoutDashboard,
        },
        {
          label: 'Gestion des réservations',
          href: '/gestionnaire/reservations',
          icon: CalendarCheck,
          badge: pendingCount !== null && pendingCount > 0 ? String(pendingCount) : undefined,
        },
        {
          label: 'Calendrier des réservations',
          href: '/gestionnaire/calendrier',
          icon: Calendar,
        },
      ],
    },
    {
      title: 'Parc & Ressources',
      items: [
        {
          label: 'Salles communales',
          href: '/gestionnaire/salles',
          icon: Building2,
          badge: roomsCount !== null && roomsCount > 0 ? String(roomsCount) : undefined,
        },
        {
          label: 'Parc de matériel',
          href: '/gestionnaire/materiel',
          icon: Package,
          badge: equipmentCount !== null && equipmentCount > 0 ? String(equipmentCount) : undefined,
        },
        {
          label: 'Tâches techniques',
          href: '/gestionnaire/taches',
          icon: Wrench,
        },
        {
          label: 'Grille des tarifs',
          href: '/gestionnaire/tarifs',
          icon: Receipt,
        },
      ],
    },
    ...(userRole === 'ADMINISTRATEUR'
      ? [
          {
            title: 'Pilotage & Décisions',
            items: [
              {
                label: 'Tableau de bord exécutif',
                href: '/admin/dashboard',
                icon: BarChart3,
              },
            ],
          },
          {
            title: 'Configuration',
            items: [
              {
                label: 'Administration générale',
                href: '/admin',
                icon: Settings,
              },
              {
                label: 'Thèmes & Charte visuelle',
                href: '/admin/themes',
                icon: Palette,
              },
              {
                label: 'Facturation & Prestataires',
                href: '/admin/facturation',
                icon: CreditCard,
              },
              {
                label: 'Notifications & Courriels',
                href: '/admin/notifications',
                icon: Bell,
              },
            ],
          },
        ]
      : []),
  ];

  const isActive = (href: string) => {
    if (href === '/gestionnaire' && pathname === '/gestionnaire') return true;
    if (href !== '/gestionnaire' && pathname === href) return true;
    return false;
  };

  return (
    <>
      {/* Desktop Sidebar (visible uniquement au-dessus du seuil md, avec mode repliable isCollapsed) */}
      <aside
        className={`hidden md:flex bg-white border-r border-slate-200 min-h-screen transition-all duration-200 flex-col shrink-0 ${
          isCollapsed ? 'w-18' : 'w-64'
        }`}
        aria-label="Navigation latérale d'administration"
      >
        {/* Sidebar Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          {!isCollapsed && (
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-8 h-8 rounded-lg bg-[var(--theme-primary)] text-white flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-bold text-slate-900 tracking-tight truncate">
                  Espace Gestionnaire
                </h2>
                <p className="text-xxs text-slate-500 truncate">
                  {currentTheme.municipalEntity.name}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={isCollapsed ? 'Déplier le menu latéral' : 'Replier le menu latéral'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors mx-auto"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 p-3 space-y-6 overflow-y-auto">
          {navSections.map(section => (
            <div key={section.title} className="space-y-1">
              {!isCollapsed && (
                <h3 className="px-3 text-xxs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  {section.title}
                </h3>
              )}
              <ul className="space-y-1 list-none p-0 m-0">
                {section.items.map(item => {
                  const active = isActive(item.href);
                  const Icon = item.icon;

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        prefetch={true}
                        title={isCollapsed ? item.label : undefined}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                          active
                            ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary)] font-bold border border-[var(--theme-primary-border)]'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        } ${isCollapsed ? 'justify-center px-0' : ''}`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[var(--theme-primary)]' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        {!isCollapsed && (
                          <span className="flex-1 truncate">{item.label}</span>
                        )}
                        {!isCollapsed && item.badge && (
                          <span
                            className={`text-xxs px-1.5 py-0.5 rounded-full font-bold ${
                              active
                                ? 'bg-[var(--theme-primary)] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* Sidebar Footer: Public site link */}
        <div className="p-3 border-t border-slate-100 space-y-1">
          <Link
            href="/"
            prefetch={true}
            className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <ExternalLink className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            {!isCollapsed && <span>Retour au portail citoyen</span>}
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer (visible sous le seuil md lorsque mobileOpen = true) */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex"
          role="region"
          aria-label="Tiroir de navigation mobile"
        >
          {/* Backdrop sombre avec fermeture au clic en dehors */}
          <div
            id="admin-sidebar-mobile-backdrop"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => onMobileClose?.()}
            aria-hidden="true"
          />

          {/* Panneau tiroir latéral escamotable */}
          <aside
            ref={drawerRef}
            id="admin-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navigation de gestion"
            className="relative flex flex-col w-72 max-w-[85vw] bg-white h-full shadow-2xl z-10"
          >
            {/* Header du tiroir avec bouton de fermeture explicite */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="w-8 h-8 rounded-lg bg-[var(--theme-primary)] text-white flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs font-bold text-slate-900 tracking-tight truncate">
                    Espace Gestionnaire
                  </h2>
                  <p className="text-xxs text-slate-500 truncate">
                    {currentTheme.municipalEntity.name}
                  </p>
                </div>
              </div>

              <button
                ref={closeBtnRef}
                id="btn-close-admin-mobile-drawer"
                type="button"
                onClick={() => onMobileClose?.()}
                aria-label="Fermer le menu de navigation"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Sections de navigation dans le tiroir mobile */}
            <div className="flex-1 p-3 space-y-6 overflow-y-auto">
              {navSections.map(section => (
                <div key={section.title} className="space-y-1">
                  <h3 className="px-3 text-xxs font-bold text-slate-400 uppercase tracking-wider mb-2">
                    {section.title}
                  </h3>
                  <ul className="space-y-1 list-none p-0 m-0">
                    {section.items.map(item => {
                      const active = isActive(item.href);
                      const Icon = item.icon;

                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            prefetch={true}
                            onClick={() => onMobileClose?.()}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                              active
                                ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary)] font-bold border border-[var(--theme-primary-border)]'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-[var(--theme-primary)]' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.badge && (
                              <span
                                className={`text-xxs px-1.5 py-0.5 rounded-full font-bold ${
                                  active
                                    ? 'bg-[var(--theme-primary)] text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            {/* Pied du tiroir : lien retour portail citoyen */}
            <div className="p-3 border-t border-slate-100 space-y-1">
              <Link
                href="/"
                prefetch={true}
                onClick={() => onMobileClose?.()}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors"
              >
                <ExternalLink className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Retour au portail citoyen</span>
              </Link>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

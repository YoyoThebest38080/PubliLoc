'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { Card, CardContent } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { useTheme } from '@/src/ui/theme/ThemeProvider';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { ThemeDefinition } from '@/src/ui/theme/theme.types';
import {
  Palette,
  Check,
  CheckCircle2,
  ShieldAlert,
  Loader2,
  Sparkles,
  Search,
  Settings,
  Moon,
  Sliders,
  Plus,
  Edit2,
  Trash2,
  Copy,
  AlertTriangle,
  X,
  Landmark,
  Eye,
  Type,
  Layers,
} from 'lucide-react';

type ThemeCategory =
  | 'all'
  | 'custom'
  | 'institutionnel'
  | 'nature'
  | 'patrimoine'
  | 'moderne'
  | 'sombre';

interface ThemeFormState {
  id?: string;
  name: string;
  subtitle: string;
  description: string;
  isHighContrast: boolean;
  isDark: boolean;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    cardBg: string;
    textPrimary: string;
    textSecondary: string;
    border: string;
    headerBg: string;
    footerBg: string;
  };
  typography: {
    headingFont: string;
    bodyFont: string;
    headingWeight: 'normal' | 'medium' | 'semibold' | 'bold';
  };
  components: {
    borderRadius: string;
    buttonRadius: string;
    buttonStyle: 'solid' | 'outline' | 'flat';
    cardStyle: 'bordered' | 'shadowed' | 'flat';
    badgeStyle: 'pill' | 'square' | 'rounded';
    sidebarStyle: 'dark' | 'light' | 'colored';
  };
}

const initialFormState: ThemeFormState = {
  name: '',
  subtitle: 'Thème personnalisé communal',
  description: 'Charte graphique sur-mesure pour la commune.',
  isHighContrast: false,
  isDark: false,
  colors: {
    primary: '#056839',
    secondary: '#0d9488',
    accent: '#d97706',
    background: '#f8fafc',
    cardBg: '#ffffff',
    textPrimary: '#0f172a',
    textSecondary: '#64748b',
    border: '#e2e8f0',
    headerBg: '#ffffff',
    footerBg: '#0f172a',
  },
  typography: {
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Plus Jakarta Sans',
    headingWeight: 'bold',
  },
  components: {
    borderRadius: '12px',
    buttonRadius: '8px',
    buttonStyle: 'solid',
    cardStyle: 'bordered',
    badgeStyle: 'pill',
    sidebarStyle: 'dark',
  },
};

const AVAILABLE_FONTS = [
  'Plus Jakarta Sans',
  'Outfit',
  'Montserrat',
  'Inter',
  'Playfair Display',
  'Cinzel',
  'Roboto',
];

export default function AdminThemesPage() {
  const { currentTheme, setThemeId, availableThemes, refreshThemes } = useTheme();
  const toast = useToast();

  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [updatingThemeId, setUpdatingThemeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<ThemeCategory>('all');

  // État de l'éditeur de thème (Création / Édition)
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [formData, setFormData] = useState<ThemeFormState>(initialFormState);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // État du modal de confirmation de suppression
  const [themeToDelete, setThemeToDelete] = useState<ThemeDefinition | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Contrôle d'accès RBAC : Seul l'administrateur est habilité
  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then((res) => {
        if (!isMounted) return;
        const u = res.data?.user || (res.data?.id ? res.data : null);
        const role = u?.roleId || u?.role || null;
        if (res.success && role) {
          setUserRole(role);
        } else {
          setUserRole(null);
        }
      })
      .catch(() => {
        if (isMounted) setUserRole(null);
      })
      .finally(() => {
        if (isMounted) setIsAuthLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Activation et persistance en base de données du thème
  const handleActivateTheme = async (theme: ThemeDefinition) => {
    if (theme.id === currentTheme.id || updatingThemeId) return;

    setUpdatingThemeId(theme.id);
    setThemeId(theme.id);

    try {
      const res = await apiClient.patch<{ themeId: string; source: string; updatedAt?: string }>(
        '/api/theme',
        { themeId: theme.id }
      );

      if (res.success) {
        toast.success(
          'Thème municipal activé avec succès',
          `Le thème « ${theme.name} » est désormais le thème actif pour tous les usagers et agents.`
        );
        await refreshThemes();
      } else {
        toast.error(
          'Erreur d’enregistrement du thème',
          res.error?.message || 'Impossible de sauvegarder la configuration en base de données.'
        );
      }
    } catch (err: unknown) {
      toast.error(
        'Erreur réseau ou serveur',
        err instanceof Error ? err.message : 'Une erreur inattendue est survenue.'
      );
    } finally {
      setUpdatingThemeId(null);
    }
  };

  // Ouverture du formulaire en mode création
  const handleOpenCreate = () => {
    setEditingThemeId(null);
    setFormData({
      ...initialFormState,
      name: 'Mon Thème Communal',
      subtitle: 'Variante personnalisée',
      description: 'Thème graphique créé par l’administration municipale.',
    });
    setIsEditorOpen(true);
  };

  // Ouverture du formulaire en mode édition (thème personnalisé existant)
  const handleOpenEdit = (theme: ThemeDefinition) => {
    setEditingThemeId(theme.id);
    setFormData({
      id: theme.id,
      name: theme.name,
      subtitle: theme.subtitle,
      description: theme.description,
      isHighContrast: Boolean(theme.isHighContrast),
      isDark: Boolean(theme.isDark),
      colors: {
        primary: theme.variables['--theme-primary'] || '#056839',
        secondary: theme.variables['--theme-secondary'] || '#0d9488',
        accent: theme.variables['--theme-accent'] || '#d97706',
        background: theme.variables['--theme-background'] || '#f8fafc',
        cardBg: theme.variables['--theme-card-bg'] || '#ffffff',
        textPrimary: theme.variables['--theme-text-primary'] || '#0f172a',
        textSecondary: theme.variables['--theme-text-secondary'] || '#64748b',
        border: theme.variables['--theme-border'] || '#e2e8f0',
        headerBg: theme.variables['--theme-header-bg'] || '#ffffff',
        footerBg: theme.variables['--theme-footer-bg'] || '#0f172a',
      },
      typography: {
        headingFont: theme.typography?.headingFont || 'Plus Jakarta Sans',
        bodyFont: theme.typography?.bodyFont || 'Plus Jakarta Sans',
        headingWeight: (theme.typography?.headingWeight as any) || 'bold',
      },
      components: {
        borderRadius: theme.components?.borderRadius || '12px',
        buttonRadius: theme.components?.buttonRadius || '8px',
        buttonStyle: (theme.components?.buttonStyle as any) || 'solid',
        cardStyle: (theme.components?.cardStyle as any) || 'bordered',
        badgeStyle: (theme.components?.badgeStyle as any) || 'pill',
        sidebarStyle: (theme.components?.sidebarStyle as any) || 'dark',
      },
    });
    setIsEditorOpen(true);
  };

  // Duplication d'un thème existant en tant que nouveau thème personnalisé
  const handleOpenDuplicate = (theme: ThemeDefinition) => {
    setEditingThemeId(null);
    setFormData({
      name: `${theme.name} (Copie personnalisée)`,
      subtitle: theme.subtitle,
      description: `Inspiré de ${theme.name}. Modifiable et personnalisable selon les besoins.`,
      isHighContrast: Boolean(theme.isHighContrast),
      isDark: Boolean(theme.isDark),
      colors: {
        primary: theme.variables['--theme-primary'] || '#056839',
        secondary: theme.variables['--theme-secondary'] || '#0d9488',
        accent: theme.variables['--theme-accent'] || '#d97706',
        background: theme.variables['--theme-background'] || '#f8fafc',
        cardBg: theme.variables['--theme-card-bg'] || '#ffffff',
        textPrimary: theme.variables['--theme-text-primary'] || '#0f172a',
        textSecondary: theme.variables['--theme-text-secondary'] || '#64748b',
        border: theme.variables['--theme-border'] || '#e2e8f0',
        headerBg: theme.variables['--theme-header-bg'] || '#ffffff',
        footerBg: theme.variables['--theme-footer-bg'] || '#0f172a',
      },
      typography: {
        headingFont: theme.typography?.headingFont || 'Plus Jakarta Sans',
        bodyFont: theme.typography?.bodyFont || 'Plus Jakarta Sans',
        headingWeight: (theme.typography?.headingWeight as any) || 'bold',
      },
      components: {
        borderRadius: theme.components?.borderRadius || '12px',
        buttonRadius: theme.components?.buttonRadius || '8px',
        buttonStyle: (theme.components?.buttonStyle as any) || 'solid',
        cardStyle: (theme.components?.cardStyle as any) || 'bordered',
        badgeStyle: (theme.components?.badgeStyle as any) || 'pill',
        sidebarStyle: (theme.components?.sidebarStyle as any) || 'dark',
      },
    });
    setIsEditorOpen(true);
  };

  // Enregistrement du thème (création ou mise à jour)
  const handleSaveTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Nom requis', 'Veuillez saisir un nom pour le thème.');
      return;
    }

    setIsSaving(true);

    const payload = {
      name: formData.name.trim(),
      subtitle: formData.subtitle.trim(),
      description: formData.description.trim(),
      isHighContrast: formData.isHighContrast,
      isDark: formData.isDark,
      variables: {
        '--theme-primary': formData.colors.primary,
        '--theme-primary-hover': formData.colors.primary,
        '--theme-primary-light': formData.colors.background,
        '--theme-primary-foreground': '#ffffff',
        '--theme-primary-border': formData.colors.border,
        '--theme-secondary': formData.colors.secondary,
        '--theme-secondary-hover': formData.colors.secondary,
        '--theme-accent': formData.colors.accent,
        '--theme-accent-light': formData.colors.background,
        '--theme-accent-foreground': formData.colors.textPrimary,
        '--theme-ring': formData.colors.primary,
        '--theme-background': formData.colors.background,
        '--theme-card-bg': formData.colors.cardBg,
        '--theme-text-primary': formData.colors.textPrimary,
        '--theme-text-secondary': formData.colors.textSecondary,
        '--theme-border': formData.colors.border,
        '--theme-header-bg': formData.colors.headerBg,
        '--theme-footer-bg': formData.colors.footerBg,
        '--theme-footer-text': '#ffffff',
      },
      previewColors: {
        primary: formData.colors.primary,
        secondary: formData.colors.secondary,
        accent: formData.colors.accent,
        background: formData.colors.background,
        cardBg: formData.colors.cardBg,
        textPrimary: formData.colors.textPrimary,
      },
      typography: formData.typography,
      components: formData.components,
    };

    try {
      if (editingThemeId) {
        // Mise à jour : PUT /api/theme/[id]
        const res = await apiClient.put<ThemeDefinition>(
          `/api/theme/${editingThemeId}`,
          payload
        );
        if (res.success) {
          toast.success(
            'Thème personnalisé mis à jour',
            `Le thème « ${formData.name} » a été modifié avec succès.`
          );
          setIsEditorOpen(false);
          await refreshThemes();
        } else {
          toast.error('Erreur', res.error?.message || 'Impossible de mettre à jour le thème.');
        }
      } else {
        // Création : POST /api/theme
        const res = await apiClient.post<ThemeDefinition>('/api/theme', payload);
        if (res.success) {
          toast.success(
            'Thème personnalisé créé',
            `Le thème « ${formData.name} » a été ajouté au catalogue communal.`
          );
          setIsEditorOpen(false);
          await refreshThemes();
        } else {
          toast.error('Erreur', res.error?.message || 'Impossible de créer le thème.');
        }
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Erreur inattendue');
    } finally {
      setIsSaving(false);
    }
  };

  // Suppression d'un thème personnalisé
  const handleConfirmDelete = async () => {
    if (!themeToDelete) return;
    setIsDeleting(true);

    try {
      const res = await apiClient.delete<{ success: boolean; themeId: string }>(
        `/api/theme/${themeToDelete.id}`
      );
      if (res.success) {
        toast.success(
          'Thème supprimé',
          `Le thème « ${themeToDelete.name} » a été définitivement supprimé.`
        );
        setThemeToDelete(null);
        await refreshThemes();
      } else {
        toast.error(
          'Suppression impossible',
          res.error?.message || 'Erreur lors de la suppression du thème.'
        );
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Erreur inattendue');
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtrage des thèmes
  const filteredThemes = useMemo(() => {
    return availableThemes.filter((t) => {
      const isInstitutional = t.isInstitutionnel !== false;

      // Filtre de recherche textuelle
      const matchesSearch =
        searchQuery.trim() === '' ||
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.subtitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.id.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      // Filtre thématique
      if (selectedCategory === 'all') return true;
      if (selectedCategory === 'custom') return !isInstitutional;
      if (selectedCategory === 'institutionnel') {
        return (
          isInstitutional &&
          ['officiel', 'lisledabeau', 'republique', 'bleu_republicain'].includes(t.id)
        );
      }
      if (selectedCategory === 'nature') {
        return ['ecologie_nature', 'foret'].includes(t.id);
      }
      if (selectedCategory === 'patrimoine') {
        return ['terracotta_patrimoine', 'terroirs', 'provence'].includes(t.id);
      }
      if (selectedCategory === 'moderne') {
        return ['energie_citoyenne', 'azur_moderne', 'moderne', 'ocean'].includes(t.id);
      }
      if (selectedCategory === 'sombre') {
        return ['nuit_minerale', 'ebene_or', 'contraste'].includes(t.id);
      }
      return true;
    });
  }, [availableThemes, searchQuery, selectedCategory]);

  const customThemesCount = useMemo(
    () => availableThemes.filter((t) => t.isInstitutionnel === false).length,
    [availableThemes]
  );

  // État de chargement de session
  if (isAuthLoading) {
    return (
      <AdminLayout
        breadcrumbs={[
          { label: 'Administration', href: '/admin' },
          { label: 'Thèmes & Charte visuelle', isCurrent: true },
        ]}
        title="Gestion des Thèmes Graphiques"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-500">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-sm font-medium">Vérification des habilitations d&apos;administration...</p>
        </div>
      </AdminLayout>
    );
  }

  // Refus d'accès pour profil non administrateur
  if (userRole !== 'ADMINISTRATEUR') {
    return (
      <AdminLayout
        breadcrumbs={[
          { label: 'Administration', href: '/admin' },
          { label: 'Thèmes & Charte visuelle', isCurrent: true },
        ]}
        title="Accès Restreint"
      >
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center max-w-lg mx-auto my-12 space-y-4">
          <ShieldAlert className="w-12 h-12 text-amber-600 mx-auto" />
          <h3 className="text-base font-bold text-amber-900">
            Habilitation Administrateur Requise
          </h3>
          <p className="text-xs text-amber-700 leading-relaxed">
            La sélection et la gestion de l&apos;identité graphique communale sont strictement
            réservées aux agents dotés du rôle <strong>ADMINISTRATEUR</strong>.
          </p>
          <div className="pt-2">
            <Link href="/connexion">
              <Button variant="outline" size="sm" id="btn-admin-login">
                Se connecter avec un compte administrateur
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Administration', href: '/admin' },
        { label: 'Thèmes & Charte visuelle', isCurrent: true },
      ]}
      title="Architecture &amp; Gestion Complète des Thèmes"
      subtitle="Sélectionnez l'identité visuelle de PubliLoc parmi les thèmes institutionnels officiels ou créez vos propres thèmes personnalisés sur-mesure."
      actions={
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-xs shadow-2xs">
            <span className="text-slate-400 font-medium">Thème actif :</span>
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: currentTheme.variables['--theme-primary'] }}
              aria-hidden="true"
            />
            <strong className="text-slate-800">{currentTheme.name}</strong>
          </div>

          <Button
            id="btn-create-custom-theme"
            size="sm"
            onClick={handleOpenCreate}
            className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs font-semibold py-1.5 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Nouveau thème personnalisé
          </Button>

          <Link href="/admin">
            <Button id="btn-goto-admin-general" variant="outline" size="sm">
              <Settings className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              Paramètres généraux
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Banner Informative */}
        <Card className="border-[var(--theme-primary-border)] bg-[var(--theme-primary-light)]/30 shadow-2xs">
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-white border border-[var(--theme-primary-border)] shadow-2xs text-[var(--theme-primary)]">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Catalogue Communal des Thèmes Graphiques
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Source de vérité hébergée en base de données PostgreSQL. Les 16 thèmes
                  institutionnels officiels sont protégés contre la suppression, et vous pouvez
                  créer, modifier et prévisualiser librement des thèmes personnalisés.
                </p>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              <span className="text-xxs font-semibold uppercase tracking-wider text-slate-500 bg-white/80 border border-slate-200 px-2.5 py-1 rounded-full">
                {availableThemes.length} Thèmes disponibles ({customThemesCount} personnalisé{customThemesCount > 1 ? 's' : ''})
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Barre d'outils : Recherche et Filtres par catégorie */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="input-search-themes"
              type="text"
              aria-label="Rechercher un thème par nom, mot-clé ou nuance"
              placeholder="Rechercher par nom, mot-clé, nuance..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--theme-primary)] focus:bg-white transition-all"
            />
          </div>

          <div
            role="group"
            aria-label="Filtrer les thèmes par catégorie"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          >
            <button
              id="filter-all"
              type="button"
              onClick={() => setSelectedCategory('all')}
              aria-pressed={selectedCategory === 'all'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Tous ({availableThemes.length})
            </button>
            <button
              id="filter-custom"
              type="button"
              onClick={() => setSelectedCategory('custom')}
              aria-pressed={selectedCategory === 'custom'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'custom'
                  ? 'bg-purple-800 text-white shadow-2xs'
                  : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
              }`}
            >
              Personnalisés ({customThemesCount})
            </button>
            <button
              id="filter-institutionnel"
              type="button"
              onClick={() => setSelectedCategory('institutionnel')}
              aria-pressed={selectedCategory === 'institutionnel'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'institutionnel'
                  ? 'bg-blue-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Institutionnels (4)
            </button>
            <button
              id="filter-nature"
              type="button"
              onClick={() => setSelectedCategory('nature')}
              aria-pressed={selectedCategory === 'nature'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'nature'
                  ? 'bg-emerald-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Nature (2)
            </button>
            <button
              id="filter-patrimoine"
              type="button"
              onClick={() => setSelectedCategory('patrimoine')}
              aria-pressed={selectedCategory === 'patrimoine'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'patrimoine'
                  ? 'bg-amber-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Patrimoine (3)
            </button>
            <button
              id="filter-moderne"
              type="button"
              onClick={() => setSelectedCategory('moderne')}
              aria-pressed={selectedCategory === 'moderne'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'moderne'
                  ? 'bg-indigo-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Modernes (4)
            </button>
            <button
              id="filter-sombre"
              type="button"
              onClick={() => setSelectedCategory('sombre')}
              aria-pressed={selectedCategory === 'sombre'}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === 'sombre'
                  ? 'bg-slate-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Sombres &amp; RGAA (3)
            </button>
          </div>
        </div>

        {/* Grille des Cartes Thèmes */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredThemes.map((theme) => {
            const isActive = theme.id === currentTheme.id;
            const isUpdating = updatingThemeId === theme.id;
            const isInstitutional = theme.isInstitutionnel !== false;

            return (
              <div
                key={theme.id}
                id={`card-theme-${theme.id}`}
                className={`bg-white rounded-2xl border transition-all flex flex-col justify-between overflow-hidden relative shadow-2xs hover:shadow-md ${
                  isActive
                    ? 'border-[var(--theme-primary)] ring-2 ring-[var(--theme-primary)] ring-offset-2'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Header Visuel de la Carte avec Swatches */}
                <div
                  className="p-4 border-b border-slate-100"
                  style={{
                    backgroundColor: theme.variables['--theme-background'],
                  }}
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* Swatch Primaire */}
                      <span
                        className="w-6 h-6 rounded-full border border-black/10 shadow-sm flex items-center justify-center text-[9px] font-bold text-white"
                        style={{ backgroundColor: theme.variables['--theme-primary'] }}
                        title={`Couleur primaire : ${theme.variables['--theme-primary']}`}
                      >
                        P
                      </span>
                      {/* Swatch Secondaire */}
                      <span
                        className="w-5 h-5 rounded-full border border-black/10 shadow-2xs flex items-center justify-center text-[8px] font-bold text-white"
                        style={{ backgroundColor: theme.variables['--theme-secondary'] }}
                        title={`Couleur secondaire : ${theme.variables['--theme-secondary']}`}
                      >
                        S
                      </span>
                      {/* Swatch Accent */}
                      <span
                        className="w-5 h-5 rounded-full border border-black/10 shadow-2xs flex items-center justify-center text-[8px] font-bold text-white"
                        style={{ backgroundColor: theme.variables['--theme-accent'] }}
                        title={`Couleur d'accentuation : ${theme.variables['--theme-accent']}`}
                      >
                        A
                      </span>
                      {/* Pastille Bordure / Arrière-plan */}
                      <span
                        className="w-4 h-4 rounded-md border border-slate-300 shadow-2xs"
                        style={{ backgroundColor: theme.variables['--theme-card-bg'] }}
                        title={`Fond de carte : ${theme.variables['--theme-card-bg']}`}
                      />
                    </div>

                    {/* Badges d'état */}
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      {isActive && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xxs font-bold bg-emerald-600 text-white shadow-2xs">
                          <Check className="w-3 h-3 stroke-[3]" />
                          Actif
                        </span>
                      )}

                      {/* Distinction claire : Institutionnel vs Personnalisé */}
                      {isInstitutional ? (
                        <span
                          id={`badge-institutionnel-${theme.id}`}
                          className="px-2 py-0.5 rounded-full text-xxs font-medium bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1"
                          title="Thème officiel protégé contre la suppression"
                        >
                          <Landmark className="w-2.5 h-2.5" />
                          Institutionnel
                        </span>
                      ) : (
                        <span
                          id={`badge-custom-${theme.id}`}
                          className="px-2 py-0.5 rounded-full text-xxs font-medium bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1"
                          title="Thème personnalisé communal"
                        >
                          <Palette className="w-2.5 h-2.5" />
                          Personnalisé
                        </span>
                      )}

                      {theme.isDefault && (
                        <span className="px-2 py-0.5 rounded-full text-xxs font-medium bg-slate-200 text-slate-700">
                          Origine
                        </span>
                      )}
                      {theme.isHighContrast && (
                        <span className="px-2 py-0.5 rounded-full text-xxs font-bold bg-black text-yellow-300">
                          RGAA AAA
                        </span>
                      )}
                      {theme.isDark && (
                        <span className="px-2 py-0.5 rounded-full text-xxs font-medium bg-slate-800 text-cyan-300 flex items-center gap-1">
                          <Moon className="w-2.5 h-2.5" />
                          Sombre
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Titres & Sous-titres */}
                  <h4 className="text-sm font-bold text-slate-900 tracking-tight leading-snug">
                    {theme.name}
                  </h4>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {theme.subtitle}
                  </p>
                </div>

                {/* Contenu : Description et Démonstrateur Miniature */}
                <div className="p-4 space-y-4 flex-1">
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {theme.description}
                  </p>

                  {/* Aperçu Miniature des Composants Graphiques */}
                  <div
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{
                      backgroundColor: theme.variables['--theme-card-bg'],
                      borderColor: theme.variables['--theme-border'],
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100">
                      <span
                        className="text-xxs font-bold"
                        style={{ color: theme.variables['--theme-text-primary'] }}
                      >
                        {theme.municipalEntity?.name || 'Commune PubliLoc'}
                      </span>
                      <span
                        className="text-xxs px-2 py-0.5 font-bold"
                        style={{
                          backgroundColor: theme.variables['--theme-primary-light'],
                          color: theme.variables['--theme-primary'],
                          borderRadius:
                            theme.components.badgeStyle === 'pill'
                              ? '9999px'
                              : theme.components.badgeStyle === 'square'
                              ? '2px'
                              : '6px',
                        }}
                      >
                        Badge démo
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xxs line-clamp-1"
                        style={{ color: theme.variables['--theme-text-secondary'] }}
                      >
                        Police : {theme.typography.headingFont} ({theme.typography.headingWeight})
                      </span>
                      <button
                        type="button"
                        className="px-2.5 py-1 text-xxs font-bold text-white shadow-2xs pointer-events-none"
                        style={{
                          backgroundColor: theme.variables['--theme-primary'],
                          borderRadius: theme.components.buttonRadius || '8px',
                        }}
                      >
                        Bouton
                      </button>
                    </div>
                  </div>

                  {/* Fiche Technique (Typographie & Composants) */}
                  <div className="grid grid-cols-2 gap-2 text-xxs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <span className="font-semibold text-slate-700 block">Typographie :</span>
                      <span>{theme.typography.headingFont}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 block">Style Cartes :</span>
                      <span className="capitalize">{theme.components.cardStyle || 'Bordé'}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 block">Rayon :</span>
                      <span>{theme.components.borderRadius} (Boutons: {theme.components.buttonRadius || '8px'})</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 block">Menu latéral :</span>
                      <span className="capitalize">{theme.components.sidebarStyle || 'Sombre'}</span>
                    </div>
                  </div>
                </div>

                {/* Footer avec Boutons d'Action */}
                <div className="p-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xxs text-slate-400 font-mono">
                    id: {theme.id}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Boutons réservés aux thèmes personnalisés : Éditer et Supprimer */}
                    {!isInstitutional && (
                      <>
                        <Button
                          id={`btn-edit-${theme.id}`}
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEdit(theme)}
                          className="text-xs px-2 py-1 h-7 text-slate-700 hover:text-slate-900"
                          title="Modifier les couleurs et styles de ce thème"
                          aria-label={`Modifier le thème ${theme.name}`}
                        >
                          <Edit2 className="w-3 h-3 mr-1" />
                          Modifier
                        </Button>
                        <Button
                          id={`btn-delete-${theme.id}`}
                          variant="outline"
                          size="sm"
                          disabled={isActive}
                          onClick={() => setThemeToDelete(theme)}
                          className="text-xs px-2 py-1 h-7 text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200 disabled:opacity-40"
                          title={
                            isActive
                              ? 'Impossible de supprimer le thème actif'
                              : 'Supprimer ce thème personnalisé'
                          }
                          aria-label={`Supprimer le thème ${theme.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </>
                    )}

                    {/* Bouton Dupliquer disponible pour tous les thèmes */}
                    {isInstitutional && (
                      <Button
                        id={`btn-duplicate-${theme.id}`}
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenDuplicate(theme)}
                        className="text-xs px-2 py-1 h-7 text-slate-600 hover:text-slate-800"
                        title="Créer une variante personnalisée à partir de ce thème"
                        aria-label={`Dupliquer le thème ${theme.name}`}
                      >
                        <Copy className="w-3 h-3 mr-1" />
                        Dupliquer
                      </Button>
                    )}

                    {/* Bouton d'activation en un clic (inchangé) */}
                    {isActive ? (
                      <Button
                        id={`btn-active-${theme.id}`}
                        variant="outline"
                        size="sm"
                        disabled
                        className="border-emerald-500 text-emerald-700 bg-emerald-50/50 cursor-default font-semibold text-xs py-1 h-7"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                        Actif
                      </Button>
                    ) : (
                      <Button
                        id={`btn-activate-${theme.id}`}
                        size="sm"
                        onClick={() => handleActivateTheme(theme)}
                        disabled={isUpdating}
                        className="text-xs font-semibold py-1 h-7 shadow-2xs"
                      >
                        {isUpdating ? (
                          <>
                            <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            Activation...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3 mr-1" />
                            Activer
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal / Panneau de Création / Édition avec Démonstrateur en temps réel */}
        {isEditorOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-fadeIn">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full my-8 max-h-[92vh] flex flex-col overflow-hidden">
              {/* Entête du Formulaire */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-[var(--theme-primary-light)] text-[var(--theme-primary)] rounded-lg">
                    <Palette className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {editingThemeId
                        ? `Modifier le thème « ${formData.name} »`
                        : 'Créer un thème personnalisé'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Personnalisez les couleurs HTML5, la typographie et visualisez le rendu en
                      direct.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Corps : 2 colonnes (Paramètres à gauche, Démonstrateur en direct à droite) */}
              <form onSubmit={handleSaveTheme} className="flex-1 overflow-y-auto p-6 space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Colonne Gauche : Formulaire de paramétrage (7 cols) */}
                  <div className="lg:col-span-7 space-y-5">
                    {/* Nom et Description */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Type className="w-3.5 h-3.5 text-slate-400" />
                        Identité du thème
                      </h4>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nom du thème *
                        </label>
                        <input
                          id="input-theme-name"
                          type="text"
                          required
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          placeholder="Ex: Printemps &amp; Fêtes Municipales"
                          className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-[var(--theme-primary)] focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Sous-titre
                          </label>
                          <input
                            id="input-theme-subtitle"
                            type="text"
                            value={formData.subtitle}
                            onChange={(e) =>
                              setFormData({ ...formData, subtitle: e.target.value })
                            }
                            placeholder="Ex: Couleurs florales &amp; cadre champêtre"
                            className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-[var(--theme-primary)] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Description brève
                          </label>
                          <input
                            id="input-theme-desc"
                            type="text"
                            value={formData.description}
                            onChange={(e) =>
                              setFormData({ ...formData, description: e.target.value })
                            }
                            placeholder="Ex: Adapté aux manifestations printanières"
                            className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-[var(--theme-primary)] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Sélecteurs de Couleurs HTML5 */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-slate-400" />
                        Palette de couleurs (HTML5)
                      </h4>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {/* Couleur Primaire */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Primaire *
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-primary"
                              type="color"
                              value={formData.colors.primary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, primary: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal couleur primaire"
                              value={formData.colors.primary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, primary: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>

                        {/* Couleur Secondaire */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Secondaire
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-secondary"
                              type="color"
                              value={formData.colors.secondary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, secondary: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal couleur secondaire"
                              value={formData.colors.secondary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, secondary: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>

                        {/* Couleur d'Accent */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Accentuation
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-accent"
                              type="color"
                              value={formData.colors.accent}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, accent: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal couleur accent"
                              value={formData.colors.accent}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, accent: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>

                        {/* Arrière-plan global */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Arrière-plan
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-background"
                              type="color"
                              value={formData.colors.background}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, background: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal couleur arrière-plan"
                              value={formData.colors.background}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, background: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>

                        {/* Fond de Carte */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Fond des cartes
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-card-bg"
                              type="color"
                              value={formData.colors.cardBg}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, cardBg: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal fond des cartes"
                              value={formData.colors.cardBg}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, cardBg: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>

                        {/* Texte Principal */}
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Texte principal
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="color-text-primary"
                              type="color"
                              value={formData.colors.textPrimary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, textPrimary: e.target.value },
                                })
                              }
                              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5 shrink-0"
                            />
                            <input
                              type="text"
                              aria-label="Code hexadécimal texte principal"
                              value={formData.colors.textPrimary}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  colors: { ...formData.colors, textPrimary: e.target.value },
                                })
                              }
                              className="w-full text-xxs px-2 py-1 font-mono uppercase border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Choix Typographique */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Type className="w-3.5 h-3.5 text-slate-400" />
                        Typographie
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Police Titres
                          </label>
                          <select
                            id="select-heading-font"
                            aria-label="Police des titres"
                            value={formData.typography.headingFont}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                typography: {
                                  ...formData.typography,
                                  headingFont: e.target.value,
                                },
                              })
                            }
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            {AVAILABLE_FONTS.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Police Corps
                          </label>
                          <select
                            id="select-body-font"
                            aria-label="Police du corps de texte"
                            value={formData.typography.bodyFont}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                typography: { ...formData.typography, bodyFont: e.target.value },
                              })
                            }
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            {AVAILABLE_FONTS.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Graisse Titres
                          </label>
                          <select
                            id="select-heading-weight"
                            value={formData.typography.headingWeight}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                typography: {
                                  ...formData.typography,
                                  headingWeight: e.target.value as any,
                                },
                              })
                            }
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="normal">Normal (400)</option>
                            <option value="medium">Medium (500)</option>
                            <option value="semibold">Semi-bold (600)</option>
                            <option value="bold">Bold (700)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Styles de Composants */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        Composants &amp; Arrondis
                      </h4>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Rayon Cartes
                          </label>
                          <select
                            id="select-border-radius"
                            value={formData.components.borderRadius}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                components: {
                                  ...formData.components,
                                  borderRadius: e.target.value,
                                },
                              })
                            }
                            className="w-full text-xs px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="0px">0px (Droit)</option>
                            <option value="6px">6px (Discret)</option>
                            <option value="12px">12px (Standard)</option>
                            <option value="16px">16px (Généreux)</option>
                            <option value="24px">24px (Arrondi)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Rayon Boutons
                          </label>
                          <select
                            id="select-button-radius"
                            value={formData.components.buttonRadius}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                components: {
                                  ...formData.components,
                                  buttonRadius: e.target.value,
                                },
                              })
                            }
                            className="w-full text-xs px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="0px">0px (Carré)</option>
                            <option value="4px">4px (Subtil)</option>
                            <option value="8px">8px (Standard)</option>
                            <option value="12px">12px (Doux)</option>
                            <option value="9999px">Pilule (Complet)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Style Badges
                          </label>
                          <select
                            id="select-badge-style"
                            value={formData.components.badgeStyle}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                components: {
                                  ...formData.components,
                                  badgeStyle: e.target.value as any,
                                },
                              })
                            }
                            className="w-full text-xs px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="pill">Pilule</option>
                            <option value="rounded">Arrondi</option>
                            <option value="square">Carré</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xxs font-semibold text-slate-600 mb-1">
                            Menu latéral
                          </label>
                          <select
                            id="select-sidebar-style"
                            value={formData.components.sidebarStyle}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                components: {
                                  ...formData.components,
                                  sidebarStyle: e.target.value as any,
                                },
                              })
                            }
                            className="w-full text-xs px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="dark">Sombre</option>
                            <option value="light">Clair</option>
                            <option value="colored">Coloré</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Colonne Droite : Démonstrateur en temps réel (5 cols) */}
                  <div className="lg:col-span-5 bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          Démonstrateur en temps réel
                        </span>
                        <span className="text-xxs px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-semibold">
                          Aperçu interactif
                        </span>
                      </div>

                      {/* Écran Miniature Simulé */}
                      <div
                        id="live-theme-preview"
                        className="rounded-xl border shadow-sm p-4 transition-all duration-150 space-y-3.5"
                        style={{
                          backgroundColor: formData.colors.background,
                          borderColor: formData.colors.border,
                          fontFamily: formData.typography.bodyFont,
                        }}
                      >
                        {/* En-tête miniature */}
                        <div
                          className="flex items-center justify-between pb-2.5 border-b"
                          style={{
                            borderColor: formData.colors.border,
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="w-6 h-6 rounded-md flex items-center justify-center text-white text-[10px] font-bold"
                              style={{
                                backgroundColor: formData.colors.primary,
                                borderRadius: formData.components.buttonRadius,
                              }}
                            >
                              PL
                            </span>
                            <span
                              className="text-xs font-bold"
                              style={{
                                color: formData.colors.textPrimary,
                                fontFamily: formData.typography.headingFont,
                              }}
                            >
                              Commune PubliLoc
                            </span>
                          </div>
                          <span
                            className="text-xxs px-2 py-0.5 font-semibold text-white"
                            style={{
                              backgroundColor: formData.colors.accent,
                              borderRadius:
                                formData.components.badgeStyle === 'pill'
                                  ? '9999px'
                                  : formData.components.badgeStyle === 'square'
                                  ? '2px'
                                  : '6px',
                            }}
                          >
                            Portail Usagers
                          </span>
                        </div>

                        {/* Carte réservation démo */}
                        <div
                          className="p-3.5 border transition-all"
                          style={{
                            backgroundColor: formData.colors.cardBg,
                            borderColor: formData.colors.border,
                            borderRadius: formData.components.borderRadius,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className="text-xxs uppercase tracking-wider font-bold"
                              style={{ color: formData.colors.secondary }}
                            >
                              Équipement municipal
                            </span>
                            <span
                              className="text-xxs px-2 py-0.5 font-bold"
                              style={{
                                backgroundColor: formData.colors.background,
                                color: formData.colors.primary,
                                border: `1px solid ${formData.colors.border}`,
                                borderRadius:
                                  formData.components.badgeStyle === 'pill'
                                    ? '9999px'
                                    : '6px',
                              }}
                            >
                              Disponible
                            </span>
                          </div>

                          <h5
                            className="text-xs mb-1"
                            style={{
                              color: formData.colors.textPrimary,
                              fontFamily: formData.typography.headingFont,
                              fontWeight: formData.typography.headingWeight,
                            }}
                          >
                            Grande Salle Polyvalente Jean Jaurès
                          </h5>

                          <p
                            className="text-xxs leading-relaxed mb-3 line-clamp-2"
                            style={{ color: formData.colors.textSecondary }}
                          >
                            Capacité 250 personnes, cuisine équipée, vidéoprojecteur HD et sono
                            scénique.
                          </p>

                          <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: formData.colors.border }}>
                            <button
                              type="button"
                              className="text-xxs font-bold text-white px-3 py-1.5 shadow-2xs transition-all pointer-events-none"
                              style={{
                                backgroundColor: formData.colors.primary,
                                borderRadius: formData.components.buttonRadius,
                              }}
                            >
                              Réserver
                            </button>
                            <button
                              type="button"
                              className="text-xxs font-semibold px-2.5 py-1.5 border pointer-events-none"
                              style={{
                                borderColor: formData.colors.primary,
                                color: formData.colors.primary,
                                borderRadius: formData.components.buttonRadius,
                              }}
                            >
                              Voir détails
                            </button>
                          </div>
                        </div>

                        {/* Pied de page miniature */}
                        <div
                          className="p-2.5 rounded-lg flex items-center justify-between text-white text-[9px]"
                          style={{
                            backgroundColor: formData.colors.footerBg,
                            borderRadius: formData.components.buttonRadius,
                          }}
                        >
                          <span>© 2026 Ville &amp; Collectivité PubliLoc</span>
                          <span className="opacity-80">Mentions Légales</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200 text-xxs text-slate-500">
                      💡 Les modifications de couleurs et de polices se répercutent instantanément
                      ci-dessus.
                    </div>
                  </div>
                </div>

                {/* Boutons d'action du formulaire */}
                <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditorOpen(false)}
                    disabled={isSaving}
                  >
                    Annuler
                  </Button>
                  <Button
                    id="btn-submit-theme"
                    type="submit"
                    size="sm"
                    disabled={isSaving}
                    className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white shadow-2xs"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Enregistrement...
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 mr-2" />
                        {editingThemeId ? 'Mettre à jour le thème' : 'Créer et enregistrer'}
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal de Confirmation de Suppression */}
        {themeToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
              <div className="flex items-center gap-3 text-red-600">
                <div className="p-2.5 bg-red-50 rounded-xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Confirmer la suppression
                  </h3>
                  <p className="text-xs text-slate-500">
                    Cette action est irréversible.
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Êtes-vous certain de vouloir supprimer définitivement le thème personnalisé{' '}
                <strong>« {themeToDelete.name} »</strong> (ID : <code>{themeToDelete.id}</code>) ?
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setThemeToDelete(null)}
                  disabled={isDeleting}
                >
                  Annuler
                </Button>
                <Button
                  id="btn-confirm-delete-theme"
                  size="sm"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="bg-red-600 hover:bg-red-700 text-white font-semibold shadow-2xs"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Suppression...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Supprimer définitivement
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Note informative de conformité */}
        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 text-xs flex items-start gap-3">
          <Sliders className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="leading-relaxed">
              <strong>Source de vérité en base de données :</strong> Les valeurs de charte
              graphique proviennent de la table PostgreSQL <code>themes</code> (colonne{' '}
              <code>variables_css</code> synchronisée). Les 16 thèmes institutionnels officiels
              bénéficient d&apos;une protection d&apos;intégrité par déclencheur SQL (trigger) et ne
              peuvent être supprimés.
            </p>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

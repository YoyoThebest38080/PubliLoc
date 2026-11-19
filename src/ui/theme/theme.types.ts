export interface ThemeTypography {
  headingFont: string;
  bodyFont: string;
  headingWeight: 'normal' | 'medium' | 'semibold' | 'bold' | 'extrabold' | 'black';
}

export interface ThemeComponentStyles {
  borderRadius: string;
  buttonRadius?: string;
  buttonStyle?: 'solid' | 'gradient' | 'outline';
  cardStyle?: 'bordered' | 'shadow' | 'flat';
  badgeStyle?: 'pill' | 'rounded' | 'square';
  sidebarStyle?: 'dark' | 'light' | 'colored';
  headerStyle?: string;
  footerStyle?: string;
}

export interface ThemeVariables {
  '--theme-primary': string;
  '--theme-primary-hover': string;
  '--theme-primary-light': string;
  '--theme-primary-foreground': string;
  '--theme-primary-border': string;
  '--theme-accent': string;
  '--theme-accent-light': string;
  '--theme-accent-foreground': string;
  '--theme-ring': string;
  // Nouvelles variables de couleur complètes
  '--theme-secondary': string;
  '--theme-secondary-hover': string;
  '--theme-background': string;
  '--theme-card-bg': string;
  '--theme-text-primary': string;
  '--theme-text-secondary': string;
  '--theme-border': string;
  '--theme-header-bg': string;
  '--theme-footer-bg': string;
  '--theme-footer-text': string;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  isHighContrast?: boolean;
  isDefault?: boolean;
  isDark?: boolean;
  isInstitutionnel?: boolean;
  previewColors: {
    primary: string;
    secondary?: string;
    accent: string;
    background: string;
    cardBg?: string;
    textPrimary?: string;
  };
  variables: ThemeVariables;
  typography: ThemeTypography;
  components: ThemeComponentStyles;
  municipalEntity: {
    name: string;
    department: string;
    region: string;
    tagline: string;
  };
}

export type ThemeId =
  | 'lisledabeau'
  | 'ocean'
  | 'terroirs'
  | 'moderne'
  | 'provence'
  | 'foret'
  | 'republique'
  | 'contraste'
  | 'officiel'
  | 'bleu_republicain'
  | 'ecologie_nature'
  | 'energie_citoyenne'
  | 'terracotta_patrimoine'
  | 'azur_moderne'
  | 'nuit_minerale'
  | 'ebene_or';


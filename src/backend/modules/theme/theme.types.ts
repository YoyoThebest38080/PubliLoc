import {
  ThemeComponentStyles,
  ThemeDefinition,
  ThemeTypography,
  ThemeVariables,
} from '@/src/ui/theme/theme.types';

export interface ThemeConfigDto {
  themeId: string;
  source: 'database' | 'default';
  updatedAt?: string;
  activeTheme?: ThemeDefinition;
  availableThemes?: ThemeDefinition[];
}

export interface UpdateThemeInput {
  themeId: string;
}

export interface CreateCustomThemeInput {
  id?: string;
  name: string;
  subtitle?: string;
  description?: string;
  isHighContrast?: boolean;
  isDark?: boolean;
  variables: Partial<ThemeVariables>;
  typography?: Partial<ThemeTypography>;
  components?: Partial<ThemeComponentStyles>;
  previewColors?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    background?: string;
    cardBg?: string;
    textPrimary?: string;
  };
  municipalEntity?: {
    name?: string;
    department?: string;
    region?: string;
    tagline?: string;
  };
}

export interface UpdateCustomThemeInput {
  name?: string;
  subtitle?: string;
  description?: string;
  isHighContrast?: boolean;
  isDark?: boolean;
  variables?: Partial<ThemeVariables>;
  typography?: Partial<ThemeTypography>;
  components?: Partial<ThemeComponentStyles>;
  previewColors?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    background?: string;
    cardBg?: string;
    textPrimary?: string;
  };
  municipalEntity?: {
    name?: string;
    department?: string;
    region?: string;
    tagline?: string;
  };
}



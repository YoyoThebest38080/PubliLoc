-- Migration 008 : Insertion des 8 nouveaux thèmes graphiques et institutionnels dans la table themes
-- Conformité avec les contraintes d'intégrité de commune_config.active_theme_id

INSERT INTO themes (id, nom, description, is_high_contrast, is_default, variables_css) VALUES
    ('officiel', 'Thème Officiel (Par défaut)', 'Charte communale officielle avec rose fuchsia patrimonial (#C8007D), bleu canard (#0D9488) et accent ambré (#F59E0B)', false, false, '{}'::jsonb),
    ('bleu_republicain', 'Bleu Républicain & Institutionnel', 'Inspiration républicaine et solennelle avec bleu royal (#1E40AF), bleu azur (#0284C7) et accent ambré (#D97706)', false, false, '{}'::jsonb),
    ('ecologie_nature', 'Transition Écologique & Nature', 'Alliance vivifiante d''émeraude végétale (#059669), de vert d''eau (#0D9488) et d''or solaire (#EAB308)', false, false, '{}'::jsonb),
    ('energie_citoyenne', 'Énergie Citoyenne & Dynamisme', 'Violet vibrant (#7C3AED), ocre dynamique (#F59E0B) et touche framboise (#EC4899)', false, false, '{}'::jsonb),
    ('terracotta_patrimoine', 'Terracotta & Patrimoine Dauphinois', 'Inspiration toitures dauphinoises, brique ocre (#C2410C) et pierre de taille sur fond lin chaleureux', false, false, '{}'::jsonb),
    ('azur_moderne', 'Azur Moderne & Pureté Scandinave', 'Pureté et clarté nordique avec bleu azur limpide (#0284C7), ardoise (#475569) et vert menthe (#10B981)', false, false, '{}'::jsonb),
    ('nuit_minerale', 'Nuit Minérale & Cyan Boréal', 'Ambiance nocturne contemporaine alliant ardoise foncée (#0F172A), cyan boréal éclatant (#06B6D4) et indigo (#818CF8)', false, false, '{}'::jsonb),
    ('ebene_or', 'Ébène & Or Impérial', 'Élégance prestigieuse et cérémoniale mêlant noir ébène (#18181B), or impérial chaleureux (#EAB308) et cuivre ambré (#F97316)', false, false, '{}'::jsonb)
ON CONFLICT (id) DO UPDATE SET
    nom = EXCLUDED.nom,
    description = EXCLUDED.description;

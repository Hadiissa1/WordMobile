/// Bornes appliquées à toute entrée. Les valeurs par défaut laissent une
/// grande marge aux vrais designs tout en coupant court aux fichiers piégés.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Limits {
    /// Taille maximale du texte JSON, en octets.
    pub max_bytes: usize,
    /// Profondeur maximale d'un arbre d'éléments (la racine d'un écran est au niveau 1).
    pub max_depth: usize,
    /// Nombre maximal d'éléments dans tout le design.
    pub max_elements: usize,
    /// Nombre maximal d'écrans.
    pub max_screens: usize,
    /// Nombre maximal d'entrées dans une liste ou un dictionnaire (tokens, actions...).
    pub max_entries: usize,
    /// Longueur maximale d'un texte, en caractères.
    pub max_string_chars: usize,
    /// Nombre maximal de problèmes rapportés (le reste est résumé en un seul).
    pub max_issues: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            max_bytes: 2 * 1024 * 1024,
            max_depth: 40,
            max_elements: 20_000,
            max_screens: 500,
            max_entries: 1_000,
            max_string_chars: 20_000,
            max_issues: 200,
        }
    }
}

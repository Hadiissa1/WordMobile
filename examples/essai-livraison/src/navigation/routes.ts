/** Les écrans de l'application. */
export type ScreenId =
  | 'accueil'
  | 'plat'
  | 'plat-pizza'
  | 'plat-ramen'
  | 'panier'
  | 'merci'
  | 'paiement';

export type Routes = Record<ScreenId, { transition?: 'push' | 'modal' | 'fade' | 'none'; article?: string } | undefined>;

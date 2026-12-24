import { Text } from 'react-native';

import { useAccount } from '../account';
import { font, useColors } from '../theme';

/** À la place des commandes, quand le client n'en a pas. */
export function NoOrders() {
  const c = useColors();
  const { online, signedIn, orders } = useAccount();
  if (!online || orders.length) return null;
  return <Text style={[font.body, { color: c.muted }]}>{signedIn ? 'Vous n’avez pas encore de commande.' : 'Connectez-vous pour voir vos commandes.'}</Text>;
}

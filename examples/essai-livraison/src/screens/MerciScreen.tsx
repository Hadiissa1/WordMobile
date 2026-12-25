import { StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { useNav } from '../navigation/useNav';
import { type Colors, font, space, useStyles } from '../theme';

/** Écran « Commande confirmée », dessiné dans WordMobile. */
export function MerciScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  return (
    <View testID="ok-root" style={styles.okRoot}>
      <Icon testID="ok-icon" name="check" size={64} color={c.primary} />
      <Text testID="ok-title" style={styles.okTitle}>Merci !</Text>
      <Text testID="ok-text" style={styles.okText}>
        Votre commande est confirmée. Elle arrive dans 20 à 30 minutes.
      </Text>
      <Button testID="ok-home" label="Retour aux restaurants" onPress={() => nav.go('accueil', 'fade')} />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    okRoot: {
      gap: 16,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space[5],
      backgroundColor: c.background,
      flex: 1,
    },
    okTitle: { ...font.title, color: c.text },
    okText: { ...font.body, color: c.muted },
  });

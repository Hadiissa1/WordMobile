import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet } from 'react-native';

import { keepPhoto, removePhoto, useAccount } from '../account';

const SIDE = 400;

/** Coupe au milieu, réduit, et laisse de côté ce que le téléphone écrit dans une photo (lieu, date). */
async function choose(): Promise<string | undefined> {
  const { assets } = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
  if (!assets?.[0]) return undefined;
  const whole = await ImageManipulator.manipulate(assets[0].uri).renderAsync();
  const side = Math.min(whole.width, whole.height);
  const cut = { originX: Math.floor((whole.width - side) / 2), originY: Math.floor((whole.height - side) / 2), width: side, height: side };
  const small = await ImageManipulator.manipulate(whole).crop(cut).resize({ width: SIDE, height: SIDE }).renderAsync();
  return (await small.saveAsync({ base64: true, compress: 0.85, format: SaveFormat.JPEG })).base64;
}

type Props = { radius?: number; children: ReactNode };

/** Les initiales du client connecté, ou sa photo. On les touche pour la choisir ou l'enlever. */
export function ProfilePhoto({ radius = 0, children }: Props) {
  const { signedIn, photo } = useAccount();
  if (!signedIn) return <>{children}</>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Retirer votre photo' : 'Choisir votre photo'} onPress={() => void (photo ? removePhoto() : keepPhoto(choose))}>
      {children}
      {photo ? <Image source={{ uri: photo }} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} /> : null}
    </Pressable>
  );
}

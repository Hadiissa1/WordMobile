import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colors, darkColors, motion, radius, space } from '../src/theme/tokens';

// Étape 6 : le profil de projet d'exemple (ce que Claude Code enverrait à
// WordMobile avec push_project_profile) doit décrire fidèlement cette démo.
const ROOT = join(__dirname, '..');
const profile = JSON.parse(
  readFileSync(join(ROOT, '..', '..', 'examples', 'projects', 'demo-react-native.project.json'), 'utf8'),
);

describe('profil de projet de la démo', () => {
  it('vise React Native', () => {
    expect(profile.format).toBe('wordmobile-project-profile/1');
    expect(profile.target).toBe('react-native');
  });

  it('cite des fichiers qui existent', () => {
    const files: string[] = [
      ...profile.detected_from,
      ...profile.theme.files,
      ...profile.components.map((c: { file: string }) => c.file),
    ];
    for (const file of files) {
      expect([file, existsSync(join(ROOT, file))]).toEqual([file, true]);
    }
  });

  it('chaque composant est exporté par son fichier', () => {
    for (const c of profile.components as { name: string; file: string }[]) {
      const source = readFileSync(join(ROOT, c.file), 'utf8');
      expect([c.name, source.includes(`export function ${c.name}`)]).toEqual([c.name, true]);
    }
  });

  it('porte les vrais tokens du thème', () => {
    const t = profile.theme.tokens;
    expect(t.color).toEqual(colors);
    expect({ ...t.color, ...t.dark.color }).toEqual(darkColors);
    expect(t.space).toEqual([...space]);
    expect(t.radius).toEqual(radius);
    expect(t.motion).toEqual(motion);
  });
});

import { colors, darkColors, fontFamily, motion, radius, space, typography } from '../src/theme/tokens';
import { design } from '../test-utils/design';

// Les tokens de la démo doivent rester exactement ceux du design.
describe('tokens', () => {
  const t = design.tokens;

  it('couleurs claires et sombres', () => {
    expect(colors).toEqual(t.color);
    expect(darkColors).toEqual({ ...t.color, ...t.dark.color });
  });

  it('espacements et rayons', () => {
    expect([...space]).toEqual(t.space);
    expect(radius).toEqual(t.radius);
  });

  it('typographie : taille, graisse, hauteur de ligne et fichier de police', () => {
    expect(fontFamily).toBe(t.font.family);
    const weightNames: Record<number, string> = { 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold' };
    for (const [name, v] of Object.entries(t.font.variants) as [string, { size: number; weight: number; lineHeight?: number }][]) {
      const actual = typography[name as keyof typeof typography] as {
        fontFamily: string;
        fontSize: number;
        fontWeight: string;
        lineHeight?: number;
      };
      expect(actual).toBeDefined();
      expect(actual.fontSize).toBe(v.size);
      expect(actual.fontWeight).toBe(String(v.weight));
      expect(actual.lineHeight).toBe(v.lineHeight);
      expect(actual.fontFamily).toBe(`${t.font.family}_${v.weight}${weightNames[v.weight]}`);
    }
    expect(Object.keys(typography).sort()).toEqual(Object.keys(t.font.variants).sort());
  });

  it('animations', () => {
    expect(motion).toEqual(t.motion);
  });
});

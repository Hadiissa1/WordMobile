import { fireEvent, render, screen as rtl } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { HomeScreen } from '../src/screens/HomeScreen';
import { screen, walk, type Node } from '../test-utils/design';

const metrics = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

async function renderHome() {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <HomeScreen />
    </SafeAreaProvider>,
  );
}

const home = screen('home');

describe("écran Accueil, comparé au design", () => {
  it('contient chaque élément du design (même id)', async () => {
    await renderHome();
    const ids: string[] = [];
    walk(home, (n) => ids.push(n.id));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) {
      expect(await rtl.findByTestId(id)).toBeTruthy();
    }
  });

  it('affiche tous les textes du design', async () => {
    await renderHome();
    const texts: string[] = [];
    const placeholders: string[] = [];
    walk(home, (n: Node) => {
      if (n.type === 'text') texts.push(n.content);
      if (n.type === 'button') texts.push(n.label);
      if (n.type === 'header') texts.push(n.title);
      if (n.type === 'tabbar') n.tabs.forEach((tab: { label: string }) => texts.push(tab.label));
      if (n.type === 'input' && n.placeholder) placeholders.push(n.placeholder);
    });
    for (const text of texts) {
      expect(await rtl.findByText(text)).toBeTruthy();
    }
    for (const p of placeholders) {
      expect(rtl.getByPlaceholderText(p)).toBeTruthy();
    }
  });

  it("garde le même nombre d'onglets et l'onglet actif du design", async () => {
    await renderHome();
    let tabbar: Node | undefined;
    walk(home, (n) => {
      if (n.type === 'tabbar') tabbar = n;
    });
    const tabs = rtl.getAllByRole('tab');
    expect(tabs).toHaveLength(tabbar!.tabs.length);
    expect(tabs[tabbar!.active].props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(tabs[2]);
    expect(rtl.getAllByRole('tab')[2].props.accessibilityState).toEqual({ selected: true });
  });

  it("donne une description aux images (alt du design)", async () => {
    await renderHome();
    walk(home, (n) => {
      if (n.type === 'image') {
        expect(rtl.getByTestId(n.id).props.accessibilityLabel).toBe(n.alt);
      }
    });
  });
});

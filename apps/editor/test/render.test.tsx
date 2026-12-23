import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { resolveColor, resolveFont, resolveSize } from "../src/model/tokens";
import type { Element } from "../src/model/types";
import { ScreenView } from "../src/render/Renderer";
import { shopyline } from "./helpers";

describe("aperçu", () => {
  const d = shopyline();

  it("résout les tokens, avec les couleurs sombres", () => {
    expect(resolveColor(d.tokens, "color.surface", "light")).toBe("#FFFFFF");
    expect(resolveColor(d.tokens, "color.surface", "dark")).toBe("#1F2937");
    expect(resolveColor(d.tokens, "color.primary", "dark")).toBe("#FF6B00"); // pas de variante sombre : la claire
    expect(resolveColor(d.tokens, "#123", "light")).toBe("#123");
    expect(resolveColor(d.tokens, "color.inconnue", "light")).toBeUndefined();
    expect(resolveSize(d.tokens, "space.4")).toBe(16);
    expect(resolveSize(d.tokens, "radius.full")).toBe(999);
    expect(resolveSize(d.tokens, "space.04")).toBeUndefined();
    expect(resolveFont(d.tokens, "font.title")).toEqual({ size: 24, weight: 700, lineHeight: 32 });
  });

  it("affiche chaque écran de l'exemple ShopyLine", () => {
    for (const s of d.screens) {
      const { container, unmount } = render(<ScreenView root={s.root} tokens={d.tokens} theme="light" />);
      const ids = [...container.querySelectorAll("[data-wm-id]")].map((e) => e.getAttribute("data-wm-id"));
      expect(ids[0]).toBe(s.root.id);
      expect(ids.length).toBeGreaterThan(3);
      unmount();
    }
  });

  it("applique les tokens au rendu", () => {
    const { container } = render(<ScreenView root={d.screens[0].root} tokens={d.tokens} theme="dark" />);
    const promo = container.querySelector<HTMLElement>('[data-wm-id="promo"]')!;
    expect(promo.style.background).toBe("rgb(255, 107, 0)");
    expect(promo.style.borderRadius).toBe("20px");
    const hello = container.querySelector<HTMLElement>('[data-wm-id="hello"]')!;
    expect(hello.textContent).toBe("Bonjour Hadi");
    expect(hello.style.fontSize).toBe("24px");
    expect(hello.style.color).toBe("rgb(249, 250, 251)"); // color.text en sombre
  });

  it("ne charge jamais d'image externe", () => {
    const root = { id: "r", type: "column" as const, children: [{ id: "img", type: "image" as const, alt: "Photo", src: "https://tracker.example/pixel.png" }] };
    const { container } = render(<ScreenView root={root} tokens={d.tokens} theme="light" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toMatch(/\ssrc=|srcset=|url\(/);
    expect(container.textContent).toContain("Photo");
  });

  it("le texte du design n'est jamais interprété comme du HTML", () => {
    const root = { id: "r", type: "column" as const, children: [{ id: "t", type: "text" as const, content: '<img src=x onerror="alert(1)">' }] };
    const { container } = render(<ScreenView root={root} tokens={d.tokens} theme="light" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img");
  });

  it("n'écrase pas les enfants d'une zone qui défile", () => {
    const d = shopyline();
    const root: Element = {
      id: "zone", type: "column", scroll: true,
      children: [
        { id: "filtres", type: "row", scroll: true, children: [{ id: "puce", type: "button", label: "Tout" }] },
        { id: "reste", type: "column", style: { flex: 1 }, children: [] },
      ],
    };
    const { container } = render(<ScreenView root={root} tokens={d.tokens} theme="light" />);
    const el = (id: string) => container.querySelector<HTMLElement>(`[data-wm-id="${id}"]`)!;
    expect(el("filtres").style.flexShrink).toBe("0");
    expect(el("puce").style.flexShrink).toBe("0");
    expect(el("reste").style.flex).toContain("1 1 0");
  });
});

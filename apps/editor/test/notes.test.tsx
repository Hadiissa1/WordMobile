import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { applyProposal } from "../src/model/ai";
import { diffScreens } from "../src/model/history";
import { addNote, countOpen, MAX_NOTE_CHARS, MAX_NOTES, replaceNote, screenNotes } from "../src/model/notes";
import { duplicateElement, findById, moveElementTo, updateElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const withRoot = (d: Design, root: Element): Design => ({ ...d, screens: d.screens.map((s, i) => (i === 0 ? { ...s, root } : s)) });

describe("notes d'un écran", () => {
  const d = shopyline();
  const root = d.screens[0].root;

  it("s'ajoutent, se règlent et se retirent sans laisser de champ vide", () => {
    let r = addNote(root, "promo", "  Plus visible  ");
    const note = findById(r, "promo")!.notes![0];
    expect(note).toEqual({ text: "Plus visible" });
    r = replaceNote(r, "promo", note, { ...note, done: true });
    expect([screenNotes(r).length, countOpen(r)]).toEqual([1, 0]);
    expect(validateDesign(withRoot(d, r)).ok).toBe(true);
    r = replaceNote(r, "promo", findById(r, "promo")!.notes![0], null);
    expect(r).toEqual(root);
    // Note disparue entre-temps (annulation) : rien ne change.
    expect(replaceNote(r, "promo", note, null)).toBe(r);
    expect(addNote(root, "promo", "  ")).toBe(root);
  });

  it("tiennent dans les bornes du validateur", () => {
    let r = root;
    for (let i = 0; i < MAX_NOTES + 3; i++) r = addNote(r, "promo", "x".repeat(MAX_NOTE_CHARS));
    expect(findById(r, "promo")!.notes).toHaveLength(MAX_NOTES);
    expect(validateDesign(withRoot(d, r)).ok).toBe(true);
    const more = updateElement(r, "promo", { notes: [...findById(r, "promo")!.notes!, { text: "x" }] });
    expect(validateDesign(withRoot(d, more)).ok).toBe(false);
  });

  it("suivent l'élément déplacé, pas sa copie", () => {
    const r = addNote(root, "promo-title", "Plus court");
    expect(findById(moveElementTo(r, "promo-title", "content", 0), "promo-title")!.notes).toHaveLength(1);
    const copy = duplicateElement(r, "promo")!;
    expect(countOpen(copy.root)).toBe(1);
    expect(countOpen(findById(copy.root, copy.newId)!)).toBe(0);
  });

  it("restent en place quand l'IA restyle l'élément", () => {
    // Note écrite pendant que l'IA réfléchissait : la proposition ne la connaît pas.
    const now = withRoot(d, addNote(root, "promo-title", "Plus court"));
    const element = { ...findById(root, "promo")!, notes: [{ text: "Ancienne" }] } as Element;
    const r = applyProposal(now, { tokens: {}, screen_id: "home", element, changes: [] });
    if (!r.ok) throw new Error(r.reason);
    const after = r.design.screens[0].root;
    expect(screenNotes(after).map((n) => [n.el.id, n.note.text])).toEqual([["promo-title", "Plus court"]]);
  });

  it("apparaissent dans l'historique", () => {
    const b = withRoot(d, addNote(root, "promo", "Plus visible"));
    const [change] = diffScreens({ screen: d.screens[0], tokens: d.tokens }, { screen: b.screens[0], tokens: b.tokens }).elements;
    expect(change.texts).toEqual(["notes : aucune → 1 à faire"]);
  });
});

describe("onglet Notes", () => {
  beforeEach(() => localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: null })));
  async function open() {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
  }
  const write = (label: string | RegExp, text: string) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la note" }));
  };
  const items = (name: string) => within(screen.getByRole("list", { name })).getAllByRole("listitem");

  it("pose une note sur l'élément sélectionné, la règle et la rouvre", async () => {
    await open();
    write(/Note sur tout l'écran/, "Plus d'air");
    fireEvent.click(document.querySelector('.phone [data-wm-id="promo"]')!);
    write(/Note sur : Carte promo/, "Plus visible");
    expect(items("Notes à faire").map((li) => li.querySelector("p")!.textContent)).toEqual(["Plus d'air", "Plus visible"]);
    expect(screen.getByRole("tab", { name: "Notes (2)" })).toBeTruthy();
    expect(screen.getByText(/Design valide/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mettre ce design en ligne" })).toBeTruthy();

    fireEvent.click(within(items("Notes à faire")[1]).getByRole("button", { name: "✓ Réglée" }));
    expect(items("Notes à faire")).toHaveLength(1);
    expect(document.querySelectorAll(".phone .wm-notes")).toHaveLength(1);
    fireEvent.click(within(items("Notes réglées")[0]).getByRole("button", { name: "Rouvrir" }));
    expect(items("Notes à faire")).toHaveLength(2);
  });

  it("modifie et supprime une note, et Annuler la retrouve", async () => {
    await open();
    write(/Note sur tout l'écran/, "Plus d'air");
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    fireEvent.change(screen.getByLabelText("Texte de la note"), { target: { value: "Beaucoup plus d'air" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    expect(items("Notes à faire")[0].textContent).toContain("Beaucoup plus d'air");
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(screen.getByText("Aucune note à faire sur cet écran.")).toBeTruthy();
    fireEvent.click(screen.getByTitle("Annuler (Ctrl+Z)"));
    expect(items("Notes à faire")[0].textContent).toContain("Beaucoup plus d'air");
  });

  it("la pastille ouvre l'onglet, et les autres écrans annoncent leurs notes", async () => {
    await open();
    fireEvent.click(document.querySelector('.phone [data-wm-id="promo"]')!);
    write(/Note sur : Carte promo/, "Plus visible");
    fireEvent.click(screen.getByRole("tab", { name: "Propriétés" }));
    fireEvent.click(screen.getByRole("button", { name: "1 note à faire" }));
    expect(screen.getByRole("tab", { name: "Notes (1)" }).getAttribute("aria-selected")).toBe("true");
    const [home, login] = shopyline().screens;
    fireEvent.click(screen.getByRole("button", { name: login.name }));
    fireEvent.click(screen.getByRole("button", { name: `${home.name} (1)` }));
    expect(items("Notes à faire")).toHaveLength(1);
  });
});

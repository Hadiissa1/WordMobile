import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeGitHub } from "../e2e/fake-github.mjs";
import type { ApiClient } from "../src/api/client";
import { Auth, readAuthConfig } from "../src/auth/session";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { sendToGitHub } from "../src/codegen/github";
import { zip } from "../src/codegen/zip";
import { altOf, freeName, photoName, photoTarget, placedPhotos, placePhoto, plainName, renamePhoto } from "../src/model/photoFiles";
import { TEMPLATES } from "../src/model/templates";
import { findById } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import type { Box } from "../src/model/zone";
import { missingPhotos, withPhotos } from "../src/photos/export";
import { PhotoFolder, photos, type Photo } from "../src/photos/folder";
import { loadPhotos, sendPhotos } from "../src/photos/online";
import { importPhotos, PhotoError } from "../src/photos/prepare";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const photo = (name: string, mark = name): Photo => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, ...new TextEncoder().encode(mark)]);
  return { name, type: name.endsWith("png") ? "image/png" : "image/jpeg", width: 800, height: 600, bytes, sha256: `sha-${mark}` };
};
const shop = () => TEMPLATES.find((t) => t.id === "ecommerce")!.make("iphone-15");
const firstImage = (el: Element): Element | null => {
  if (el.type === "image") return el;
  for (const c of "children" in el ? el.children : []) {
    const found = firstImage(c);
    if (found) return found;
  }
  return null;
};
/** La boutique, avec « pizza.jpg » dans sa première image. */
const withPizza = (): { design: Design; id: string } => {
  const design = shop();
  const { id } = firstImage(design.screens[0].root)!;
  const { root } = placePhoto(design.screens[0].root, design.tokens, photo("pizza.jpg"), { kind: "replace", id })!;
  return { design: { ...design, screens: design.screens.map((s, i) => (i ? s : { ...s, root })) }, id };
};

describe("noms des photos", () => {
  it("un nom sûr, lisible et libre", () => {
    expect(plainName("Pizza Été 2.JPG")).toBe("pizza-ete-2");
    expect(plainName("../../secret.png")).toBe("secret");
    expect(plainName("写真.jpg")).toBe("photo");
    expect(freeName("Pizza.jpg", "jpg", new Set(["pizza.jpg", "pizza-2.jpg"]))).toBe("pizza-3.jpg");
    expect(photoName("photos/pizza.jpg")).toBe("pizza.jpg");
    for (const bad of [undefined, "pizza.jpg", "photos/../a.jpg", "photos/a.svg", "photos/A.jpg", "https://x.test/photos/a.jpg"]) expect(photoName(bad)).toBeNull();
  });

  it("la description part du nom, sauf si un appareil l'a donné", () => {
    expect(altOf("pizza-maison.jpg")).toBe("Pizza maison");
    for (const n of ["img-2041.jpg", "dsc0012.jpg", "20261225.jpg"]) expect(altOf(n)).toBe("Photo");
  });
});

describe("l'endroit choisi", () => {
  const box = (id: string, parent: string | null, [left, top, width, height]: number[], container = false): Box => ({ id, parent, container, row: false, rect: { left, top, width, height } });
  const root = { id: "page", type: "column", children: [{ id: "titre", type: "text", text: "a" }, { id: "image", type: "image", alt: "b" }] } as unknown as Element;
  const boxes = [box("page", null, [0, 0, 400, 800], true), box("titre", "page", [20, 20, 360, 60]), box("image", "page", [20, 100, 360, 200])];

  it("sur une image : elle est remplacée ; entre deux éléments : une nouvelle image", () => {
    expect(photoTarget(root, boxes, 200, 200)).toEqual({ kind: "replace", id: "image" });
    expect(photoTarget(root, boxes, 200, 90)).toEqual({ kind: "place", place: { parentId: "page", afterId: "titre" } });
    // Tout au bord de l'image, on vise l'espace à côté.
    expect(photoTarget(root, boxes, 200, 103)).toEqual({ kind: "place", place: { parentId: "page", afterId: "titre" } });
    expect(photoTarget(root, boxes, 200, 700)).toEqual({ kind: "place", place: { parentId: "page", afterId: "image" } });
    expect(photoTarget(root, [], 1, 1)).toBeNull();
  });

  it("la nouvelle image a la forme de la photo, et le design reste valide", () => {
    const design = shop();
    const page = design.screens[0].root;
    const r = placePhoto(page, design.tokens, photo("pizza-maison.jpg"), { kind: "place", place: { parentId: page.id, afterId: null } })!;
    expect(findById(r.root, r.id)).toMatchObject({ type: "image", src: "photos/pizza-maison.jpg", alt: "Pizza maison", style: { height: 263 } });
    expect(validateDesign({ ...design, screens: [{ ...design.screens[0], root: r.root }, ...design.screens.slice(1)] }).issues).toEqual([]);
    expect(placePhoto(page, design.tokens, photo("a.jpg"), { kind: "replace", id: "parti" })).toBeNull();
  });

  it("changer le nom ou retirer suit partout, sans toucher au reste", () => {
    const { design, id } = withPizza();
    expect(placedPhotos(design)).toEqual(new Map([["pizza.jpg", 1]]));
    expect(placedPhotos(renamePhoto(design, "pizza.jpg", "margherita.jpg"))).toEqual(new Map([["margherita.jpg", 1]]));
    expect(findById(renamePhoto(design, "pizza.jpg", null).screens[0].root, id)).not.toHaveProperty("src");
    expect(renamePhoto(design, "autre.jpg", null)).toBe(design);
  });
});

describe("dossier des photos", () => {
  const file = (name: string) => new File(["x"], name);
  const prepare = async (f: File) => {
    if (f.name.endsWith(".txt")) throw new PhotoError(`« ${f.name} » n'est pas une image lisible (JPEG, PNG, WebP).`);
    const { name: _, ...rest } = photo("x.jpg", f.name);
    return rest;
  };

  it("importe, reconnaît une photo déjà là, dit ce qui n'en est pas une", async () => {
    const folder = new PhotoFolder(false);
    const r = await importPhotos(folder, [file("Pizza.jpg"), file("notes.txt"), file("Pâtes.jpg")], prepare);
    expect(folder.list().map((p) => p.name)).toEqual(["pizza.jpg", "pates.jpg"]);
    expect(r.problems).toEqual(["« notes.txt » n'est pas une image lisible (JPEG, PNG, WebP)."]);
    expect((await importPhotos(folder, [file("Pizza.jpg")], prepare)).same).toHaveLength(1);
    const many = await importPhotos(folder, Array.from({ length: 50 }, (_, i) => file(`p${i}.jpg`)), prepare);
    expect(folder.list()).toHaveLength(40);
    expect(many.problems.join()).toContain("plein");
  });

  it("Annuler ramène une photo retirée, et son ancien nom", () => {
    const folder = new PhotoFolder(false);
    folder.add(photo("pizza.jpg"));
    folder.remove("pizza.jpg");
    expect([...folder.removed()]).toEqual(["pizza.jpg"]);
    folder.revive(new Map([["pizza.jpg", 1]]));
    expect(folder.find("pizza.jpg")).toBeTruthy();
    expect(folder.removed().size).toBe(0);
    folder.rename("pizza.jpg", "margherita.jpg");
    folder.revive(new Map([["pizza.jpg", 1]]));
    expect(folder.list().map((p) => p.name)).toEqual(["pizza.jpg"]);
  });

  it("n'envoie que ce qui a changé, et retire en ligne ce qui l'a été ici", async () => {
    const online = new Map([["vieille.jpg", photo("vieille.jpg")], ["pizza.jpg", photo("pizza.jpg")], ["d-un-autre.jpg", photo("d-un-autre.jpg")]]);
    const did: string[] = [];
    const api = {
      photos: async () => [...online.values()],
      photo: async (_: string, name: string) => ({ arrayBuffer: async () => online.get(name)!.bytes.buffer }),
      savePhoto: async (_: string, p: Photo) => void (did.push(`+${p.name}`), online.set(p.name, p)),
      deletePhoto: async (_: string, name: string) => void (did.push(`-${name}`), online.delete(name)),
    } as unknown as ApiClient;
    const folder = new PhotoFolder(false);
    expect(await loadPhotos(api, "p", folder, () => true)).toBe(0);
    expect(folder.list()).toHaveLength(3);
    // Rien de neuf : rien ne part.
    await sendPhotos(api, "p", folder, true);
    expect(did).toEqual([]);
    folder.remove("vieille.jpg");
    folder.add(photo("neuve.jpg"));
    await sendPhotos(api, "p", folder, false);
    expect(did).toEqual(["+neuve.jpg"]);
    await sendPhotos(api, "p", folder, true);
    expect(did).toEqual(["+neuve.jpg", "-vieille.jpg"]);
    expect(online.has("d-un-autre.jpg")).toBe(true);
    // Un autre projet ouvert pendant la lecture n'en reçoit pas les photos.
    const other = new PhotoFolder(false);
    await loadPhotos(api, "p", other, () => false);
    expect(other.list()).toEqual([]);
  });
});

describe("photos dans l'application créée", () => {
  const PATHS: Record<string, string> = { "react-native": "photos/pizza.jpg", flutter: "photos/pizza.jpg", swiftui: "App/Photos/pizza.jpg", "jetpack-compose": "app/src/main/assets/photos/pizza.jpg" };

  it("chaque langage reçoit la vraie photo, et son écran la montre", async () => {
    const { design } = withPizza();
    const pizza = photo("pizza.jpg");
    for (const { id } of CODE_TARGETS) {
      const plain = generateProject(design, id);
      expect(missingPhotos(plain), id).toEqual(["pizza.jpg"]);
      const fake = async () => new Uint8Array([1]);
      const project = await withPhotos(plain, (n) => (n === "pizza.jpg" ? pizza : null), fake);
      expect(project.files.find((f) => f.path === PATHS[id])?.bytes, id).toBe(pizza.bytes);
      expect(project.files.some((f) => f.screenId && f.content.includes("photos/pizza.jpg")), id).toBe(true);
      // Une photo perdue ne bloque pas l'application : un carré gris la remplace.
      expect((await withPhotos(plain, () => null, fake)).files.find((f) => f.photo === "pizza.jpg")!.bytes![0], id).toBe(0x89);
      expect(generateProject(shop(), id).files.some((f) => f.photo && !f.sample), id).toBe(false);
    }
  });

  it("l'archive et GitHub gardent les octets de la photo", async () => {
    const pizza = photo("pizza.jpg");
    const project = await withPhotos(generateProject(withPizza().design, "react-native"), () => pizza, async () => pizza.bytes);
    const archive = zip(project.files);
    expect(Buffer.from(archive).includes(Buffer.from(pizza.bytes))).toBe(true);

    const gh = new FakeGitHub();
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const { status, body } = gh.handle(init.method!, url, new Headers(init.headers).get("authorization"), init.body ? JSON.parse(init.body as string) : undefined);
      return new Response(JSON.stringify(body), { status });
    });
    await sendToGitHub("moi/mon-app", "github_pat_bon", project, "Ma boutique");
    const there = gh.files(gh.pulls[0].head.ref)["photos/pizza.jpg"] as unknown as Uint8Array;
    expect([...there]).toEqual([...pizza.bytes]);
    expect(await sendToGitHub("moi/mon-app", "github_pat_bon", project, "Ma boutique")).toMatchObject({ changed: 0 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("onglet Photos", () => {
  beforeEach(() => photos.open([photo("pizza-maison.jpg"), photo("logo.png")]));
  afterEach(() => photos.open([]));

  const draft = () => JSON.parse(localStorage.getItem("wordmobile.draft.v1") ?? "null")?.design as Design | undefined;
  const imageIn = () => document.querySelector<HTMLElement>('.phone [data-wm-type="image"]')!;
  function open() {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: null }));
    render(<App auth={new Auth(readAuthConfig({}))} />);
    fireEvent.click(screen.getByRole("tab", { name: "Photos" }));
  }

  it("une image choisie reçoit la photo touchée ; Annuler l'enlève", async () => {
    open();
    const image = imageIn();
    const id = image.dataset.wmId!;
    fireEvent.click(image);
    fireEvent.click(screen.getByRole("button", { name: "Choisir la photo" }));
    expect(screen.getByText(/Choisissez la photo pour/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Poser la photo pizza-maison.jpg" }));
    expect(document.querySelectorAll(".phone .wm-own-photo")).toHaveLength(1);
    expect(screen.getByText("Posée")).toBeTruthy();
    await waitFor(() => expect(findById(draft()!.screens[0].root, id)).toMatchObject({ src: "photos/pizza-maison.jpg" }));
    fireEvent.click(screen.getByRole("button", { name: /^Annuler/ }));
    expect(document.querySelector(".phone .wm-own-photo")).toBeNull();
  });

  it("change le nom, puis retire la photo du dossier et de l'écran", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Changer le nom de pizza-maison.jpg" }));
    const input = screen.getByLabelText("Nouveau nom de pizza-maison.jpg");
    fireEvent.change(input, { target: { value: "Ma Margherita" } });
    fireEvent.blur(input);
    expect(photos.find("ma-margherita.jpg")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retirer ma-margherita.jpg du dossier" }));
    expect(photos.list().map((p) => p.name)).toEqual(["logo.png"]);
  });
});

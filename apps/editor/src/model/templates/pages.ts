/** Les pages que beaucoup de modèles partagent : partage, alertes, réglages, formulaire, fin d'une action. */
import type { Kit, TemplateSpec } from "./kit";

type Page = TemplateSpec["screens"][number];
type Notice = [title: string, when: string, icon: string, to: string];

/** S'ouvre depuis le bas ; chaque ligne referme la page. */
export const sharePage = (): Page => [
  "share", "Partager", (k) => ({
    header: { title: "Partager", back: true },
    body: [k.list("moyens de partage", [k.item("Envoyer par message", "À un contact", { icon: "chat", back: true }), k.item("Envoyer par e-mail", "Avec le lien", { icon: "mail", back: true }), k.item("Copier le lien", "Pour le coller ailleurs", { icon: "share", back: true })])],
  }),
];

export const noticesPage = (...notices: Notice[]): Page => [
  "notifications", "Notifications", (k) => ({
    header: { title: "Notifications", back: true },
    body: [k.list("notifications", notices.map(([title, when, icon, to]) => k.item(title, when, { icon, to })))],
  }),
];

/** Des réglages qui se choisissent au toucher. */
export const settingsPage = (id: string, title: string, settings: [label: string, options: string[]][], more: (k: Kit) => ReturnType<Kit["button"]>[] = () => []): Page => [
  id, title, (k) => ({ header: { title, back: true }, body: [...settings.map(([label, options]) => k.choice(label, options)), ...more(k)] }),
];

/** Un formulaire ouvert depuis le bas ; le bouton principal mène à `to`, sinon il referme. */
export const formPage = (id: string, title: string, fields: [label: string, placeholder: string, kind?: "text" | "email" | "password" | "number"][], submit: string, to?: string): Page => [
  id, title, (k) => ({
    header: { title, back: true },
    body: fields.map((f) => k.field(...f)),
    footer: [k.button(submit, to ? { to } : { back: true })],
  }),
];

export const donePage = (id: string, name: string, title: string, text: string, next: [label: string, to: string]): Page => [
  id, name, (k) => ({
    body: [k.col([k.badge("check", { size: 88 }), k.title(title), { ...k.body(text, "muted") }], { role: "confirmation", gap: 4, align: "center", style: { padding: { y: "space.7" } } }), k.button(next[0], { to: next[1] })],
  }),
];

/** Une discussion : le message tapé s'ajoute à la fin. */
export const chatPage = (id: string, name: string, title: string, received: string, placeholder = "Écrire un message"): Page => [
  id, name, (k) => ({
    header: { title, back: true },
    body: [k.bubble(received)],
    footer: [k.row([{ id: k.id("champ-message"), type: "input", kind: "text", placeholder, style: { flex: 1, bg: "color.background", radius: "radius.full" } }, k.icon("send", { color: "primary" })], { role: "saisie du message" })],
  }),
];

export const callPage = (title: string): Page => [
  "call", "Appel", (k) => ({
    header: { title: "Appel", back: true },
    body: [k.col([k.badge("phone", { size: 96 }), k.title(title), k.cap("Appel en cours", "success")], { role: "appel", gap: 3, align: "center", style: { padding: { y: "space.7" } } })],
    footer: [k.button("Raccrocher", { icon: "phone", back: true })],
  }),
];

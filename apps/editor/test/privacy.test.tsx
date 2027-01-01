import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PrivacyPage } from "../src/ui/PrivacyPage";

it("dit ce qui est gardé, et à qui écrire", () => {
  render(<PrivacyPage contact="contact@exemple.fr" />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Confidentialité");
  expect(screen.getByRole("heading", { name: "La connexion avec Google" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "contact@exemple.fr" }).getAttribute("href")).toBe("mailto:contact@exemple.fr");
});

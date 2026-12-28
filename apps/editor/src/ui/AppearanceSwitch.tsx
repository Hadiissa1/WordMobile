/** Le petit bouton soleil et lune : WordMobile en clair ou en nuit. */
import { setAppearance, useAppearance } from "../model/appearance";
import { UiIcon } from "./Brand";

export function AppearanceSwitch() {
  const night = useAppearance() === "dark";
  return (
    <button type="button" role="switch" className="appearance" aria-checked={night} aria-label="Mode nuit" title={night ? "Passer en mode clair" : "Passer en mode nuit"} onClick={() => setAppearance(night ? "light" : "dark")}>
      <span className="appearance-thumb" aria-hidden="true" />
      <UiIcon name="sun" size={17} />
      <UiIcon name="moon" size={17} />
    </button>
  );
}

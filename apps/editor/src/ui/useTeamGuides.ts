/** Les guides de techno ajoutés par les équipes de la personne (étape 21). */
import { useCallback, useEffect, useState } from "react";
import { explain, type ApiClient, type Org } from "../api/client";
import { isReadable, type TeamGuide } from "../model/targetCatalog";

export interface TeamGuides {
  items: TeamGuide[];
  orgs: Org[];
  error: string | null;
  reload: () => void;
}

/** `who` : la personne connectée ; rien n'est lu sans elle, ni avant `active`. */
export function useTeamGuides(api: ApiClient, who: string | undefined, active: boolean): TeamGuides {
  const [state, setState] = useState<{ items: TeamGuide[]; orgs: Org[]; error: string | null }>({ items: [], orgs: [], error: null });
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => setState({ items: [], orgs: [], error: null }), [who]);
  useEffect(() => {
    if (!who || !active) return;
    let alive = true;
    (async () => {
      const orgs = await api.orgs();
      const lists = await Promise.all(orgs.map(async (org) => (await api.teamTargets(org.id)).filter((t) => isReadable(t.profile)).map((stored) => ({ org, stored }))));
      if (alive) setState({ items: lists.flat(), orgs, error: null });
    })().catch((e) => alive && setState((s) => ({ ...s, error: explain(e) })));
    return () => {
      alive = false;
    };
  }, [api, who, active, round]);
  return { ...state, reload };
}

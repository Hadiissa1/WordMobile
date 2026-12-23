/**
 * Les modèles de départ proposés à l'ouverture d'un projet. Chacun est un
 * design complet : son thème clair et sombre, plusieurs écrans déjà reliés
 * (onglet Parcours) et des textes d'exemple à remplacer.
 */
import { ecommerce, food, realEstate, travel } from "./commerce";
import { fitness, health, learning } from "./life";
import { messaging, music, social } from "./social";
import { aiAgent, banking, saas, tasks } from "./work";
import type { Template } from "./kit";

export type { Template };

export const TEMPLATES: Template[] = [ecommerce, aiAgent, saas, social, messaging, food, banking, tasks, fitness, travel, learning, health, music, realEstate];

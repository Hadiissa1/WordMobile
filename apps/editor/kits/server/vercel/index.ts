// Vercel trouve ce fichier tout seul et sert l'application exportée.
import { Hono } from 'hono';

import api from './app.js';

const app = new Hono();
app.route('/', api);

export default app;

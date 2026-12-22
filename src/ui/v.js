/* The screens (V), pop-up sheets (SH) and job tabs (J), filled in by the files next to this one. */
import { link } from './draw.js';
export const V = {}, SH = {}, J = {};
export const gone = (r, t) => `<div class="s20"><h1>That is not here any more</h1><div>${link(r, 'Back to ' + t, '')}</div></div>`;

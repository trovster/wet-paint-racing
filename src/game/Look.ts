import { SHEET } from '../sim/Path.ts'
import { HIDE, THICK, rgb } from './Paint.ts'

/** Colours are mixed as they appear on screen, like paint, so a hex value here is the colour you see. */
export const PAPER = '#f8f1de', DARK_PAPER = '#26344d'
export const uniform = <T>(value: T) => ({ value })
export const paper = (dark: boolean) => uniform(rgb(dark ? DARK_PAPER : PAPER))

/** GLSL that puts paint on paper. `ink` is what the paint soaks up, from 0 to 1. */
export const LAY = `
const vec2 SHEET = vec2(${SHEET.w}., ${SHEET.h}.);
uniform sampler2D noise; uniform float dark;
/** Watercolour stains what's below it. Gouache is pale and covers it. */
vec3 lay(vec3 below, vec3 ink) {
  if (dark < .5) return below * exp(-ink * ${THICK.toFixed(1)});
  float most = max(ink.r, max(ink.g, ink.b)), cover = clamp(most * 2.7, 0., 1.);
  return mix(below, mix(exp(-ink / max(most, .02) * 2.2), vec3(1.), .3), cover * .96);
}
/** What there is to lay at a spot, from both layers of paint. The noise keeps edges sharp, however close you are. The last number is how wet it is. */
uniform sampler2D dry; uniform sampler2D wet;
vec4 paintAt(vec2 p) {
  vec2 at = (p + (texture2D(noise, p / 2.3 + .37).rg - .5) * .09) / SHEET;
  // From far away one pixel covers several of the paint's, so take four or the thin lines turn into dots.
  vec2 f = min(fwidth(p) / SHEET * .28, .001), g = vec2(f.x, -f.y);
  vec4 w = texture2D(wet, at), s = (texture2D(dry, at + f) + texture2D(dry, at - f) + texture2D(dry, at + g) + texture2D(dry, at - g)) * .25;
  float there = clamp(max(w.r, max(w.g, w.b)) * 2.4, 0., 1.);
  return vec4(s.rgb * (1. - ${HIDE} * there) + w.rgb * (1. + .1 * w.a), w.a);
}
/** How far a painted edge wanders (m), from slow curves down to the grain. */
float ragged(vec2 p) { return (texture2D(noise, p / 21.).a - .5) * 1.1 + (texture2D(noise, p / 9.).b - .5) * .5 + (texture2D(noise, p / 9.).g - .5) * .12; }
/** The tooth of the paper. */
float tooth(vec2 p) { return (texture2D(noise, p / 7.).r - .5) + (texture2D(noise, p / 2.6).r - .5) * .7; }`

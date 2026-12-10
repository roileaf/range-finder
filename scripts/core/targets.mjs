/** Classify target tokens against a range spec. Pure — distance is computed by the caller. */
import { bandIndexFor, fmtPenalty, inBand } from './spec.mjs';

export function classifyTargets({ spec, targets }) {
  return targets.map(({ id, distance, blocked = false, melee }) => {
    if (melee && Number.isFinite(melee.distance) && inBand(melee.band, melee.distance, true)) {
      return { id, distance: melee.distance, bandIndex: null, penalty: 0, outOfRange: false,
        blocked: Boolean(blocked), zones: [], meleeBand: melee.band };
    }
    const index = Number.isFinite(distance) ? bandIndexFor(spec.bands, distance) : -1;
    const band = spec.bands[index];
    // Penalty zones (e.g. PF2e volley) stack onto the target's own penalty and name themselves on the badge.
    let penalty = band ? band.penalty : null;
    const zones = [];
    if (band) {
      for (const zone of spec.overlays ?? []) {
        if (zone.tone !== 'penalty-zone' || !zone.penalty || !inBand(zone, distance, true)) continue;
        penalty += zone.penalty;
        zones.push(zone.badge ?? zone.label);
      }
    }
    return {
      id, distance,
      bandIndex: band ? index : null,
      penalty,
      outOfRange: !band,
      blocked: Boolean(blocked),
      zones,
      ...(melee && band ? { thrown: true } : {})
    };
  });
}

/** Whole distances stay integers; anything else shows one decimal (1.5 m squares, odd grid distances). */
const fmtDistance = distance => (Number.isInteger(Math.round(distance * 10) / 10) ? String(Math.round(distance)) : String(Math.round(distance * 10) / 10));

export function badgeText({ distance, penalty, outOfRange, mark = null, zones = [], meleeBand, thrown }, units = 'ft') {
  if (!Number.isFinite(distance)) return `— ${units} · ✗`;
  const prefix = `${fmtDistance(distance)} ${units} · `;
  if (outOfRange) return `${prefix}✗`;
  if (meleeBand) return `${prefix}Melee`;
  const mode = thrown ? 'Throw ' : '';
  if (zones.length) {
    // In a penalty zone the total penalty is what matters ("20 ft · –2 Volley"); keep a boost mark after it.
    return `${prefix}${mode}${fmtPenalty(penalty)} ${zones.join(' ')}${mark ? ` · ${mark}` : ''}`;
  }
  const sign = mark || (penalty ? fmtPenalty(penalty) : '✓');
  return `${prefix}${mode}${sign}`;
}

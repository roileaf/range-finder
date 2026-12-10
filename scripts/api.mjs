/**
 * `game.modules.get('range-finder').api`: ranges for other modules, as this module computes and draws them.
 * An item is given as `item` (with `actionIndex` for a strike) or, for a system action, as `slug`.
 */
import { hasRange, rangeLabel } from './core/spec.mjs';
import { classifyTargets } from './core/targets.mjs';

const copy = bands => bands.map(band => ({ ...band }));

/** `adapter` and `pins` are functions: the API exists from `init`, they are made later. */
export function createApi({ adapter, pins, units, resolveToken, registerAdapter, clear }) {
  let preview = null;

  const itemOf = ({ item, slug }) => item ?? (slug ? adapter()?.itemForSlug?.(slug) : null) ?? null;

  function specOf({ actor, token = null, item = null, slug = null, actionIndex = null }) {
    const found = itemOf({ item, slug });
    const who = actor ?? token?.actor;
    if (!who || (!found && actionIndex === null)) return null;
    return adapter()?.specFor({ actor: who, token, item: found, actionIndex, units: units() }) ?? null;
  }

  const labelOf = spec => adapter().rangeLabel?.(spec, units()) ?? rangeLabel(spec, units());

  const safely = (fn, fallback) => request => {
    try {
      return fn(request ?? {}) ?? fallback;
    } catch (error) {
      console.error('Range Finder |', error);
      return fallback;
    }
  };

  /** { kind, label, max, bands, overlays, units }; `kind: 'none'` has only a label. Null when there is no range. */
  function rangeFor(request) {
    const spec = specOf(request);
    if (!spec || (!hasRange(spec) && !spec.note)) return null;
    // Boost bands are "only with Reach Spell" extras, not the item's own range.
    const own = spec.bands.filter(band => band.tone !== 'boost');
    return { kind: spec.kind, label: labelOf(spec), max: own.at(-1)?.max ?? null, bands: copy(spec.bands), overlays: copy(spec.overlays), units: units() };
  }

  /** Whether `target` is in range of the item used from `token`; null when that can't be measured. */
  function check({ target, ...request }) {
    const { token } = request;
    const spec = token && target ? specOf(request) : null;
    if (!hasRange(spec)) return null;
    const distance = adapter().distance(token, target, spec);
    if (!Number.isFinite(distance)) return null;
    // A thrown melee weapon: its bands are the throw, its melee reach is an overlay, which PF2e measures its own way.
    const melee = adapter().meleeRange?.(token, target, spec);
    const [result] = classifyTargets({ spec, targets: [{ id: target.id, distance, melee }] });
    const band = result.meleeBand ?? spec.bands[result.bandIndex];
    const boosted = band?.tone === 'boost';
    const reach = spec.overlays.find(overlay => overlay.tone === 'reach');
    return {
      distance: result.distance,
      inRange: Boolean(band) && !boosted,
      penalty: result.penalty ?? 0,
      needs: boosted ? band.mark ?? band.label : null,
      inReach: reach ? Boolean(result.meleeBand) || (!melee && distance <= reach.max) : null,
      zones: result.zones,
      label: labelOf(spec),
      units: units()
    };
  }

  const ownPreview = () => Boolean(preview && pins()?.all().includes(preview));

  function endPreview() {
    const mine = ownPreview();
    preview = null;
    return mine ? pins().endPreview() : false;
  }

  /** Draw the item's range until `endPreview`. Never replaces a preview the user started with the key. */
  function showPreview({ actor, token = null, sourceEl = null, actionIndex = null, ...request }) {
    endPreview();
    const from = token ?? resolveToken(actor);
    const item = itemOf(request);
    if (!from || !item?.uuid || !pins()?.preview({ tokenId: from.id, itemUuid: item.uuid, actionIndex, sourceEl })) return false;
    preview = pins().all().find(pin => pin.preview) ?? null;
    return true;
  }

  return {
    registerAdapter, clear,
    rangeFor: safely(rangeFor, null),
    check: safely(check, null),
    preview: safely(showPreview, false),
    endPreview: safely(endPreview, false)
  };
}
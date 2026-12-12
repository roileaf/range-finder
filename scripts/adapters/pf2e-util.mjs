/** PF2e helpers shared by the adapter modules. Pure. */
import { itemsOf } from './util.mjs';

/** Like game.pf2e.system.sluggify for our purposes: "You're Next" → "youre-next". */
export const sluggify = text => String(text ?? '').toLowerCase().trim().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const traitsOf = item => item?.system?.traits?.value ?? [];

export function traitNumber(item, slug) {
  for (const trait of traitsOf(item)) {
    const match = String(trait).match(new RegExp(`^${slug}-(\\d+)$`));
    if (match) return Number(match[1]);
  }
  return null;
}

export const slugOf = item => (item ? item.slug ?? item.system?.slug ?? sluggify(item.name) : '');
/** Slugs of everything the actor owns (feats, features, equipment). */
export const ownedSlugs = actor => new Set(itemsOf(actor).map(slugOf).filter(Boolean));

/** The actor's current roll options (toggles such as `lunge`, `hydraulic-maneuvers`). */
export function rollOptionsOf(actor) {
  try { return new Set(actor?.getRollOptions?.() ?? []); } catch { return new Set(); }
}

export const baseReach = actor => Number(actor?.system?.attributes?.reach?.base) || 5;

/** A creature's reach from its size alone (PF2e: Tiny 0, Small/Medium 5, Large 10, Huge 15, Gargantuan 20). */
const SIZE_REACH = { tiny: 0, sm: 5, med: 5, lg: 10, huge: 15, grg: 20 };
/** Base types PF2e itself gives natural NPC attacks (MeleePF2e#prepareSiblingData). */
const NATURAL_BASES = new Set(['claw', 'fist', 'jaws']);

function baseWeaponSlugs() {
  const types = globalThis.CONFIG?.PF2E?.baseWeaponTypes ?? {};
  const localize = key => { try { return globalThis.game?.i18n?.localize?.(key) ?? key; } catch { return key; } };
  return new Set(Object.entries(types).filter(([key]) => !NATURAL_BASES.has(key)).flatMap(([key, label]) => [key, sluggify(localize(label))]));
}

/**
 * Whether an NPC `melee` item is a manufactured weapon rather than the creature's own body (jaws, claw, tail…):
 * `unarmed` trait or a natural base type → body; a linked weapon item or a name/slug naming a base weapon type
 * ("Glaive", "Composite Longbow") → weapon. Unknown names count as the body, so the system's reach stands.
 */
export function isWeaponAttack(item, weaponSlugs = baseWeaponSlugs()) {
  if (traitsOf(item).includes('unarmed')) return false;
  if (item?.linkedWeapon) return true;
  const slugs = [item?.slug, item?.system?.slug, sluggify(item?.name)].filter(Boolean);
  if (NATURAL_BASES.has(item?.baseType) || slugs.some(slug => NATURAL_BASES.has(slug))) return false;
  return slugs.some(slug => [...weaponSlugs].some(key => slug === key || slug.endsWith(`-${key}`)));
}

/**
 * The creature's own reach, for actions that use it rather than a weapon's (Trip, Grapple…). PF2e raises an NPC's
 * `attributes.reach.base` to N when any of its attacks has `reach-N`; that is the creature's reach only when the
 * attack is natural. When the base comes from a weapon attack alone, fall back to the size reach (or the longest
 * natural reach). Characters, and NPC bases raised by anything else (rule elements), keep the system's value.
 */
export function ownReach(actor) {
  const base = baseReach(actor);
  if (actor?.type !== 'npc') return base;
  const size = SIZE_REACH[actor.system?.traits?.size?.value];
  if (!Number.isFinite(size) || base <= size) return base;
  const weaponSlugs = baseWeaponSlugs();
  let natural = size, weapon = 0;
  for (const item of itemsOf(actor)) {
    const feet = item?.type === 'melee' ? traitNumber(item, 'reach') : null;
    if (!(feet > 0)) continue;
    if (isWeaponAttack(item, weaponSlugs)) weapon = Math.max(weapon, feet);
    else natural = Math.max(natural, feet);
  }
  return base > natural && base === weapon ? natural : base;
}
export const equippedWeapons = actor => itemsOf(actor).filter(item => item?.type === 'weapon' && item.isEquipped !== false);

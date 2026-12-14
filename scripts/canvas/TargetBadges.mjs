/** Distance/penalty plates above target tokens. */
import { labelScale } from './RangeOverlay.mjs';
import { badgeText, classifyTargets } from '../core/targets.mjs';
import { bandStyle } from '../core/theme.mjs';
import { faFamily } from './geometry.mjs';
import { LABEL_Z_INDEX } from './RangeOverlay.mjs';

/** Font Awesome `eye-slash`. */
const EYE_SLASH = '\uf070';

export class TargetBadges {
  /** Plates from the last draw per pin + target; reused (only moved) while their text and look hold. */
  #plates = new Map();

  constructor({ parent, PIXI = globalThis.PIXI, makeText, settings }) {
    Object.assign(this, { PIXI, makeText, settings });
    this.container = new PIXI.Container();
    this.container.eventMode = 'none';
    // canvas.interface sorts by zIndex; stay above the token layer (200) so tokens' void meshes can't erase badges.
    this.container.zIndex = LABEL_Z_INDEX;
    parent.addChild(this.container);
  }

  destroy() {
    this.container.destroy({ children: true });
    this.#plates.clear();
  }

  draw(entries, { targets, zoom = 1, blockedFor = () => false, units = 'ft' }) {
    this.container.removeChildren();
    const settings = this.settings();
    const stack = new Map();
    const next = new Map();
    for (const entry of entries) {
      const { pin, token, adapter } = entry;
      if (pin.spec.kind === 'none') continue;
      const list = targets.filter(target => target.id !== token.id && target.id !== pin.tokenId);
      const results = classifyTargets({
        spec: pin.spec,
        targets: list.map(target => ({
          id: target.id,
          distance: adapter.distance(token, target, pin.spec),
          melee: adapter.meleeRange?.(token, target, pin.spec),
          blocked: Boolean(settings.dimBehindWalls && blockedFor(entry, target))
        }))
      });
      results.forEach((result, k) => {
        const target = list[k];
        const level = stack.get(target.id) ?? 0;
        stack.set(target.id, level + 1);
        const badge = this.#badgeFor(next, result, target, entry, settings, zoom, units);
        this.#place(badge, target, level, entry.adapter);
        this.container.addChild(badge.plate);
      });
    }
    for (const [key, badge] of this.#plates) if (next.get(key) !== badge) badge.plate.destroy({ children: true });
    this.#plates = next;
  }

  #badgeFor(next, result, target, { pin, tint }, settings, zoom, units) {
    const band = result.meleeBand ?? pin.spec.bands[result.bandIndex];
    // A target in a penalty zone (volley) gets the zone's red plate so it stands out at a glance.
    const s = band && !result.zones?.length
      ? bandStyle({ tone: band.tone, index: result.bandIndex ?? 0, palette: settings.palette, tint })
      : bandStyle({ tone: 'penalty-zone', palette: settings.palette });
    const text = badgeText({ ...result, mark: band?.mark ?? null }, units);
    const scale = labelScale(zoom) * settings.badgeScale;
    const look = JSON.stringify([text, Boolean(result.blocked), s.text, s.halo, s.line, Boolean(pin.preview), scale]);
    const key = `${pin.key}|${pin.itemUuid}|${pin.actionIndex}|${pin.preview}|${target.id}`;
    let badge = this.#plates.get(key);
    if (!badge || badge.look !== look || next.has(key)) badge = { look, ...this.#build(text, result, s, pin, scale) };
    next.set(key, badge);
    return badge;
  }

  #build(text, result, s, pin, scale) {
    const plate = new this.PIXI.Container();
    const pad = 5;
    const parts = [];
    if (result.blocked) parts.push(this.makeText(EYE_SLASH, { fontFamily: faFamily(), fontWeight: '900', fontSize: 13, fill: s.text }));
    parts.push(this.makeText(text, { fontSize: 14, fill: s.text }));
    let x = pad;
    const height = Math.max(...parts.map(part => part.height));
    for (const part of parts) { part.position.set(x, pad / 2); x += part.width + 4; }
    const box = new this.PIXI.Graphics();
    box.beginFill(s.halo, pin.preview ? 0.6 : 0.85);
    box.lineStyle(2, s.line, 0.95);
    box.drawRoundedRect(0, 0, x - 4 + pad, height + pad, 7);
    box.endFill();
    plate.addChild(box, ...parts);
    plate.scale.set(scale);
    return { plate, width: (x - 4 + pad) * scale, height: (height + pad) * scale };
  }

  #place({ plate, width, height }, target, level, adapter) {
    // x and y both from the rendered center so the plate doesn't drift while the token animates.
    const top = target.center.y - target.h / 2;
    const y = adapter?.badgeAnchor === 'below'
      ? target.center.y + target.h / 2 + 4 + (height + 4) * level
      : top - (height + 4) * (level + 1);
    plate.position.set(target.center.x - width / 2, y);
  }
}

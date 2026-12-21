import { COMPONENT_ARTWORK, relayTopView, SYMBOL_MARKUP } from './artwork';
import { RELAY_PAD_PX } from './circuit';

describe('artwork', () => {
  it('bends the relay blade to NC when off and to NO when energized', () => {
    const end = (svg: string) => /L(\d+) (\d+)"/.exec(svg)!.slice(1).map(Number);
    expect(end(relayTopView('NC'))).toEqual([RELAY_PAD_PX['NC'].x, RELAY_PAD_PX['NC'].y]);
    expect(end(relayTopView('NO'))).toEqual([RELAY_PAD_PX['NO'].x, RELAY_PAD_PX['NO'].y]);
  });

  it('has an inactive and an active drawing and a palette symbol for every component type', () => {
    expect(Object.keys(SYMBOL_MARKUP).sort()).toEqual(Object.keys(COMPONENT_ARTWORK).sort());
    for (const [type, art] of Object.entries(COMPONENT_ARTWORK)) {
      expect(art.inactive, type).toMatch(/^<svg/);
      expect(art.active, type).toMatch(/^<svg/);
    }
  });
});

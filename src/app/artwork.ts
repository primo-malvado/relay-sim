import { ComponentType, Point, RELAY_BODY_HEIGHT, RELAY_PAD_PX, RELAY_WIDTH } from './circuit';

// The COM blade runs along the middle and bends to NC (off) or NO (energized) near the contacts.
export const relayTopView = (to: 'NC' | 'NO'): string => {
  const { COM, NC, NO, A1, A2 } = RELAY_PAD_PX;
  const bend = NC.x - 30;
  const pad = (p: Point, r: number) => `<circle cx="${p.x}" cy="${p.y}" r="${r}"/>`;
  return `<svg viewBox="0 0 ${RELAY_WIDTH} ${RELAY_BODY_HEIGHT}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">` +
    `<path stroke-width="3" d="M${COM.x} ${COM.y}H${bend}L${RELAY_PAD_PX[to].x} ${RELAY_PAD_PX[to].y}"/>` +
    `<circle cx="${bend}" cy="${COM.y}" r="2.5" fill="currentColor"/>` +
    pad(COM, 9) + pad(NC, 9) + pad(NO, 9) + pad(A1, 7.5) + pad(A2, 7.5) + '</svg>';
};

export const COMPONENT_ARTWORK: Record<ComponentType, { inactive: string; active: string }> = {
  battery: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H61M75 34H136M61 24V44M75 18V44"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H61M75 34H136M61 24V44M75 18V44"/></svg>',
  },
  clock: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H20M116 34H136M20 34h10l8-18 10 36 10-36 10 18h28"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H20M116 34H136M20 34h10l8-18 10 36 10-36 10 18h28"/></svg>',
  },
  switch: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34L88 15"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34H91"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
  },
  push_button_no: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34L88 15"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34H91"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
  },
  push_button_nc: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34H91"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34L88 15"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
  },
  relay: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H24C24 26 36 26 36 34S48 42 48 34 60 26 60 34 72 42 72 34 84 26 84 34 96 42 96 34 108 26 108 34 120 42 120 34H136"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H24C24 26 36 26 36 34S48 42 48 34 60 26 60 34 72 42 72 34 84 26 84 34 96 42 96 34 108 26 108 34 120 42 120 34H136"/></svg>',
  },
  relay_spdt: {
    inactive: relayTopView('NC'),
    active: relayTopView('NO'),
  },
  contact: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34L88 15"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H45M91 34H136M45 34L88 15"/><circle cx="45" cy="34" r="2"/><circle cx="91" cy="34" r="2"/></svg>',
  },
  lamp: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H58M78 34H136"/><circle cx="68" cy="34" r="10"/><path d="m62 28 12 12m0-12L62 40"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H58M78 34H136"/><circle cx="68" cy="34" r="10"/><path d="m62 28 12 12m0-12L62 40"/></svg>',
  },
  fuse: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H52M84 34H136M52 21H84V43H52Z"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M0 34H52M84 34H136M52 21H84V43H52Z"/></svg>',
  },
  input: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="2"><path d="M0 34H47M89 34H136M47 22H77L89 34 77 46H47Z"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="2"><path d="M0 34H47M89 34H136M47 22H77L89 34 77 46H47Z"/></svg>',
  },
  output: {
    inactive: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="2"><path d="M0 34H47M89 34H136M47 22H77L89 34 77 46H47Z"/><circle cx="68" cy="34" r="4"/></svg>',
    active: '<svg viewBox="0 0 136 44" fill="none" stroke="currentColor" stroke-width="2"><path d="M0 34H47M89 34H136M47 22H77L89 34 77 46H47Z"/><circle cx="68" cy="34" r="4"/></svg>',
  },
  custom: {
    inactive: '<svg viewBox="0 0 136 44"></svg>',
    active: '<svg viewBox="0 0 136 44"></svg>',
  },
};

/** The small symbols of the component palette. */
export const SYMBOL_MARKUP: Record<ComponentType, string> = {
  battery: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19h17m21 0h16M25 10v18m6-13v8m5-13v18m6-13v8"/></svg>',
  switch: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20h15m24 0h15M20 20l22-12"/><circle cx="20" cy="20" r="2"/><circle cx="44" cy="20" r="2"/></svg>',
  push_button_no: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20h15m24 0h15M20 20l22-12"/><circle cx="20" cy="20" r="2"/><circle cx="44" cy="20" r="2"/><path d="M32 5v8m-4-4h8"/></svg>',
  push_button_nc: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20h15m24 0h15M20 20h24"/><circle cx="20" cy="20" r="2"/><circle cx="44" cy="20" r="2"/><path d="M32 5v8m-4-4h8"/></svg>',
  clock: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20h10l4-9 6 18 6-18 6 9h12"/></svg>',
  relay: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19h10m34 0h10"/><path d="M15 19c0-11 7-11 7 0s7 11 7 0 7-11 7 0 7 11 7 0 7-11 7 0"/></svg>',
  relay_spdt: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 10h7m30 0h8M11 10c0-8 6-8 6 0s6 8 6 0 6-8 6 0 6 8 6 0 6-8 6 0"/><path d="M7 29h15m16-7h19M22 29l13-8"/><circle cx="22" cy="29" r="1.5"/><circle cx="35" cy="21" r="1.5"/></svg>',
  contact: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20h15m24 0h15M20 20l22-12"/><circle cx="20" cy="20" r="2"/><circle cx="44" cy="20" r="2"/></svg>',
  lamp: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19h14m26 0h14"/><circle cx="32" cy="19" r="12"/><path d="m26 13 12 12m0-12L26 25"/></svg>',
  fuse: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19h13m28 0h13"/><rect x="18" y="11" width="28" height="16" rx="3"/><path d="M23 19h18"/></svg>',
  input: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h12m32 0h12M16 9h22l10 10-10 10H16Z"/></svg>',
  output: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h12m32 0h12M16 9h22l10 10-10 10H16Z"/><circle cx="30" cy="19" r="3"/></svg>',
  custom: '<svg viewBox="0 0 64 38" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 13h12M4 25h12M48 13h12M48 25h12"/><rect x="16" y="5" width="32" height="28" rx="3"/></svg>',
};

// Where components and their pins are on the canvas: sizes, bounds, pin positions and directions.
import { CircuitComponent, COMPONENT_SCALE, CustomDefinition, CustomPort, Point, RELAY_HEIGHT, RELAY_WIDTH, TerminalPin } from './circuit';
import { customPins, groupForMember, RELAY_PINS, SIMPLE_PINS, SWAPPED_RELAY_PINS } from './custom-pins';

/** The lamp ports of a lamp array, in bus order. */
export function lampArrayPorts(definition: CustomDefinition): CustomPort[] {
  if (!definition.lampArray) return [];
  return definition.ports
    .filter((port) => port.groupName === 'bus' && port.groupIndex !== undefined)
    .sort((a, b) => a.groupIndex! - b.groupIndex!);
}

export function componentSize(item: CircuitComponent): { width: number; height: number } {
  if (item.type === 'custom' && item.custom?.sevenSegment) return { width: 176, height: 170 };
  if (item.type === 'custom' && item.custom) {
    const pins = customPins(item.custom);
    const count = Math.max(
      pins.filter((pin) => pin.direction === 'input').length,
      pins.filter((pin) => pin.direction === 'output').length,
    );
    const lampRows = item.custom.lampArray ? Math.ceil(lampArrayPorts(item.custom).length / 8) : 0;
    return { width: 176, height: Math.max(94, 58 + count * 30, lampRows ? 90 + lampRows * 30 : 0) };
  }
  return item.type === 'relay_spdt' ? { width: RELAY_WIDTH, height: RELAY_HEIGHT } : { width: 136, height: 94 };
}

export function componentBounds(item: CircuitComponent): { left: number; right: number; top: number; bottom: number } {
  const { width, height } = componentSize(item);
  const rotated = item.rotation !== undefined && item.rotation % 180 !== 0;
  const visualWidth = (rotated ? height : width) * COMPONENT_SCALE;
  const visualHeight = (rotated ? width : height) * COMPONENT_SCALE;
  const centerX = item.x + width / 2;
  const centerY = item.y + height / 2;
  return {
    left: centerX - visualWidth / 2,
    right: centerX + visualWidth / 2,
    top: centerY - visualHeight / 2,
    bottom: centerY + visualHeight / 2,
  };
}

export function positionForPin(item: CircuitComponent, pin: TerminalPin | undefined): Point {
  const size = componentSize(item);
  const localX = size.width / 2 + ((pin?.x ?? 0) - size.width / 2) * COMPONENT_SCALE;
  const localY = size.height / 2 + ((pin?.y ?? 0) - size.height / 2) * COMPONENT_SCALE;
  const rotation = ((item.rotation ?? 0) % 360 + 360) % 360;
  if (rotation === 90) {
    return {
      x: item.x + size.width / 2 - (localY - size.height / 2),
      y: item.y + size.height / 2 + (localX - size.width / 2),
    };
  }
  if (rotation === 180) {
    return { x: item.x + size.width - localX, y: item.y + size.height - localY };
  }
  if (rotation === 270) {
    return {
      x: item.x + size.width / 2 + (localY - size.height / 2),
      y: item.y + size.height / 2 - (localX - size.width / 2),
    };
  }
  return { x: item.x + localX, y: item.y + localY };
}

export function directionForPin(item: CircuitComponent, pin: TerminalPin | undefined): Point {
  const pointsRight = pin !== undefined && !pinOnLeft(item, pin);
  const direction = { x: pointsRight ? 1 : -1, y: 0 };
  const rotation = ((item.rotation ?? 0) % 360 + 360) % 360;
  if (rotation === 90) return { x: -direction.y, y: direction.x };
  if (rotation === 180) return { x: -direction.x, y: -direction.y };
  if (rotation === 270) return { x: direction.y, y: -direction.x };
  return direction;
}

export function pinOnLeft(item: CircuitComponent, pin: TerminalPin): boolean {
  return pin.x < componentSize(item).width / 2;
}

/** The pins drawn on a component; a relay whose coil is swapped has its A1 and A2 holes exchanged. */
export function pinsOf(item: CircuitComponent, coilSwapped = false): TerminalPin[] {
  if (item.type === 'custom' && item.custom) {
    const pins = customPins(item.custom);
    return pins.map((pin) => {
      const index = pins.filter((entry) => entry.direction === pin.direction).indexOf(pin);
      const name = pin.ports.length > 1 ? `${pin.name} [${pin.ports.length}]` : pin.name;
      return { side: pin.side, name, label: name, x: pin.direction === 'input' ? 0 : 176, y: 38 + index * 30 };
    });
  }
  if (item.type !== 'relay_spdt') return SIMPLE_PINS;
  return coilSwapped ? SWAPPED_RELAY_PINS : RELAY_PINS;
}

/** The drawn pin a terminal attaches to: a member of a port group attaches to the group's pin. */
export function physicalPinOf(item: CircuitComponent, side: string, coilSwapped = false): TerminalPin | undefined {
  const group = groupForMember(item.custom, side);
  return pinsOf(item, coilSwapped).find((pin) => pin.side === (group?.side ?? side));
}

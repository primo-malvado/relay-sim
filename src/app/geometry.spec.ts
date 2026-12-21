import { CircuitComponent } from './circuit';
import { componentBounds, componentSize, directionForPin, positionForPin } from './geometry';

const lamp = (rotation = 0) => ({ id: 'l', type: 'lamp', x: 100, y: 200, label: 'L', on: false, energized: false, rotation }) as CircuitComponent;
const leftPin = { side: 'left', name: 'left', x: 0, y: 58 };

describe('geometry', () => {
  it('draws components at half scale around their centre', () => {
    expect(componentSize(lamp())).toEqual({ width: 136, height: 94 });
    expect(componentBounds(lamp())).toEqual({ left: 134, right: 202, top: 223.5, bottom: 270.5 });
    // a quarter turn swaps the visual width and height
    expect(componentBounds(lamp(90))).toEqual({ left: 144.5, right: 191.5, top: 213, bottom: 281 });
  });

  it('turns pin positions and directions with the component', () => {
    expect(positionForPin(lamp(), leftPin)).toEqual({ x: 134, y: 252.5 });
    expect(directionForPin(lamp(), leftPin)).toEqual({ x: -1, y: 0 });
    expect(positionForPin(lamp(180), leftPin)).toEqual({ x: 202, y: 241.5 });
    expect(directionForPin(lamp(180), leftPin)).toEqual({ x: 1, y: -0 });
  });
});

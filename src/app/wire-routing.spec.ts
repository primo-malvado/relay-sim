import { Bounds } from './circuit';
import { addToCells, bezierPath, directCurve, routeAroundComponents, simplifyPath } from './wire-routing';

const areaWith = (boxes: { id: string; box: Bounds }[]) => {
  const cells = new Map<number, number[]>();
  boxes.forEach(({ box }, index) => addToCells(cells, { left: box.left - 4, right: box.right + 4, top: box.top - 4, bottom: box.bottom + 4 }, index));
  return { width: 2000, height: 2000, index: () => ({ boxes, cells }), boxes: () => boxes };
};
const right = { x: 1, y: 0 };
const left = { x: -1, y: 0 };

describe('wire routing', () => {
  it('draws a direct curve when nothing is in the way', () => {
    const curve = directCurve(areaWith([]), { x: 100, y: 100 }, { x: 500, y: 100 }, right, left, 'a', 'b', []);
    expect(curve?.path).toMatch(/^M 100 100/);
  });

  it('goes around a component that sits between the terminals', () => {
    const wall = { id: 'wall', box: { left: 280, right: 320, top: 0, bottom: 300 } };
    const area = areaWith([wall]);
    const start = { x: 100, y: 100 };
    const end = { x: 500, y: 100 };
    expect(directCurve(area, start, end, right, left, 'a', 'b', [])).toBeNull();
    const points = routeAroundComponents(area, start, end, right, left, 'a', 'b', [], 1200)!;
    expect(points.length).toBeGreaterThan(2);
    // where the route crosses x = 300 it passes below the wall
    const crossing = points.findIndex((point, index) => index > 0 && (points[index - 1].x - 300) * (point.x - 300) <= 0);
    expect(points[crossing].y).toBeGreaterThan(300);
  });

  it('drops repeated and collinear points, and rounds the corners of a path', () => {
    const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(simplifyPath(points)).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
    expect(bezierPath(points)).toMatch(/^M 0 0 L 72 0 C .* L 100 100$/);
  });
});

#!/usr/bin/env python3
"""Routes a board made by tools/export-kicad.mjs + tools/kicad-pcb.py with Freerouting, and puts the
tracks on the board.

  --search N   first tries N arrangements of the relays (the order in the grid, 0 or 180 degrees, and
               which coil pin takes V-: the SRD coil has no polarity), routes each, and keeps the one
               with the fewest unrouted connections. With two rows of relays, the V- end of every coil
               faces the gap between the rows, where one straight V- bus can run. The arrangement goes
               to layout.json in the project folder; the schematic (swapped coil pins) and the board
               are made again from it, so they keep matching.
  --one-layer  single-sided: tracks only on B.Cu (a keepout covers F.Cu).

Usage: python3 tools/kicad-route.py [--search N] [--one-layer] [--freerouting PATH] kicad/alu-1-bit
   PATH: the freerouting launcher (default: $FREEROUTING, or "freerouting")
"""

import concurrent.futures
import json
import math
import os
import random
import re
import subprocess
import sys
import tempfile

import pcbnew

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROTATED_SHIFT = 17.0  # mm: at 180 degrees the SRD body keeps its cell (it spans -1.3..18.3 from pad 1)
PASSES = 30


def mm(value):
    return pcbnew.FromMM(value)


def relays(board):
    return sorted((fp for fp in board.GetFootprints() if fp.GetReference().startswith('K')),
                  key=lambda fp: int(fp.GetReference()[1:]))


def slots(board):
    """the grid positions of the relays (pad 1 at 0 degrees), row by row"""
    places = []
    for fp in relays(board):
        x, y = pcbnew.ToMM(fp.GetPosition().x), pcbnew.ToMM(fp.GetPosition().y)
        if round(fp.GetOrientationDegrees()) % 360 == 180:
            x -= ROTATED_SHIFT
        places.append((round(x, 3), round(y, 3)))
    return sorted(places, key=lambda p: (p[1], p[0]))


def arrangement(board, seed):
    """{ref: (x, y, angle, swap the coil pins)}: seed 0 keeps the board as it is"""
    refs = [fp.GetReference() for fp in relays(board)]
    if seed == 0:
        return {fp.GetReference(): (pcbnew.ToMM(fp.GetPosition().x), pcbnew.ToMM(fp.GetPosition().y),
                                     round(fp.GetOrientationDegrees()) % 360, False) for fp in relays(board)}
    rnd = random.Random(seed)
    grid = slots(board)
    rows = sorted({y for _, y in grid})
    order = rnd.sample(refs, len(refs))
    result = {}
    for ref, (x, y) in zip(order, grid):
        angle = rnd.choice([0, 180])
        fp = board.FindFootprintByReference(ref)
        pads = {pad.GetNumber(): pad.GetNetname() for pad in fp.Pads()}
        if len(rows) == 2 and '/V-' in (pads['2'], pads['5']):
            # pin 2 is below pin 5 at 0 degrees: the V- end faces the other row
            bus = '2' if (y == rows[0]) == (angle == 0) else '5'
            swap = pads[bus] != '/V-'
        else:
            swap = rnd.random() < 0.5
        result[ref] = (x + (ROTATED_SHIFT if angle == 180 else 0), y, angle, swap)
    return result


def apply(board, layout):
    for ref, (x, y, angle, swap) in layout.items():
        fp = board.FindFootprintByReference(ref)
        fp.SetOrientationDegrees(0)
        fp.SetPosition(pcbnew.VECTOR2I(mm(x), mm(y)))
        fp.SetOrientationDegrees(angle)
        if swap:
            pads = {pad.GetNumber(): pad for pad in fp.Pads()}
            a, b = pads['2'].GetNet(), pads['5'].GetNet()
            pads['2'].SetNet(b)
            pads['5'].SetNet(a)


def specctra(board, path, one_layer):
    if not pcbnew.ExportSpecctraDSN(board, path):
        raise SystemExit(f'could not export {path}')
    if not one_layer:
        return
    text = open(path, encoding='utf8').read()
    m = re.search(r'\(boundary\s*\(path pcb 0\s+([-\d. ]+)\)', text)
    numbers = list(map(float, m.group(1).split()))
    xs, ys = numbers[0::2], numbers[1::2]
    box = f'{min(xs)} {min(ys)} {max(xs)} {max(ys)}'
    keepout = f'    (keepout "" (rect F.Cu {box}))\n    (via_keepout "" (rect F.Cu {box}))\n'
    open(path, 'w', encoding='utf8').write(text.replace('    (via "Via', keepout + '    (via "Via', 1))


def freeroute(launcher, dsn, ses, threads):
    log = subprocess.run([launcher, '-de', dsn, '-do', ses, '-mp', str(PASSES), '-mt', str(threads),
                          '--gui.enabled=false', '--usage_and_diagnostic_data.disable_analytics=true'],
                         capture_output=True, text=True, timeout=1800).stdout
    found = re.findall(r'incomplete connections: (\d+)', log)
    if not found or not os.path.exists(ses):
        raise RuntimeError(f'freerouting failed on {dsn}:\n{log[-2000:]}')
    return int(found[-1])


def import_session(board, ses):
    """the wires and vias of a Specctra session, as tracks and vias of the board"""
    text = open(ses, encoding='utf8').read()
    resolution = float(re.search(r'\(resolution um (\d+)\)', text).group(1))
    to_mm = lambda value: value / resolution / 1000
    count = 0
    for net_match in re.finditer(r'\(net "([^"]+)"(.*?)\n      \)', text, re.S):
        net = board.FindNet(net_match.group(1))
        body = net_match.group(2)
        for wire in re.finditer(r'\(path (\S+) (\d+)\s+([-\d\s]+)\)', body):
            layer = board.GetLayerID(wire.group(1))
            width = mm(to_mm(int(wire.group(2))))
            values = list(map(int, wire.group(3).split()))
            points = [(to_mm(values[k]), -to_mm(values[k + 1])) for k in range(0, len(values), 2)]
            for (x1, y1), (x2, y2) in zip(points, points[1:]):
                track = pcbnew.PCB_TRACK(board)
                track.SetStart(pcbnew.VECTOR2I(mm(x1), mm(y1)))
                track.SetEnd(pcbnew.VECTOR2I(mm(x2), mm(y2)))
                track.SetWidth(width)
                track.SetLayer(layer)
                track.SetNet(net)
                board.Add(track)
                count += 1
        for via in re.finditer(r'\(via "?Via\[\d-\d\]_(\d+):(\d+)_um"? (-?\d+) (-?\d+)', body):
            item = pcbnew.PCB_VIA(board)
            item.SetPosition(pcbnew.VECTOR2I(mm(to_mm(int(via.group(3)))), mm(-to_mm(int(via.group(4))))))
            item.SetWidth(mm(int(via.group(1)) / 1000))
            item.SetDrill(mm(int(via.group(2)) / 1000))
            item.SetNet(net)
            board.Add(item)
    return count


def regenerate(folder, one_layer):
    source = json.load(open(os.path.join(folder, 'source.json'), encoding='utf8'))
    subprocess.run(['node', os.path.join(TOOLS, 'export-kicad.mjs'), source['circuit'], source['label'], folder],
                   check=True, stdout=subprocess.DEVNULL)
    subprocess.run([sys.executable, os.path.join(TOOLS, 'kicad-pcb.py')] + (['--one-layer'] if one_layer else [])
                   + [folder], check=True, stdout=subprocess.DEVNULL)


def main():
    args = sys.argv[1:]
    def option(name, default=None):
        if name in args:
            k = args.index(name)
            value = args[k + 1]
            del args[k:k + 2]
            return value
        return default
    search = int(option('--search', '0'))
    launcher = option('--freerouting', os.environ.get('FREEROUTING', 'freerouting'))
    one_layer = '--one-layer' in args
    args = [arg for arg in args if arg != '--one-layer']
    if len(args) != 1:
        raise SystemExit(__doc__)
    folder = args[0]
    project = os.path.basename(os.path.normpath(folder))
    board_file = os.path.join(folder, f'{project}.kicad_pcb')

    with tempfile.TemporaryDirectory() as work:
        if search:
            def attempt(seed):
                board = pcbnew.LoadBoard(board_file)
                layout = arrangement(board, seed)
                apply(board, layout)
                dsn = os.path.join(work, f'try{seed}.dsn')
                specctra(board, dsn, one_layer)
                return seed, layout, freeroute(launcher, dsn, dsn[:-4] + '.ses', 3)
            best = None
            with concurrent.futures.ThreadPoolExecutor(3) as pool:
                for seed, layout, unrouted in pool.map(attempt, range(search)):
                    print(f'arrangement {seed}: {unrouted} unrouted', flush=True)
                    if best is None or unrouted < best[2]:
                        best = (seed, layout, unrouted)
            seed, layout, _ = best
            # layout.json: positions, and the coil swaps relative to the schematic
            layout_file = os.path.join(folder, 'layout.json')
            before = json.load(open(layout_file, encoding='utf8')).get('swap_coil', []) if os.path.exists(layout_file) else []
            swapped = sorted({ref for ref, entry in layout.items() if entry[3]} ^ set(before), key=lambda r: int(r[1:]))
            with open(layout_file, 'w', encoding='utf8') as out:
                json.dump({'placement': {ref: [round(x, 3), round(y, 3), angle] for ref, (x, y, angle, _) in layout.items()},
                           'swap_coil': swapped}, out, indent=2)
                out.write('\n')
            print(f'kept arrangement {seed}; schematic and board made again from {layout_file}')
            regenerate(folder, one_layer)

        board = pcbnew.LoadBoard(board_file)
        for track in list(board.GetTracks()):
            board.Remove(track)
        dsn = os.path.join(work, 'board.dsn')
        specctra(board, dsn, one_layer)
        unrouted = freeroute(launcher, dsn, os.path.join(work, 'board.ses'), max(1, (os.cpu_count() or 2) - 1))
        segments = import_session(board, os.path.join(work, 'board.ses'))
        board.Save(board_file)
    print(f'routed {board_file}: {segments} track segments, {unrouted} unrouted connections')


if __name__ == '__main__':
    main()

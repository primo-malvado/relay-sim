#!/usr/bin/env python3
"""Makes the KiCad board (.kicad_pcb) of a schematic written by tools/export-kicad.mjs.

The footprints come from the KiCad libraries installed on this machine, with the nets of the
schematic (read through `kicad-cli sch export netlist`). They are placed in a grid: the connectors
on the left edge, then the root's own relays (K1, K2...) in the first row (4 a row when there are
no bits) and one row per bit
(K11..K18, K21..K28, ...). The tracks are not routed: route them in KiCad (by hand, or with an
autorouter such as Freerouting). The power nets (V+, V-) get the net class "Power", with wider tracks.

With --one-layer the board is single-sided: the tracks go on B.Cu (the solder side of the
through-hole relays) only, and a rule area on F.Cu forbids tracks, vias and copper there (KiCad
needs two copper layers in the stackup; the fab is then asked for a 1 layer board).

A layout.json in the folder (written by tools/kicad-route.py) gives the positions of the parts.

Usage: python3 tools/kicad-pcb.py [--one-layer] kicad/alu-8-bits
   (needs KiCad 7 or later: its Python module pcbnew and kicad-cli)
"""

import json
import os
import re
import subprocess
import sys
import tempfile

import pcbnew

FOOTPRINT_DIR = os.environ.get('KICAD_FOOTPRINT_DIR', '/usr/share/kicad/footprints')
PITCH_X = 24.0  # mm between relays in a row (the SRD courtyard is 20.1 x 15.9 mm)
PITCH_Y = 21.0  # mm between rows
LEFT = 40.0  # first relay column (pad 1, COM); the connectors are left of it
TOP = 15.0
MARGIN = 5.0
POWER_TRACK = 1.5  # mm: up to about 5 A of coil current on V+ / V- with 1 oz copper (short runs)
SIGNAL_TRACK = 0.5  # mm: a contact feeds at most a few coils (71 mA each)


def mm(value):
    return pcbnew.FromMM(value)


def read_netlist(schematic):
    with tempfile.TemporaryDirectory() as folder:
        out = os.path.join(folder, 'board.net')
        subprocess.run(['kicad-cli', 'sch', 'export', 'netlist', '-o', out, schematic], check=True,
                       stdout=subprocess.DEVNULL)
        text = open(out, encoding='utf8').read()
    parts = {}
    for m in re.finditer(r'\(comp \(ref "([^"]+)"\)\s*\(value "([^"]*)"\)\s*\(footprint "([^"]+)"\)', text):
        parts[m.group(1)] = (m.group(2), m.group(3))
    nets = []
    for m in re.finditer(r'\(net \(code "\d+"\) \(name "([^"]*)"\)(.*?)(?=\(net \(code|\Z)', text, re.S):
        nodes = re.findall(r'\(node \(ref "([^"]+)"\) \(pin "([^"]+)"', m.group(2))
        nets.append((m.group(1), nodes))
    return parts, nets


def placement(parts):
    """ref -> (x, y) of the footprint origin, in mm"""
    where = {}
    relays = sorted((ref for ref in parts if ref.startswith('K')), key=lambda r: int(r[1:]))
    own = [ref for ref in relays if len(ref) == 2]  # K1, K2, ...
    bits = sorted({ref[1] for ref in relays if len(ref) == 3})
    per = len(own) if bits else 4  # alone (no bits), the relays go 4 a row
    for j, ref in enumerate(own):
        where[ref] = (LEFT + (j % per) * PITCH_X, TOP + (j // per) * PITCH_Y)
    first = (len(own) + per - 1) // per if own else 0
    for row, bit in enumerate(bits, start=first):
        for ref in (r for r in relays if len(r) == 3 and r[1] == bit):
            where[ref] = (LEFT + (int(ref[2]) - 1) * PITCH_X, TOP + row * PITCH_Y)
    y = TOP - 5
    for ref in sorted(r for r in parts if r.startswith('J')):
        where[ref] = (MARGIN + 8, y)
        pins = int(re.search(r'1x(\d+)', parts[ref][1]).group(1))
        pitch = 5.08 if 'TerminalBlock' in parts[ref][1] else 2.54
        y += pins * pitch + 12
    return where


def net_classes(project_file, power_nets):
    """The net classes of the project: Default (signal tracks) and Power (V+, V-)."""
    data = json.load(open(project_file, encoding='utf8')) if os.path.exists(project_file) else {}
    def netclass(name, track, clearance):
        return {'name': name, 'track_width': track, 'clearance': clearance, 'via_diameter': 0.8, 'via_drill': 0.4,
                'microvia_diameter': 0.3, 'microvia_drill': 0.1, 'diff_pair_gap': 0.25, 'diff_pair_via_gap': 0.25,
                'diff_pair_width': 0.2, 'wire_width': 6, 'bus_width': 12, 'line_style': 0,
                'pcb_color': 'rgba(0, 0, 0, 0.000)', 'schematic_color': 'rgba(0, 0, 0, 0.000)'}
    data['net_settings'] = {
        'classes': [netclass('Default', SIGNAL_TRACK, 0.3), netclass('Power', POWER_TRACK, 0.4)],
        'meta': {'version': 3},
        'net_colors': None,
        'netclass_assignments': None,
        'netclass_patterns': [{'netclass': 'Power', 'pattern': name} for name in power_nets],
    }
    with open(project_file, 'w', encoding='utf8') as out:
        json.dump(data, out, indent=2)
        out.write('\n')


def forbid_front_copper(board, left, top, right, bottom):
    """A rule area on F.Cu over the whole board: no tracks, vias or copper pour there."""
    zone = pcbnew.ZONE(board)
    zone.SetIsRuleArea(True)
    zone.SetDoNotAllowTracks(True)
    zone.SetDoNotAllowVias(True)
    zone.SetDoNotAllowCopperPour(True)
    zone.SetDoNotAllowPads(False)
    zone.SetDoNotAllowFootprints(False)
    zone.SetLayer(pcbnew.F_Cu)
    zone.SetZoneName('single sided: no copper on F.Cu')
    outline = zone.Outline()
    outline.NewOutline()
    for x, y in [(left, top), (right, top), (right, bottom), (left, bottom)]:
        outline.Append(mm(x), mm(y))
    board.Add(zone)


def main(folder, one_layer=False):
    project = os.path.basename(os.path.normpath(folder))
    schematic = os.path.join(folder, f'{project}.kicad_sch')
    parts, nets = read_netlist(schematic)
    board = pcbnew.BOARD()

    # nets (their classes are in the project file: see net_classes)
    netinfo = {}
    for name, _ in nets:
        item = pcbnew.NETINFO_ITEM(board, name)
        board.Add(item)
        netinfo[name] = item

    # footprints: in a grid, or where layout.json (tools/kicad-route.py) puts them: [x, y, angle]
    where = placement(parts)
    layout_file = os.path.join(folder, 'layout.json')
    layout = json.load(open(layout_file, encoding='utf8')).get('placement', {}) if os.path.exists(layout_file) else {}
    pad_net = {(ref, pin): name for name, nodes in nets for ref, pin in nodes}
    for ref, (value, footprint) in parts.items():
        library, name = footprint.split(':', 1)
        fp = pcbnew.FootprintLoad(os.path.join(FOOTPRINT_DIR, f'{library}.pretty'), name)
        if fp is None:
            raise SystemExit(f'no footprint {footprint} in {FOOTPRINT_DIR}')
        fp.SetReference(ref)
        fp.SetValue(value)
        fp.SetFPID(pcbnew.LIB_ID(library, name))
        x, y, angle = layout.get(ref, [*where[ref], 0])
        fp.SetPosition(pcbnew.VECTOR2I(mm(x), mm(y)))
        fp.SetOrientationDegrees(angle)
        for pad in fp.Pads():
            net = pad_net.get((ref, pad.GetNumber()))
            if net is not None:
                pad.SetNet(netinfo[net])
        board.Add(fp)

    # board outline around the footprints
    boxes = [fp.GetBoundingBox(False, False) for fp in board.GetFootprints()]
    left = min(pcbnew.ToMM(box.GetLeft()) for box in boxes) - MARGIN
    top = min(pcbnew.ToMM(box.GetTop()) for box in boxes) - MARGIN
    right = max(pcbnew.ToMM(box.GetRight()) for box in boxes) + MARGIN
    bottom = max(pcbnew.ToMM(box.GetBottom()) for box in boxes) + MARGIN
    outline = pcbnew.PCB_SHAPE(board)
    outline.SetShape(pcbnew.SHAPE_T_RECT)
    outline.SetStart(pcbnew.VECTOR2I(mm(left), mm(top)))
    outline.SetEnd(pcbnew.VECTOR2I(mm(right), mm(bottom)))
    outline.SetLayer(pcbnew.Edge_Cuts)
    outline.SetWidth(mm(0.1))
    board.Add(outline)
    if one_layer:
        forbid_front_copper(board, left, top, right, bottom)

    out = os.path.join(folder, f'{project}.kicad_pcb')
    board.Save(out)
    net_classes(os.path.join(folder, f'{project}.kicad_pro'), [name for name in netinfo if re.fullmatch(r'/?V[+-]', name)])
    pads = sum(len(fp.Pads()) for fp in board.GetFootprints())
    print(f'wrote {out}: {len(parts)} footprints, {pads} pads, {len(nets)} nets, '
          f'board {right - left:.0f} x {bottom - top:.0f} mm{", one copper layer (B.Cu)" if one_layer else ""}')


if __name__ == '__main__':
    args = [arg for arg in sys.argv[1:] if arg != '--one-layer']
    if len(args) != 1:
        raise SystemExit(__doc__)
    main(args[0], one_layer='--one-layer' in sys.argv[1:])

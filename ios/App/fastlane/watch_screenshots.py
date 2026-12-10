#!/usr/bin/env python3
"""Checks Apple Watch App Store screenshots and makes them opaque.

    python3 ios/App/fastlane/watch_screenshots.py watch-screenshots/*.png

App Store Connect takes Apple Watch screenshots in one size per app, and the
current ones are 422x514 (Ultra 3) or 416x496 (Series 10/11 46mm); fastlane
deliver files them as APP_WATCH_ULTRA / APP_WATCH_SERIES_10 by pixel size.
Screenshots may not have an alpha channel, and `simctl io screenshot` can write
RGBA, so RGBA PNGs are rewritten in place as RGB (flattened onto black, which
is what the watch shows outside the screen).

Exits 1 if there are no files, a file is not an 8-bit PNG, a size is not one
of the accepted ones, or the files are not all the same size. Standard library
only (runs on the macOS runner and on Linux).
"""
import struct
import sys
import zlib

ACCEPTED = {
    (422, 514): "Apple Watch Ultra 3 / Ultra 4 (APP_WATCH_ULTRA)",
    (416, 496): "Apple Watch Series 10/11/12 46mm (APP_WATCH_SERIES_10)",
}
SIGNATURE = b"\x89PNG\r\n\x1a\n"


def read_chunks(data):
    if data[:8] != SIGNATURE:
        raise ValueError("not a PNG")
    pos, chunks = 8, []
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        chunks.append((kind, data[pos + 8:pos + 8 + length]))
        pos += 12 + length
        if kind == b"IEND":
            break
    return chunks


def chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def unfilter(raw, width, height, bpp):
    stride = width * bpp
    rows, prev, pos = [], bytearray(stride), 0
    for _ in range(height):
        ftype = raw[pos]
        line = bytearray(raw[pos + 1:pos + 1 + stride])
        pos += 1 + stride
        for i in range(stride):
            left = line[i - bpp] if i >= bpp else 0
            up = prev[i]
            if ftype == 1:
                line[i] = (line[i] + left) & 0xFF
            elif ftype == 2:
                line[i] = (line[i] + up) & 0xFF
            elif ftype == 3:
                line[i] = (line[i] + ((left + up) >> 1)) & 0xFF
            elif ftype == 4:
                upleft = prev[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + paeth(left, up, upleft)) & 0xFF
            elif ftype != 0:
                raise ValueError(f"bad PNG filter type {ftype}")
        rows.append(line)
        prev = line
    return rows


def make_opaque(chunks, width, height):
    """RGBA 8-bit -> RGB 8-bit, alpha flattened onto black."""
    raw = zlib.decompress(b"".join(body for kind, body in chunks if kind == b"IDAT"))
    out = bytearray()
    for row in unfilter(raw, width, height, 4):
        out.append(0)  # filter: none
        for i in range(0, len(row), 4):
            a = row[i + 3]
            out += bytes((row[i] * a // 255, row[i + 1] * a // 255, row[i + 2] * a // 255))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    png = SIGNATURE + chunk(b"IHDR", ihdr)
    for kind, body in chunks:  # keep colour profile / density chunks
        if kind in (b"sRGB", b"iCCP", b"gAMA", b"cHRM", b"pHYs"):
            png += chunk(kind, body)
    return png + chunk(b"IDAT", zlib.compress(bytes(out), 9)) + chunk(b"IEND", b"")


def main(paths):
    if not paths:
        print("error: no watch screenshots", file=sys.stderr)
        return 1
    errors, sizes = [], {}
    for path in sorted(paths):
        try:
            with open(path, "rb") as f:
                data = f.read()
            chunks = read_chunks(data)
            ihdr = chunks[0][1]
            width, height, depth, color, _c, _f, interlace = struct.unpack(">IIBBBBB", ihdr)
        except (OSError, ValueError, struct.error, IndexError) as e:
            errors.append(f"{path}: {e}")
            continue
        sizes[path] = (width, height)
        if (width, height) not in ACCEPTED:
            errors.append(f"{path}: {width}x{height} is not an accepted Apple Watch size "
                          f"({', '.join(f'{w}x{h}' for w, h in ACCEPTED)})")
            continue
        if depth != 8 or interlace:
            errors.append(f"{path}: {depth}-bit{' interlaced' if interlace else ''} PNG; expected 8-bit, not interlaced")
            continue
        if color == 6:
            with open(path, "wb") as f:
                f.write(make_opaque(chunks, width, height))
            note = "alpha removed"
        elif color in (4,) or any(kind == b"tRNS" for kind, _ in chunks):
            errors.append(f"{path}: has transparency this script can't flatten (colour type {color})")
            continue
        else:
            note = "opaque"
        print(f"{path}: {width}x{height} {ACCEPTED[(width, height)]}, {note}")
    if len(set(sizes.values())) > 1:
        errors.append("screenshots differ in size; App Store Connect needs one Apple Watch size for all of them: "
                      + ", ".join(f"{p} {w}x{h}" for p, (w, h) in sizes.items()))
    for e in errors:
        print(f"error: {e}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

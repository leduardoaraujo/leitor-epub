import struct, zlib, pathlib
def png(n):
    linhas = bytearray()
    for y in range(n):
        linhas.append(0)
        for x in range(n):
            u, v = x / n, y / n
            c = (31, 107, 92)
            if .22 < u < .78 and .24 < v < .76 and not .488 < u < .512:
                c = (255, 255, 255)
                for i in range(5):
                    t = .32 + i * .085
                    if t < v < t + .03 and (.27 < u < .45 or .55 < u < .73): c = (176, 192, 186)
                if .47 < v < .55 and .545 < u < .735: c = (255, 212, 59)
            linhas += bytes(c)
    def bloco(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + bloco(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0)) + bloco(b'IDAT', zlib.compress(bytes(linhas), 9)) + bloco(b'IEND', b'')
raiz = pathlib.Path(__file__).parent.parent / 'public'
for n in (192, 512): (raiz / f'icone-{n}.png').write_bytes(png(n))

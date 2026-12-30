"""Check PE architecture, native dependencies and exact embedded HTML/loader."""
import hashlib
from pathlib import Path
import struct
import sys


def verify(executable, page):
    data = executable.read_bytes()

    def read(fmt, offset):
        return struct.unpack_from('<' + fmt, data, offset)

    def u32(offset):
        return read('I', offset)[0]

    pe = u32(0x3C)
    assert data[:2] == b'MZ' and data[pe:pe+4] == b'PE\0\0'
    machine, count = read('HH', pe+4)
    opt = pe + 24
    assert machine == 0x8664 and read('H', opt) == (0x20B,), 'Expected PE32+ x64'
    assert read('H', opt+68) == (2,), 'Expected Windows GUI'
    sections = opt + read('H', pe+20)[0]

    def raw(rva):
        for i in range(count):
            addr, size, offset = read('III', sections + i*40 + 12)
            if addr <= rva < addr + size:
                return offset + rva - addr
        raise ValueError(f'RVA missing from PE: 0x{rva:x}')

    table = raw(u32(opt + 120))
    libs = set()
    while u32(table + 12):
        start = raw(u32(table + 12))
        libs.add(data[start:data.index(0, start)].decode('ascii').upper())
        table += 20
    assert libs and libs <= {'KERNEL32.DLL', 'MSVCRT.DLL', 'OLE32.DLL', 'SHELL32.DLL',
                             'SHLWAPI.DLL', 'USER32.DLL', 'GDI32.DLL', 'ADVAPI32.DLL',
                             'OLEAUT32.DLL', 'COMDLG32.DLL', 'SHCORE.DLL', 'COMBASE.DLL',
                             'API-MS-WIN-CORE-WINRT-L1-1-0.DLL', 'API-MS-WIN-CORE-WINRT-STRING-L1-1-0.DLL'}, libs

    resources = raw(u32(opt + 128))

    def item(*ids):
        node = resources
        for key in (*ids, None):
            n = sum(read('HH', node + 12))
            for i in range(n):
                kind, child = read('II', node + 16 + i*8)
                if key is None or kind == key:
                    node = resources + (child & 0x7FFFFFFF)
                    break
            else:
                raise ValueError(f'Resource {ids} not found')
        offset, size = read('II', node)
        return data[raw(offset):raw(offset)+size]

    assert page.stat().st_size > 0 and item(10, 10) == page.read_bytes(), 'Stale editor'
    assert hashlib.sha256(item(10, 11)).hexdigest() == (
        '462b36fd1be6ca9f7563466a89e57c41ef4a4def3e0a84fa885d203aea4a3aaf')
    assert b'Microsoft Corporation' in item(10, 12)
    assert b'PerMonitorV2' in item(24, 1)
    assert '轻绘'.encode('utf-16le') in item(16, 1)
    assert item(14, 1), 'App icon not found'
    print('Verified x64 Windows GUI, embedded editor, loader, icon, manifest and metadata')
    print('Imports', ', '.join(sorted(libs)))
    print('SHA256', hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    dist = Path(__file__).resolve().parent.parent / 'dist'
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else dist / 'QingHui.exe',
           Path(sys.argv[2]) if len(sys.argv) > 2 else dist / 'index.html')

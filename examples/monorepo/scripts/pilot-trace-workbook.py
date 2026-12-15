"""Reconcile the separately authored Fieldwork Dispatch XLSX without touching the live service."""
from hashlib import sha256
from io import BytesIO
from json import dumps
from pathlib import Path
from sys import argv, path
from xml.dom.minidom import parseString
from xml.etree import ElementTree as ET
from zipfile import ZipFile

path.insert(0, str(Path(__file__).resolve().parents[3] / 'plugins/contexture/skills/contexture/scripts'))
from workbook_tables import Workbook, DOCUMENT
from workbook_evidence import import_feature, compare_snapshot

SOURCE = Path(__file__).with_name('pilot-trace-dispatch.xlsx')
PIN = 'ced162c696d4ad906747818aa922c7820a7f1a84d60e38eea81474788f1e9498'
ROLES = {
    '00_START': 'start', '01_FEATURES': 'feature', '02_RULES': 'business-rule',
    '03_ARCHITECTURE': 'architecture-rule', '04_TODO': 'todo', '05_FUTURE': 'idea',
    '06_GAPS': 'gap', '07_TAGS': 'tag', '08_NOTES': 'note', '09_IN_FLIGHT': 'work',
    '10_DESIGN': 'design', '99_AGENT_RULES': 'agent-rule', '99_LISTS': 'lists',
    '99_AGENT_RECURRING_JOBS': 'job',
}


def digest(value):
    return sha256(dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def packaged(file):
    """Use the actual plugin reader and independently obtain the table extents."""
    workbook = Workbook(file)
    result = []
    try:
        data = workbook.package
        sheet_list = ET.fromstring(data.read('xl/workbook.xml')).find(DOCUMENT + 'sheets')
        for info in sheet_list:
            name = info.attrib['name']
            sheet = workbook[name]
            rows = []
            for pos, cells in sheet.rows():
                rows.extend([None] * (pos - len(rows) - 1))
                rows.append([cells.get(i) for i in range(1, max(cells) + 1)])
            xml = ET.fromstring(data.read(sheet.path))
            formulas = {c.attrib['r']: c.findtext(DOCUMENT + 'f') for c in xml.iter(DOCUMENT + 'c')
                        if c.find(DOCUMENT + 'f') is not None}
            table = ET.fromstring(data.read('xl/tables/' + Path(sheet.path).name))
            result.append(dict(name=name, gid=int(info.attrib['sheetId']), rows=rows, formulas=formulas,
                               hidden=info.get('state') == 'hidden', table=table.attrib['ref']))
        return result
    finally:
        workbook.close()


def independent(raw):
    """Read the pinned sample directly with a second parser. No plugin imports or formulas in this path."""
    with ZipFile(BytesIO(raw)) as data:
        def tags(part, name):
            return parseString(data.read(part)).getElementsByTagName(name)

        def targets(part, kind):
            links = tags(part, 'Relationship')
            assert all(link.getAttribute('Type').endswith('/' + kind) and not link.hasAttribute('TargetMode')
                       for link in links)
            return {link.getAttribute('Id'): link.getAttribute('Target') for link in links}

        parts = {'[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'}
        links = targets('xl/_rels/workbook.xml.rels', 'worksheet')
        result = []
        for info in tags('xl/workbook.xml', 'sheet'):
            part = links[info.getAttribute('r:id')]
            sheet = 'xl/' + part
            rel = 'xl/worksheets/_rels/' + part.split('/')[-1] + '.rels'
            table_id = tags(sheet, 'tablePart')[0].getAttribute('r:id')
            target = targets(rel, 'table')[table_id]
            assert target.startswith('../tables/')
            table = 'xl/' + target[3:]
            parts.update((sheet, rel, table))
            rows, formulas = [], {}
            for c in tags(sheet, 'c'):
                address = c.getAttribute('r')
                col, row = ord(address[0]) - 65, int(address[1:])
                assert int(c.parentNode.getAttribute('r')) == row and 1 <= row <= 20 and 0 <= col < 16
                while len(rows) < row:
                    rows.append(None)
                if rows[row - 1] is None:
                    rows[row - 1] = []
                values = rows[row - 1]
                assert len(values) == col, 'unexpected duplicate, unordered or missing cell'
                kind = c.getAttribute('t')
                if kind == 'inlineStr':
                    value = c.getElementsByTagName('t')[0].firstChild.data
                else:
                    value = c.getElementsByTagName('v')[0].firstChild.data
                    assert kind == 'n' or (kind == 'b' and value in ('0', '1'))
                    value = int(value) if kind == 'n' else value == '1'
                values.append(value)
                for f in c.getElementsByTagName('f'):
                    formulas[address] = f.firstChild.data
            assert [col.getAttribute('name') for col in tags(table, 'tableColumn')] == rows[0]
            result.append(dict(name=info.getAttribute('name'), gid=int(info.getAttribute('sheetId')), rows=rows,
                               hidden=info.getAttribute('state') == 'hidden', formulas=formulas,
                               table=tags(table, 'table')[0].getAttribute('ref')))
        assert len(data.namelist()) == len(parts) and set(data.namelist()) == parts, 'unsupported workbook parts'
        return result


def tamper_controls(raw, readings):
    """Alter real package entries and prove the independent comparison rejects each substitution."""
    controls = [
        ('outside-rule', 'xl/worksheets/sheet3.xml', 'Save the visit', 'Reject the visit'),
        ('step-number', 'xl/worksheets/sheet10.xml', '<v>2</v>', '<v>1</v>'),
        ('hidden-identity', 'xl/worksheets/sheet13.xml', '>contact<', '>missing<'),
        ('hidden-state', 'xl/workbook.xml', 'state="hidden"', 'state="visible"'),
        ('formula', 'xl/worksheets/sheet11.xml', 'COUNT(', 'SUM('),
        ('cached-total', 'xl/worksheets/sheet11.xml', '<v>2</v>', '<v>3</v>'),
        ('work-table-end', 'xl/tables/sheet10.xml', 'A1:D2', 'A1:D4'),
        ('inactive-job', 'xl/worksheets/sheet14.xml', '<v>0</v>', '<v>1</v>'),
    ]
    rejected = []
    with ZipFile(BytesIO(raw)) as original:
        for label, part, old, new in controls:
            buffer = BytesIO()
            with ZipFile(buffer, 'w') as modified:
                for name in original.namelist():
                    value = original.read(name)
                    if name == part:
                        assert value.count(old.encode()) == 1
                        value = value.replace(old.encode(), new.encode())
                    modified.writestr(name, value)
            altered = independent(buffer.getvalue())
            assert digest(altered) != digest(readings), label
            rejected.append(label)
    return rejected


def extract(file):
    raw = file.read_bytes()
    assert sha256(raw).hexdigest() == PIN, 'Dispatch source changed. Review the new workbook before comparison.'
    first = packaged(file)
    second = independent(file.read_bytes())
    assert digest(first) == digest(second), 'XLSX readers disagree on cells, formulas or sheet metadata'
    assert [t['name'] for t in first] == list(ROLES)
    rejected = tamper_controls(raw, first)
    tabs, formulas = [], []
    for info in first:
        name, rows = info['name'], info['rows']
        role = ROLES[name]
        for cell, formula in info['formulas'].items():
            cached = rows[int(cell[1:]) - 1][ord(cell[0]) - 65]
            formulas.append(dict(sheet=name, cell=cell, formula=formula, cached=str(cached)))
        tab = dict(name=name, role=role, rows=rows, gid=info['gid'], hidden=info['hidden'],
                   header=1, last_row=len(rows), table=info['table'],
                   table_end=int(info['table'].split(':')[1][1:]), versions=[PIN])
        if role == 'lists':
            tab['targets'] = ['rules', 'todo', 'work']
        tabs.append(tab)
    assert formulas == [dict(sheet='10_DESIGN', cell='C2', formula="COUNT('09_IN_FLIGHT'!B2:B4)", cached='2')]
    assert file.read_bytes() == raw, 'Workbook changed during extraction'
    return dict(product='dispatch', source=SOURCE.name, id='fieldwork-dispatch', formulas=formulas,
                inventory={t['name']: t['gid'] for t in tabs}, tabs=tabs,
                readers={'plugin': digest(first), 'independent': digest(second)}, rejected=rejected)


if __name__ == '__main__':
    if not __debug__:
        raise ValueError('The Fieldwork evidence checks require Python assertions.')
    if argv[1:] == ['--snapshot']:
        print(dumps(extract(SOURCE), ensure_ascii=False))
    else:
        root, dest = map(lambda value: Path(value).resolve(), argv[1:])
        file = dest / SOURCE.name
        with file.open('xb') as output:
            output.write(SOURCE.read_bytes())
        snapshot = extract(file)
        comparison = compare_snapshot(snapshot, root, 'dispatch')
        capture = import_feature(file, root, 'dispatch', 'visits', '01_FEATURES', '02_RULES', ['apps/dispatch'])
        assert [(r['id'], r['row']) for r in capture['records']] == [('feature:visits', 2), ('business-rule:contact', 4)]
        assert all(r['fields']['Workbook fingerprint'] == comparison['revision'] for r in capture['records'])
        assert all(d['fields']['Review status'] == 'Pending review' for d in comparison['drafts'])
        assert all('Instruction' not in d['fields'] for d in comparison['drafts'])
        assert sha256(file.read_bytes()).hexdigest() == comparison['revision'] == PIN
        (dest / 'source.json').write_text(dumps(snapshot, ensure_ascii=False))
        (dest / 'comparison.json').write_text(dumps(comparison, ensure_ascii=False))

"""Reproduce the standalone Dispatch sample. Neither a checkout nor a service supplies the source rows."""
from hashlib import sha256
from pathlib import Path
from sys import argv
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_STORED, ZipInfo

DOCUMENT = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELATIONS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def source():
    rule = 'Save the visit even if the site contact is missing. Show a warning and skip the confirmation.'
    policy = 'Only queue a notification when its selected contact is available.'
    title = 'A billing contact alone cannot receive a visit confirmation'
    assertion = "assert.deepEqual(result, { saved: true, status: 'missing-contact', warning: true });"
    def reference(key, text):
        return ['apps/dispatch/docs/' + key + '.html#' + key, sha256(text.encode()).hexdigest()[:12]]
    # Every position including each blank gap is part of this sample's source.
    return [
        ('start', '00_START', [['Instruction'], ['Use the site contact policy for Dispatch only.']]),
        ('feature', '01_FEATURES', [
            ['Feature ID', 'Friendly name', 'One-line summary', 'Feature rules (02)', 'Architecture rules (03)'],
            ['visits', 'Visits', rule, '1 rule', '1 rule']]),
        ('business-rule', '02_RULES', [
            ['Rule ID', 'Feature ID', 'Friendly name', 'Plain-English rule', 'Unit tests', 'Integration tests', 'Detail link', 'Text hash'],
            None, None, ['contact', 'visits', 'Choose the site contact', rule, 1, 0, *reference('contact', rule)]]),
        ('architecture-rule', '03_ARCHITECTURE', [
            ['Rule ID', 'Feature ID', 'Friendly name', 'Plain-English rule', 'Detail link', 'Text hash'],
            ['delivery', 'visits', 'Delivery policy', policy, *reference('delivery', policy)]]),
        ('todo', '04_TODO', [['To-do ID', 'Title', 'Rule IDs'], ['verify', title, 'contact']]),
        ('idea', '05_FUTURE', [['Future ID', 'Title'], ['reminder', 'Offer a reminder after the site adds a contact.']]),
        ('gap', '06_GAPS', [['Gap ID', 'Title'], ['missing-address', 'No customer address available.']]),
        ('tag', '07_TAGS', [['Tag', 'Description'], ['dispatch', 'Visit scheduling']]),
        ('note', '08_NOTES', [['Note ID', 'Text', 'Tags'], ['contact-policy', assertion, 'dispatch']]),
        ('work', '09_IN_FLIGHT', [
            ['Work ID', 'Step', 'Action', 'Todo IDs'], ['review', 1, 'Schedule a visit', 'verify'],
            None, ['review', 2, title, 'verify']]),
        ('design', '10_DESIGN', [['Item ID', 'Title', 'Steps'], ['visit', 'Missing contact warning', 2]]),
        ('agent-rule', '99_AGENT_RULES', [['No.', 'Rule', 'Applies when'],
                                          [1, 'Review each recipient independently.', 'Testing notifications']]),
        ('lists', '99_LISTS', [['Rules', 'To-do', 'Work'], ['contact', 'verify', 'review'], ['delivery']]),
        ('job', '99_AGENT_RECURRING_JOBS', [['Job ID', 'Enabled', 'Interval', 'Provider'],
                                          ['delivery-audit', False, 'Weekly', 'None']]),
    ]


def build(dest, sheets):
    main, rel = DOCUMENT[1:-1], RELATIONS[1:-1]
    package = 'http://schemas.openxmlformats.org/package/2006/relationships'
    types = ET.Element('Types', xmlns='http://schemas.openxmlformats.org/package/2006/content-types')
    ET.SubElement(types, 'Default', Extension='rels', ContentType='application/vnd.openxmlformats-package.relationships+xml')
    ET.SubElement(types, 'Default', Extension='xml', ContentType='application/xml')
    book = ET.Element('workbook', xmlns=main, **{'xmlns:r': rel})
    names = ET.SubElement(book, 'sheets')
    links = ET.Element('Relationships', xmlns=package)
    root = ET.Element('Relationships', xmlns=package)
    ET.SubElement(root, 'Relationship', Id='book', Type=rel + '/officeDocument', Target='xl/workbook.xml')
    with ZipFile(dest, 'x') as z:
        def put(name, xml, kind=None):
            if kind:
                ET.SubElement(types, 'Override', PartName='/' + name,
                              ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.' + kind + '+xml')
            z.writestr(ZipInfo(name), ET.tostring(xml, encoding='utf-8', xml_declaration=True), compress_type=ZIP_STORED)
        for gid, (role, name, rows) in enumerate(sheets, 1):
            index = str(gid)
            key = 'sheet' + index
            ET.SubElement(names, 'sheet', name=name, sheetId=index,
                          state='hidden' if role == 'lists' else 'visible', **{'r:id': key})
            ET.SubElement(links, 'Relationship', Id=key, Type=rel + '/worksheet', Target='worksheets/' + key + '.xml')
            sheet = ET.Element('worksheet', xmlns=main, **{'xmlns:r': rel})
            data = ET.SubElement(sheet, 'sheetData')
            for row, cells in enumerate(rows, 1):
                if cells is None:
                    continue
                line = ET.SubElement(data, 'row', r=str(row))
                for col, value in enumerate(cells):
                    address = chr(65 + col) + str(row)
                    if isinstance(value, str):
                        cell = ET.SubElement(line, 'c', r=address, t='inlineStr')
                        ET.SubElement(ET.SubElement(cell, 'is'), 't').text = value
                    else:
                        cell = ET.SubElement(line, 'c', r=address, t='b' if type(value) is bool else 'n')
                        if role == 'design' and address == 'C2':
                            ET.SubElement(cell, 'f').text = 'COUNT(\'09_IN_FLIGHT\'!B2:B4)'
                        ET.SubElement(cell, 'v').text = str(int(value))
            end = 2 if role in ('business-rule', 'work') else len(rows)
            table = ET.Element('table', xmlns=main, id=index, name='Table' + index, displayName='Table' + index,
                               ref='A1:' + chr(64 + len(rows[0])) + str(end))
            cols = ET.SubElement(table, 'tableColumns', count=str(len(rows[0])))
            for n, title in enumerate(rows[0], 1):
                ET.SubElement(cols, 'tableColumn', id=str(n), name=title)
            parts = ET.SubElement(sheet, 'tableParts', count='1')
            ET.SubElement(parts, 'tablePart', **{'r:id': 'table'})
            tables = ET.Element('Relationships', xmlns=package)
            ET.SubElement(tables, 'Relationship', Id='table', Type=rel + '/table', Target='../tables/' + key + '.xml')
            put('xl/tables/' + key + '.xml', table, 'table')
            put('xl/worksheets/' + key + '.xml', sheet, 'worksheet')
            put('xl/worksheets/_rels/' + key + '.xml.rels', tables)
        put('xl/workbook.xml', book, 'sheet.main')
        put('xl/_rels/workbook.xml.rels', links)
        put('_rels/.rels', root)
        put('[Content_Types].xml', types)


if __name__ == '__main__':
    build(Path(argv[1]), source())

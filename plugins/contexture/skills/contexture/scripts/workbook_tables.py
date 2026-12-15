"""Read cached text, booleans and numeric counts from named XLSX tables without executing formulas."""
import posixpath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

DOCUMENT = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELATIONS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def text_value(cell):
    # Shared and inline strings can be plain text or a sequence of rich-text runs.
    return (cell.findtext(DOCUMENT + "t") or "") + "".join(
        run.findtext(DOCUMENT + "t") or "" for run in cell.findall(DOCUMENT + "r"))


class Sheet:
    def __init__(self, package, title, path, strings):
        self.package, self.title, self.path, self.strings = package, title, path, strings

    def rows(self):
        with self.package.open(self.path) as stream:
            for event, row in ET.iterparse(stream, events=("end",)):
                if row.tag != DOCUMENT + "row":
                    continue
                values = {}
                for cell in row.findall(DOCUMENT + "c"):
                    address = re.fullmatch(r"([A-Z]+)\d+", cell.get("r", ""))
                    if not address:
                        raise ValueError("XLSX cell has no valid coordinate")
                    column = 0
                    for letter in address[1]:
                        column = column * 26 + ord(letter) - ord("A") + 1
                    raw = cell.findtext(DOCUMENT + "v")
                    kind = cell.get("t", "n")
                    if kind == "inlineStr":
                        inline = cell.find(DOCUMENT + "is")
                        value = text_value(inline) if inline is not None else ""
                    elif raw is None or raw == "":
                        value = None
                    elif kind == "s":
                        value = self.strings[int(raw)]
                    elif kind == "n":
                        value = float(raw) if any(c in raw for c in ".eE") else int(raw)
                    elif kind == "b":
                        value = raw == "1"
                    else:
                        value = raw
                    values[column] = value
                yield int(row.attrib["r"]), values
                row.clear()


class Workbook:
    def __init__(self, path):
        self.package = ZipFile(path)
        try:
            workbook = ET.fromstring(self.package.read("xl/workbook.xml"))
            relationships = ET.fromstring(self.package.read("xl/_rels/workbook.xml.rels"))
            sheets = {}
            self.strings = []
            for link in relationships:
                if link.get("TargetMode") == "External":
                    continue
                target = link.attrib["Target"]
                part = posixpath.normpath(target.lstrip("/") if target.startswith("/") else posixpath.join("xl", target))
                if not part.startswith("xl/"):
                    raise ValueError("invalid XLSX relationship target")
                if link.attrib["Type"].endswith("/sharedStrings"):
                    strings = ET.fromstring(self.package.read(part))
                    self.strings = [text_value(entry) for entry in strings.findall(DOCUMENT + "si")]
                elif link.attrib["Type"].endswith("/worksheet"):
                    sheets[link.attrib["Id"]] = part
            self.sheets = {s.attrib["name"]: sheets[s.attrib[RELATIONS + "id"]]
                           for s in workbook.findall("./" + DOCUMENT + "sheets/" + DOCUMENT + "sheet")
                           if s.attrib[RELATIONS + "id"] in sheets}
        except Exception:
            self.package.close()
            raise

    def __getitem__(self, title):
        return Sheet(self.package, title, self.sheets[title], self.strings)

    def close(self):
        self.package.close()

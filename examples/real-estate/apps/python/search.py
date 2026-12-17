import re


def search(homes, query):
    def number(name):
        raw = query.get(name, "")
        return int(raw) if re.fullmatch("[0-9]{1,9}", raw) else 0

    term = query.get("q", "").lower().strip()
    maximum, minimum = number("max"), number("beds")
    open_only = query.get("view") == "open" or (not query.get("view") and "open" in query)
    matches = [row for row in homes if term in (row["address"]+" "+row["district"]).lower()
               and (not maximum or row["price"] <= maximum) and row["beds"] >= minimum
               and (not open_only or row["openHouse"])]
    mode = query.get("sort")
    if mode in ("low", "high"):
        matches.sort(key=lambda row: row["price"], reverse=mode == "high")
    if mode == "new":
        matches.sort(key=lambda row: row["days"])
    return matches

from datetime import date


def inventory(reviewed, suggestions):
    # SOURCE-01 · Public listings come from the reviewed snapshot alone.
    today = date.fromisoformat(reviewed["today"])
    return [dict(row, days=max(0, (today-date.fromisoformat(row["listed"])).days))
            for row in reviewed["homes"]]

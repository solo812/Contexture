def tour(homes, request):
    # TOUR-01 · Exactly 24 hours is sufficient.
    if not isinstance(request, dict) or not any(row["id"] == request.get("id") for row in homes):
        return 404, "Choose a listed home."
    hours = request.get("hours")
    if hours not in (23, 24, 48, 72):
        return 400, "Choose an offered time."
    if hours < 24:
        return 422, "Please give at least 24 hours’ notice."
    return 200, f"Tour requested for {request['id']} in {int(hours)} hours. Simulation only."

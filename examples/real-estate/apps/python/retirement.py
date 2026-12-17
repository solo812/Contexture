def current_path(path):
    # LEGACY-01 · Hide the navigation link while keeping both old addresses.
    return {"/classic": "/", "/api/classic": "/api/listings"}.get(path, path)

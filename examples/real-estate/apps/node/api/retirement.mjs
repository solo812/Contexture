// LEGACY-01 · Navigation retired. Existing links and importers keep their routes.
export function currentPath(path) {
  if (path==='/classic') return '/';
  if (path==='/api/classic') return '/api/listings';
  return path;
}

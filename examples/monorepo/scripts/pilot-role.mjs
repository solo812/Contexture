// Exercise scoped API roles without adding credentials to browser storage or URLs.
export async function usePilotRole(target, origin, credential) {
  await target.route(origin + '/api/**', (route) =>
    route.continue({
      headers: { authorization: 'Bearer ' + credential, ...route.request().headers() },
    })
  );
}

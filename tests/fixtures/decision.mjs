import assert from 'node:assert/strict';

// The first decision registers the reviewer and derives a signing key twice.
// Give the server its own deadline, then check the UI with the usual short wait.
export async function confirmDecision(page,accept){
  const [response]=await Promise.all([
    page.waitForResponse(r=>{
      const path=new URL(r.url()).pathname;
      return r.request().method()==='POST' && (path.endsWith('/context/protection/decide') ||
        (!r.ok() && path.endsWith('/context/protection/approver')));
    },{timeout:30000}),
    page.getByRole('button',{name:accept?'Confirm approval':'Confirm denial',exact:true}).click(),
  ]);
  assert.ok(response.ok(),`Review request failed with HTTP ${response.status()} at ${new URL(response.url()).pathname}`);
}

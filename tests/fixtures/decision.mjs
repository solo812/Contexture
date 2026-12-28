import assert from 'node:assert/strict';

// Fill in the review the way a person does, then wait for the server's answer.
export async function decideInPage(page,accept,{email,note,owner}){
  const sentence=page.getByLabel(/^Please type "rule .+ protection overwritten" below to overwrite this locked protection\.$/);
  await sentence.waitFor();
  const label=await page.locator('label').filter({has:sentence}).innerText();
  // The page asks for the email once and remembers it.
  // The Description help text also mentions the Git email, so match the field by its own name.
  const field=page.getByRole('textbox',{name:/^Your Git email/});
  if(await field.count())await field.fill(email);
  await page.getByRole('textbox',{name:/^Description/}).fill(note);
  if(owner)await page.getByLabel('Owner token').fill(owner);
  if(accept)await sentence.fill('  '+/"(.+)"/.exec(label)[1].toUpperCase()+' ');
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/context/protection/decide'),{timeout:30000}),
    page.getByRole('button',{name:accept?'Approve change':'Deny change',exact:true}).click(),
  ]);
  assert.ok(response.ok(),`Review request failed with HTTP ${response.status()} at ${new URL(response.url()).pathname}`);
}

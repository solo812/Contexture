import {createHash} from 'node:crypto';
const sha=text=>createHash('sha256').update(text).digest('hex');
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const inline=text=>escape(text).replace(/`([^`]+)`/g,'<code>$1</code>');
export const pages=[
  {file:'file-fingerprints.html',label:'File fingerprints',heading:'Check manual edits between sessions',
    title:'How file fingerprints work',scripts:['drift']},
  {file:'merge-review.html',label:'Merge review',heading:'Reconcile a guide changed on both branches',
    title:'When two branches change one file',scripts:['merge','protection','audit','signatures']}
];


// The selected manual sections use paragraphs, inline code, level-four
// headings and shell blocks. Fail visibly on an unexpected format.
export function section(manual,heading){
  const parts=manual.split('### '+heading+'\n');
  if(parts.length!==2)throw Error('Expected one guide section for '+heading);
  const [lead,...blocks]=parts[1].split(/\n#{2,3} /,1)[0].trim().split(/\n\n(?=#### )/);
  if(!blocks.length)throw Error('Missing subsections in '+heading);
  const paragraphs=body=>body.split('\n\n').map(block=>{
    if(block.startsWith('```sh\n')&&block.endsWith('\n```'))
      return '<pre tabindex="0"><code>'+escape(block.slice(6,-4))+'</code></pre>';
    if(block.includes('\n'))throw Error('Unsupported guide block in '+heading);
    return '<p>'+inline(block)+'</p>';
  }).join('\n');
  return {lead:inline(lead),sections:blocks.map(block=>{
    const [line,...body]=block.split('\n');
    const title=line.slice(5);
    const id=title.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replaceAll(' ','-');
    if(!id)throw Error('Missing subsection title in '+heading);
    return {title:escape(title),id,body:paragraphs(body.join('\n').trim())};
  })};
}

// Real byte sequences and SHA-256 values for the fictional refund policy.
function example(days,fee){
  const code=['// Booking','const days = '+days+';','','// Conditions','// Payment','','const fee = '+fee+';',''].join('\n');
  return {days,fee,code,hash:sha(code)};
}
const original=example(7,1),a=example(14,1),b=example(7,2),combined=example(14,2);
const short=file=>'<code>'+file.hash.slice(0,12)+'…</code>';
const policy=file=>file.days+' days <span>·</span> $'+file.fee+' fee';
const branch=(name,file)=>'<div class="branch"><strong>'+name+'</strong><div>'+policy(file)+'</div>'+short(file)+'</div>';

export function demo(merge){
  const choices=merge?[
    ['Both edits',combined,'Review required','A refund on day 10 costs $2. Check both boundaries and the fee before accepting this result.'],
    ['Keep A',a,'Fee change lost','A refund on day 10 costs $1. This version lost the $2 fee from branch B.'],
    ['Keep B',b,'Window change lost','A refund on day 10 is denied. This version lost the 14-day window from branch A.']
  ]:[
    ['Edit the fee',b,'Contents changed','The fee changed from $1 to $2. Review the affected rule and tests before updating the inventory.'],
    ['Touch only',original,'Same contents','The modification time changed. Reading the bytes again yields the saved fingerprint.'],
    ['Restore time',b,'Contents changed','The fee changed, but the modification time was restored. A full read still detects the new bytes.'],
    ['Revert',original,'Same contents','The saved bytes match again. A snapshot cannot reconstruct the temporary edit.']
  ];
  const intro=merge?
    '<div class="fork">'+branch('Branch A',a)+branch('Branch B',b)+'</div>'+
    '<svg class="join" viewBox="0 0 400 32" preserveAspectRatio="none" aria-hidden="true"><path d="M98 0v4q0 10 10 10h184q10 0 10-10V0M200 14v18" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>':'';
  const controls=choices.map(([name],i)=>'<button type="button" aria-pressed="'+(i===0)+'" aria-controls="result-'+i+'">'+name+'</button>').join('');
  const results=choices.map(([,file,status,explanation],i)=>
    '<section id="result-'+i+'"'+(i?' hidden':'')+'><div class="result"><div><small>'+(merge?'Staged result':'Current file')+'</small>'+
    '<strong>'+policy(file)+'</strong></div><div><small>SHA-256</small>'+short(file)+'</div></div>'+
    '<p class="note"><b>'+status+'.</b> '+explanation+'</p>'+
    '<details><summary>View exact bytes and full SHA-256</summary><pre><code>'+escape(file.code)+'</code></pre>'+
    '<p>UTF-8 with LF line endings and a final newline</p><code class="hash">'+file.hash+'</code></details></section>').join('\n');
  return '<figure><figcaption><strong>Refund policy</strong> <span>Interactive example</span></figcaption>'+
    '<div class="original"><span>'+(merge?'Common base':'Last inventory')+'</span> '+policy(original)+' '+short(original)+'</div>'+
    intro+'<div class="controls" role="group" aria-label="'+(merge?'Choose a merge result':'Choose a file change')+'">'+controls+
    '</div><div aria-live="polite">'+results+'</div></figure>';
}

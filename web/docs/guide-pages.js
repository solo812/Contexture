const buttons=document.querySelectorAll('.controls button');
for(const button of buttons){
  button.addEventListener('click',()=>{
    for(const option of buttons){
      option.setAttribute('aria-pressed',String(option===button));
      document.getElementById(option.getAttribute('aria-controls')).hidden=option!==button;
    }
  });
}

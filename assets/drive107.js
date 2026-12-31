(()=>{
const root=document.querySelector('#carplay');
if(!root)return;
const buttons=Array.from(root.querySelectorAll('button[data-view]'));
const pictures=Array.from(root.querySelectorAll('.drive18 img'));
function show(index){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
 pictures.forEach((img,i)=>img.hidden=i!==index);
}
buttons.forEach((b,i)=>b.onclick=()=>show(i));
show(0);
})();
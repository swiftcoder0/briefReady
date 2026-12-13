const clamp=n=>Math.max(.35,Math.min(2.2,n));
export function zoomAt(v,k,x,y){
  const z=clamp(k);
  return {x:x-(x-v.x)*z/v.z,y:y-(y-v.y)*z/v.z,z};
}
export function viewport(canvas,world,clear){
  const el=id=>document.getElementById(id);
  let v={x:0,y:0,z:1}, bounds=[], moved=false;
  function set(next,animate=false){
    v=next;
    world.style.transition=animate?"transform .32s var(--ease)":"none";
    world.style.transform="translate("+v.x+"px,"+v.y+"px) scale("+v.z+")";
    el("scale").textContent=Math.round(v.z*100)+"%";
  }
  const center=()=>[canvas.clientWidth/2,canvas.clientHeight/2];
  function fit(animate=true,reset=false,overview=false){
    if(!bounds.length||!canvas.clientWidth)return;
    const [x,y]=center();
    const left=Math.min(...bounds.map(n=>n.x-n.w/2)),right=Math.max(...bounds.map(n=>n.x+n.w/2));
    const w=(right-left)/2;
    const top=Math.min(...bounds.map(n=>n.y-n.h/2)),bottom=Math.max(...bounds.map(n=>n.y+n.h/2));
    const z=reset?1:Math.max(overview?.05:.68,Math.min(1,(x-24)/w,(2*y-116)/(bottom-top)));
    set({x:x-(w*z<x?(left+right)*z/2:0),y:Math.max(y-(top+bottom)*z/2,46-top*z),z},animate);
    if(bottom-top>2*y/z && bounds.some(n=>n.y< -120))set({x,y,z},animate);
  }
  function reveal(n,space=0){
    const w=canvas.clientWidth-space,h=canvas.clientHeight-(!space&&!el("map-preview").hidden?el("map-preview").offsetHeight:0);
    const x=n.x*v.z+v.x,y=n.y*v.z+v.y;
    if(space||x-n.w*v.z/2<8||x+n.w*v.z/2>w-8||y-n.h*v.z/2<8||y+n.h*v.z/2>h-54)
      set({...v,x:w/2-n.x*v.z,y:h/2-n.y*v.z},true);
  }
  const zoom=k=>set(zoomAt(v,v.z*k,...center()),true);
  el("plus").onclick=()=>zoom(1.2);
  el("minus").onclick=()=>zoom(1/1.2);
  el("fit").onclick=()=>fit(true,false,true);
  el("reset").onclick=()=>fit(true,true);
  canvas.onwheel=e=>{
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    set(zoomAt(v,v.z*Math.exp(-Math.sign(e.deltaY)*.12),e.clientX-r.left,e.clientY-r.top));
  };
  canvas.onkeydown=e=>{
    if(["+","=","-"].includes(e.key))zoom(e.key==="-"?1/1.2:1.2);
    else if(e.key.startsWith("Arrow"))set({...v,x:v.x+({ArrowLeft:60,ArrowRight:-60}[e.key]||0),y:v.y+({ArrowUp:60,ArrowDown:-60}[e.key]||0)},true);
    else return;
    e.preventDefault();
  };
  const pointers=new Map();
  function geometry(){
    const [[x,y],[u,w]=[x,y]]=[...pointers.values()];
    const r=canvas.getBoundingClientRect();
    return [(x+u)/2-r.left,(y+w)/2-r.top,Math.hypot(x-u,y-w)];
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||e.target.closest("button")&&e.pointerType!=="touch")return;
    if(!pointers.size)moved=false;
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(!e.target.closest("button"))canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;
    const [x,y,d]=geometry();
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    const [u,w,b]=geometry();
    if(!moved&&Math.hypot(u-x,w-y)<1&&b===d)return;
    moved=true;
    canvas.setPointerCapture(e.pointerId);
    set(zoomAt({...v,x:v.x+u-x,y:v.y+w-y},d&&b?v.z*b/d:v.z,u,w));
  };
  canvas.onpointerup=e=>{
    if(pointers.delete(e.pointerId)&&!moved&&!e.target.closest("button"))clear();
  };
  canvas.onpointercancel=e=>pointers.delete(e.pointerId);
  let lastSize="";
  new ResizeObserver(()=>{
    const size=canvas.clientWidth+"x"+canvas.clientHeight;
    if(canvas.clientWidth&&lastSize!==size){lastSize=size;fit(false);}
  }).observe(canvas);
  return {fit,set,reveal,get:()=>v,measure:pos=>bounds=[...pos.values()]};
}

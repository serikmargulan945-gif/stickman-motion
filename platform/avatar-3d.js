const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
let THREE=null, loading=null;
function loadThree(){if(!loading)loading=import(THREE_URL).then(m=>(THREE=m,m)).catch(()=>null);return loading;}
function makeModel(){
 const g=new THREE.Group();
 const wood=new THREE.MeshStandardMaterial({color:0xc99a62,roughness:.72});
 const light=new THREE.MeshStandardMaterial({color:0xe5c18b,roughness:.68});
 const joint=new THREE.MeshStandardMaterial({color:0xb98550,roughness:.6});
 const ball=(x,y,z,sx,sy,sz,mat=wood)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);g.add(m);};
 const rod=(a,b,r1,r2,mat=wood)=>{const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A);const m=new THREE.Mesh(new THREE.CylinderGeometry(r2,r1,d.length(),18),mat);m.position.copy(A).add(B).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());g.add(m);};
 ball(0,2.72,0,.31,.43,.27,light);rod([0,2.34,0],[0,2.18,0],.11,.11,joint);
 ball(0,1.76,0,.48,.58,.29,wood);ball(0,1.12,0,.31,.16,.25,joint);ball(0,.77,0,.39,.38,.28,light);
 for(const s of [-1,1]){ball(s*.48,2.08,0,.18,.18,.18,joint);rod([s*.48,2.04,0],[s*.55,1.45,0],.14,.105,wood);ball(s*.55,1.43,0,.12,.12,.12,joint);rod([s*.55,1.42,0],[s*.57,.83,0],.105,.075,light);ball(s*.57,.72,.015,.09,.15,.07,wood);ball(s*.25,.55,0,.17,.17,.17,joint);rod([s*.25,.53,0],[s*.28,-.22,0],.16,.105,wood);ball(s*.28,-.25,0,.115,.12,.115,joint);rod([s*.28,-.26,0],[s*.29,-.95,0],.105,.075,light);ball(s*.29,-1.03,.09,.14,.11,.27,wood);}
 g.position.y=.18;return g;
}
function mount(canvas){
 if(canvas.dataset.ready==="1"||!THREE)return;const host=canvas.parentElement;if(!host)return;
 try{const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(34,1,.1,30);camera.position.set(0,1.2,7.2);camera.lookAt(0,1.15,0);
 scene.add(new THREE.HemisphereLight(0xffe8c8,0x46301d,2.1));const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(-3,5,5);scene.add(key);const fill=new THREE.DirectionalLight(0xe7b77e,1.1);fill.position.set(3,2,-3);scene.add(fill);
 const model=makeModel();scene.add(model);let dragging=false,lastX=0;
 canvas.addEventListener("pointerdown",e=>{dragging=true;lastX=e.clientX;canvas.setPointerCapture(e.pointerId);});canvas.addEventListener("pointermove",e=>{if(dragging){model.rotation.y+=(e.clientX-lastX)*.012;lastX=e.clientX;}});canvas.addEventListener("pointerup",()=>dragging=false);canvas.addEventListener("pointercancel",()=>dragging=false);
 const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};const ro=new ResizeObserver(resize);ro.observe(host);resize();
 let active=true,frame=0;const draw=()=>{if(!active)return;frame=requestAnimationFrame(draw);if(!dragging)model.rotation.y+=.0015;renderer.render(scene,camera);};draw();canvas.dataset.ready="1";canvas.hidden=false;const fallback=host.querySelector(".editor-avatar");if(fallback)fallback.hidden=true;canvas.setAttribute("aria-label","3D-манекен. Перетаскивай для поворота.");
 }catch(e){console.warn("3D mannequin preview unavailable",e);}
}
async function start(){if(!await loadThree())return;document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount);const observer=new MutationObserver(()=>document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount));observer.observe(document.body,{childList:true,subtree:true});}
if(typeof document!=="undefined"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();}
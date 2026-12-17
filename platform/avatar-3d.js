const THREE_URL="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
let THREE=null,loading=null;
function loadThree(){if(!loading)loading=import(THREE_URL).then(m=>(THREE=m,m)).catch(()=>null);return loading;}
function createRig(){
 const root=new THREE.Group();
 const wood=new THREE.MeshStandardMaterial({color:0xc99a62,roughness:.72});
 const pale=new THREE.MeshStandardMaterial({color:0xe5c18b,roughness:.68});
 const jointMat=new THREE.MeshStandardMaterial({color:0xb98550,roughness:.6});
 const sphere=(parent,x,y,z,sx,sy,sz,mat)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;};
 const segment=(parent,length,rTop,rBottom,mat)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(rTop,rBottom,length,18),mat);m.position.y=-length/2;parent.add(m);return m;};
 const torso=new THREE.Group();torso.position.y=1.72;root.add(torso);
 sphere(torso,0,0,0,.48,.58,.29,wood);
 const neck=new THREE.Group();neck.position.y=.58;torso.add(neck);sphere(neck,0,.1,0,.12,.13,.12,jointMat);
 const head=new THREE.Group();head.position.y=.23;neck.add(head);sphere(head,0,.24,0,.31,.43,.27,pale);
 const waist=new THREE.Group();waist.position.y=-.64;torso.add(waist);sphere(waist,0,0,0,.31,.16,.25,jointMat);
 const pelvis=new THREE.Group();pelvis.position.y=-.18;waist.add(pelvis);sphere(pelvis,0,-.14,0,.39,.38,.28,pale);
 const arms=[],legs=[];
 for(const side of [-1,1]){
  const shoulder=new THREE.Group();shoulder.position.set(side*.48,.32,0);torso.add(shoulder);sphere(shoulder,0,0,0,.18,.18,.18,jointMat);
  segment(shoulder,.59,.105,.14,wood);
  const elbow=new THREE.Group();elbow.position.y=-.59;shoulder.add(elbow);sphere(elbow,0,0,0,.12,.12,.12,jointMat);segment(elbow,.59,.075,.105,pale);
  const hand=new THREE.Group();hand.position.y=-.59;elbow.add(hand);sphere(hand,0,-.08,0,.09,.15,.07,wood);arms.push({shoulder,elbow,hand,side});
  const hip=new THREE.Group();hip.position.set(side*.25,-.26,0);pelvis.add(hip);sphere(hip,0,0,0,.17,.17,.17,jointMat);segment(hip,.75,.105,.16,wood);
  const knee=new THREE.Group();knee.position.y=-.75;hip.add(knee);sphere(knee,0,0,0,.115,.12,.115,jointMat);segment(knee,.72,.075,.105,pale);
  const foot=new THREE.Group();foot.position.set(0,-.72,.09);knee.add(foot);sphere(foot,0,-.04,.06,.14,.11,.27,wood);legs.push({hip,knee,foot,side});
 }
 root.position.y=.0;
 return {root,torso,neck,head,waist,pelvis,arms,legs};
}
function mount(canvas){
 if(canvas.dataset.ready==="1"||!THREE)return;const host=canvas.parentElement;if(!host)return;
 try{const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.1,30);camera.position.set(0,1.15,8.0);camera.lookAt(0,1.15,0);
 scene.add(new THREE.HemisphereLight(0xffe8c8,0x46301d,2.1));const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(-3,5,5);scene.add(key);const fill=new THREE.DirectionalLight(0xe7b77e,1.1);fill.position.set(3,2,-3);scene.add(fill);
 const rig=createRig();scene.add(rig.root);let dragging=false,lastX=0,pose="relaxed";
 const poseButtons=document.createElement("div");poseButtons.className="avatar-pose-controls";poseButtons.innerHTML='<button type="button" data-pose="relaxed">Обычная</button><button type="button" data-pose="t">Т-поза</button><button type="button" data-pose="hands">Руки вверх</button>';host.appendChild(poseButtons);
 poseButtons.addEventListener("click",e=>{const b=e.target.closest("[data-pose]");if(b){pose=b.dataset.pose;poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));}});poseButtons.querySelector("[data-pose=relaxed]").classList.add("active");
 canvas.addEventListener("pointerdown",e=>{dragging=true;lastX=e.clientX;canvas.setPointerCapture(e.pointerId);});canvas.addEventListener("pointermove",e=>{if(dragging){rig.root.rotation.y+=(e.clientX-lastX)*.012;lastX=e.clientX;}});canvas.addEventListener("pointerup",()=>dragging=false);canvas.addEventListener("pointercancel",()=>dragging=false);
 const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};const ro=new ResizeObserver(resize);ro.observe(host);resize();
 let active=true,frame=0;const smooth=(a,b,t)=>a+(b-a)*Math.min(1,t);const draw=()=>{if(!active)return;frame=requestAnimationFrame(draw);const time=performance.now()*.001;const armTarget=pose==="t"?Math.PI/2:pose==="hands"?Math.PI*.88:0;
  rig.arms.forEach(a=>{const target=pose==="relaxed"?0:armTarget*a.side;a.shoulder.rotation.z=smooth(a.shoulder.rotation.z,target,.09);a.elbow.rotation.z=smooth(a.elbow.rotation.z,pose==="hands"?-.12:0,.08);});
  rig.torso.rotation.z=smooth(rig.torso.rotation.z,pose==="relaxed"?0:0,.08);rig.head.rotation.y=Math.sin(time*.45)*.035;rig.torso.position.y=1.72+Math.sin(time*1.7)*.012;
  if(!dragging)rig.root.rotation.y+=.0012;renderer.render(scene,camera);};draw();canvas.dataset.ready="1";canvas.hidden=false;
 const fallback=host.querySelector(".editor-avatar");if(fallback)fallback.hidden=true;canvas.setAttribute("aria-label","Объёмный деревянный манекен. Перетаскивай для поворота. Используй кнопки поз.");
 }catch(e){console.warn("3D mannequin preview unavailable",e);}
}
async function start(){if(!await loadThree())return;document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount);const observer=new MutationObserver(()=>document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount));observer.observe(document.body,{childList:true,subtree:true});}
if(typeof document!=="undefined"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();}
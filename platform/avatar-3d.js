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
 const arms=[],legs=[],hands=[];
 for(const side of [-1,1]){
  const shoulder=new THREE.Group();shoulder.position.set(side*.48,.32,0);torso.add(shoulder);sphere(shoulder,0,0,0,.18,.18,.18,jointMat);
  segment(shoulder,.59,.105,.14,wood);
  const elbow=new THREE.Group();elbow.position.y=-.59;shoulder.add(elbow);sphere(elbow,0,0,0,.12,.12,.12,jointMat);segment(elbow,.59,.075,.105,pale);
  const hand=new THREE.Group();hand.position.y=-.59;elbow.add(hand);
  const palm=new THREE.Group();palm.position.set(0,-.075,0);hand.add(palm);
  sphere(palm,0,0,0,.112,.17,.078,wood);
  sphere(palm,0,-.045,.012,.105,.105,.079,pale);
  const fingers=[];
  for(let f=0;f<5;f++){
   const isThumb=f===0;
   const spread=isThumb?0:(f-2)*.047;
   const offset=isThumb?side*.105:spread;
   const baseY=isThumb?-.025:-.145;
   const finger=new THREE.Group();finger.position.set(offset,baseY,isThumb?.012:.006);finger.rotation.z=isThumb?-side*.68:(f-2)*-.075;palm.add(finger);const joints=[];
   const lengths=isThumb?[.09,.07]:f===4?[.095,.075,.055]:f===1?[.112,.086,.064]:[.12,.09,.066];
   let parent=finger;
   lengths.forEach((len,index)=>{const radius=index===0?.019:.015;const bone=new THREE.Mesh(new THREE.CylinderGeometry(radius*.82,radius,len,12),pale);bone.position.y=-len/2;parent.add(bone);const joint=new THREE.Group();joint.position.y=-len;parent.add(joint);sphere(joint,0,0,0,radius*1.08,radius*1.08,radius*1.08,jointMat);joints.push(joint);parent=joint;});
   fingers.push({group:finger,joints,index:f});
  }
  hands.push({group:hand,fingers,side});arms.push({shoulder,elbow,hand,side});
  const hip=new THREE.Group();hip.position.set(side*.25,-.26,0);pelvis.add(hip);sphere(hip,0,0,0,.17,.17,.17,jointMat);segment(hip,.75,.105,.16,wood);
  const knee=new THREE.Group();knee.position.y=-.75;hip.add(knee);sphere(knee,0,0,0,.115,.12,.115,jointMat);segment(knee,.72,.075,.105,pale);
  const foot=new THREE.Group();foot.position.set(0,-.72,.09);knee.add(foot);sphere(foot,0,-.04,.06,.14,.11,.27,wood);legs.push({hip,knee,foot,side});
 }
 root.position.y=.0;
 return {root,torso,neck,head,waist,pelvis,arms,legs,hands};
}
function mount(canvas){
 if(canvas.dataset.ready==="1"||!THREE)return;const host=canvas.parentElement;if(!host)return;
 try{const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.1,30);camera.position.set(0,1.15,8.0);camera.lookAt(0,1.15,0);
 scene.add(new THREE.HemisphereLight(0xffe8c8,0x46301d,2.1));const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(-3,5,5);scene.add(key);const fill=new THREE.DirectionalLight(0xe7b77e,1.1);fill.position.set(3,2,-3);scene.add(fill);
 const rig=createRig();scene.add(rig.root);let dragging=false,lastX=0,pose="relaxed",seatedPose=null;
 const poseButtons=document.createElement("div");poseButtons.className="avatar-pose-controls";poseButtons.innerHTML='<button type="button" data-pose="relaxed">Обычная</button><button type="button" data-pose="t">Т-поза</button><button type="button" data-pose="hands">Руки вверх</button><button type="button" data-pose="seated">Сидя</button><button type="button" data-pose="motion">Motion</button><button type="button" data-pose="walk">Ходьба</button><button type="button" data-pose="run">Бег</button><button type="button" data-pose="jump">Прыжок</button>';host.appendChild(poseButtons);
 poseButtons.addEventListener("click",e=>{const b=e.target.closest("[data-pose]");if(b){pose=b.dataset.pose;poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));}});poseButtons.querySelector("[data-pose=relaxed]").classList.add("active");

 // Public bridge for the output of mapSeatedMotionToAvatarPose + SeatedPoseSmoother.
 canvas.setSeatedPose=(value)=>{
  if(!value||value.profile!=="seated"||!value.joints||typeof value.joints!=="object")return false;
  seatedPose=value;pose="motion";
  poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.pose==="motion"));
  return true;
 };
 canvas.clearSeatedPose=()=>{seatedPose=null;pose="relaxed";poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.pose==="relaxed"));};
 const jointPanel=document.createElement("section");jointPanel.className="avatar-joint-panel";jointPanel.innerHTML='<div class="avatar-joint-panel-title">Настройка суставов</div><div class="avatar-joint-grid"></div><button type="button" class="avatar-joint-reset">Сбросить суставы</button>';host.appendChild(jointPanel);
 const jointGrid=jointPanel.querySelector(".avatar-joint-grid");
 const controls=[
  ["headY","Голова · поворот",rig.head,"y"],["headX","Голова · наклон",rig.head,"x"],
  ["torsoZ","Корпус · наклон",rig.torso,"z"],
  ["leftShoulder","Левое плечо",rig.arms[0].shoulder,"z"],["rightShoulder","Правое плечо",rig.arms[1].shoulder,"z"],
  ["leftElbow","Левый локоть",rig.arms[0].elbow,"z"],["rightElbow","Правый локоть",rig.arms[1].elbow,"z"],
  ["leftWristX","Левое запястье · наклон",rig.arms[0].hand,"x"],["leftWristY","Левое запястье · поворот",rig.arms[0].hand,"y"],
  ["rightWristX","Правое запястье · наклон",rig.arms[1].hand,"x"],["rightWristY","Правое запястье · поворот",rig.arms[1].hand,"y"],
  ["leftHip","Левое бедро",rig.legs[0].hip,"x"],["rightHip","Правое бедро",rig.legs[1].hip,"x"],
  ["leftKnee","Левое колено",rig.legs[0].knee,"x"],["rightKnee","Правое колено",rig.legs[1].knee,"x"],
  ["leftFoot","Левая стопа",rig.legs[0].foot,"x"],["rightFoot","Правая стопа",rig.legs[1].foot,"x"]
 ];
 controls.forEach(([id,label,object,axis])=>{const row=document.createElement("label");row.className="avatar-joint-control";row.innerHTML='<span>'+label+'</span><input type="range" min="-90" max="90" value="0" step="1" data-joint="'+id+'"><output>0°</output>';const input=row.querySelector("input"),output=row.querySelector("output");input.addEventListener("input",()=>{pose="manual";poseButtons.querySelectorAll("button").forEach(x=>x.classList.remove("active"));object.rotation[axis]=Number(input.value)*Math.PI/180;output.textContent=input.value+"°";});jointGrid.appendChild(row);});
 jointPanel.querySelector(".avatar-joint-reset").addEventListener("click",()=>{controls.forEach(([id,label,object,axis])=>{object.rotation[axis]=0;const input=jointGrid.querySelector('[data-joint="'+id+'"]');input.value="0";input.parentElement.querySelector("output").textContent="0°";});pose="relaxed";poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.pose==="relaxed"));});
 const fingerPanel=document.createElement("section");fingerPanel.className="avatar-finger-panel";fingerPanel.innerHTML='<div class="avatar-joint-panel-title">Пальцы и фаланги</div><div class="avatar-finger-grid"></div><button type="button" class="avatar-finger-reset">Разогнуть пальцы</button>';host.appendChild(fingerPanel);
 const fingerGrid=fingerPanel.querySelector(".avatar-finger-grid"),fingerControls=[];
 rig.hands.forEach((h,handIndex)=>h.fingers.forEach((f,fingerIndex)=>{const label=(handIndex===0?"Левая":"Правая")+" · "+(["Большой","Указательный","Средний","Безымянный","Мизинец"][fingerIndex]);const row=document.createElement("label");row.className="avatar-joint-control";row.innerHTML='<span>'+label+'</span><input type="range" min="0" max="85" value="0" step="1"><output>0°</output>';const input=row.querySelector("input"),output=row.querySelector("output");input.addEventListener("input",()=>{pose="manual";poseButtons.querySelectorAll("button").forEach(x=>x.classList.remove("active"));const angle=Number(input.value)*Math.PI/180;f.group.rotation.z=(fingerIndex===0?-1:1)*angle*.12;f.joints.forEach((joint,j)=>{joint.rotation.z=(fingerIndex===0?-1:1)*angle*(j===0?.72:.9);});output.textContent=input.value+"°";});fingerGrid.appendChild(row);fingerControls.push({input,output,finger:f});}));
 fingerPanel.querySelector(".avatar-finger-reset").addEventListener("click",()=>fingerControls.forEach(({input,output,finger})=>{input.value="0";output.textContent="0°";finger.group.rotation.set(0,0,0);finger.joints.forEach(j=>j.rotation.set(0,0,0));}));
 canvas.addEventListener("pointerdown",e=>{dragging=true;lastX=e.clientX;canvas.setPointerCapture(e.pointerId);});canvas.addEventListener("pointermove",e=>{if(dragging){rig.root.rotation.y+=(e.clientX-lastX)*.012;lastX=e.clientX;}});canvas.addEventListener("pointerup",()=>dragging=false);canvas.addEventListener("pointercancel",()=>dragging=false);
 const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};const ro=new ResizeObserver(resize);ro.observe(host);resize();
 let active=true,frame=0,lastTime=0,jumpStarted=0;const smooth=(a,b,t)=>a+(b-a)*Math.min(1,t);const draw=now=>{if(!active)return;frame=requestAnimationFrame(draw);const time=now*.001,dt=lastTime?Math.min(.05,(now-lastTime)*.001):.016;lastTime=now;
  const manual=pose==="manual",gait=pose==="walk"||pose==="run",speed=pose==="run"?10:pose==="walk"?5:0,phase=time*speed,step=gait?Math.sin(phase):0;
  if(pose==="jump"&&!jumpStarted)jumpStarted=now;
  if(pose!=="jump")jumpStarted=0;
  const jumpT=jumpStarted?Math.min(1,(now-jumpStarted)/950):0,jumpY=jumpStarted?Math.sin(jumpT*Math.PI)*.72:0;
  const armTarget=pose==="t"?Math.PI/2:pose==="hands"?Math.PI*.88:0;
  const motion=pose==="motion"&&seatedPose?.ready?seatedPose.joints:null;
  const point=(name)=>motion?.[name];
  const angleDown=(a,b)=>Math.atan2(-(b.x-a.x),-(b.y-a.y));
  if(!manual)rig.arms.forEach(a=>{
   const left=a.side===-1,pS=point(left?"leftShoulder":"rightShoulder"),pE=point(left?"leftElbow":"rightElbow"),pW=point(left?"leftWrist":"rightWrist");
   const target=motion&&pS&&pE?angleDown(pS,pE):gait?0:pose==="relaxed"||pose==="jump"||pose==="motion"?0:armTarget*a.side;
   a.shoulder.rotation.z=smooth(a.shoulder.rotation.z,target,.12);
   a.shoulder.rotation.x=smooth(a.shoulder.rotation.x,motion&&pS&&pE?Math.atan2(pE.z-pS.z,Math.max(.001,Math.hypot(pE.x-pS.x,pE.y-pS.y))):gait?-step*.42*a.side:pose==="jump"?-.18:0,.18);
   const elbowTarget=motion&&pS&&pE&&pW?angleDown(pE,pW)-angleDown(pS,pE):pose==="hands"?-.12:0;
   a.elbow.rotation.z=smooth(a.elbow.rotation.z,elbowTarget,.12);
   if(motion&&pE&&pW)a.hand.rotation.x=smooth(a.hand.rotation.x,Math.atan2(pW.z-pE.z,Math.max(.001,Math.hypot(pW.x-pE.x,pW.y-pE.y))),.12);
  });
  if(!manual)rig.legs.forEach(l=>{const seated=pose==="seated";const swing=gait?step*.48*l.side:pose==="jump"?-.22:seated?-1.12:0;l.hip.rotation.x=smooth(l.hip.rotation.x,swing,.2);l.knee.rotation.x=smooth(l.knee.rotation.x,gait?Math.max(0,step*l.side)*.62:pose==="jump"?.48:seated?1.22:0,.2);l.foot.rotation.x=smooth(l.foot.rotation.x,gait?-swing*.35:pose==="jump"?-.2:seated?-.12:0,.2);});
  rig.root.position.y=smooth(rig.root.position.y,jumpY,.22);if(!manual){
   const ls=point("leftShoulder"),rs=point("rightShoulder"),head=point("head");
   const roll=motion&&ls&&rs?Math.atan2(rs.y-ls.y,Math.max(.001,rs.x-ls.x)):0;
   const depth=motion&&ls&&rs?Math.atan2(rs.z-ls.z,Math.max(.001,Math.hypot(rs.x-ls.x,rs.y-ls.y))):pose==="seated"?-.07:0;
   rig.torso.rotation.z=smooth(rig.torso.rotation.z,roll,.12);
   rig.torso.rotation.x=smooth(rig.torso.rotation.x,depth,.12);
   if(motion&&head){rig.head.rotation.y=smooth(rig.head.rotation.y,head.x*.35,.12);rig.head.rotation.x=smooth(rig.head.rotation.x,head.z*.35,.12);}
   else rig.head.rotation.y=Math.sin(time*.45)*.035;
  }rig.torso.position.y=1.72+Math.sin(time*1.7)*.012+(gait?Math.abs(step)*.025:0);
  if(jumpStarted&&jumpT>=1){pose="relaxed";poseButtons.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x.dataset.pose==="relaxed"));jumpStarted=0;}
  if(!dragging&& !gait)rig.root.rotation.y+=.0012;renderer.render(scene,camera);};draw(performance.now());canvas.dataset.ready="1";canvas.hidden=false;
 const fallback=host.querySelector(".editor-avatar");if(fallback)fallback.hidden=true;canvas.setAttribute("aria-label","Объёмный деревянный манекен. Перетаскивай для поворота. Используй кнопки поз.");
 }catch(e){console.warn("3D mannequin preview unavailable",e);}
}
async function start(){if(!await loadThree())return;document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount);const observer=new MutationObserver(()=>document.querySelectorAll("canvas.avatar-3d-canvas").forEach(mount));observer.observe(document.body,{childList:true,subtree:true});}
if(typeof document!=="undefined"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();}
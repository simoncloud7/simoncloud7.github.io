import * as THREE from 'three';
import {solarGeometry,solarMomentDelta,solarClock,sunriseWindow,sunsetWindow,PLANET_NORTH} from './daylight.mjs?v=103cb6e96b50';
import {surfaceLookAngles} from './surface-observer.mjs?v=103cb6e96b50';
const $=s=>document.querySelector(s),NORTH=new THREE.Vector3(...PLANET_NORTH),SUN_DAY=new THREE.Color(0xffecc0),SUN_DAWN=new THREE.Color(0xffad5f);
// Aim at the local sky arc while retaining the observer's chosen field of view.
// The camera stays fixed on the mountain/ground while the planet turns.
export function solarEventFraming(pose,sun,axis,plan){
 const middle=sun.clone().applyAxisAngle(axis,-(plan.start+plan.end)/2),angles=surfaceLookAngles(pose.localVertical.toArray(),middle.toArray(),axis.toArray());
 angles.elevation=Math.min(85,angles.elevation+4);
 return angles;
}
// Approximate atmospheric fill near the surface, not a second star. Evaluate
// each fragment's location so the night hemisphere and distant satellites stay dark.
export function installDaylightFill(scene,uniforms){
 const materials=new Set();scene.traverse(n=>{for(const m of Array.isArray(n.material)?n.material:[n.material])if(m&&(m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial||m.isMeshToonMaterial))materials.add(m)});
 for(const m of materials){
  const previous=m.onBeforeCompile,previousKey=m.customProgramCacheKey();
  m.onBeforeCompile=function(shader,renderer){
   previous.call(this,shader,renderer);Object.assign(shader.uniforms,uniforms);
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uDaylightFill;uniform vec3 uDaylightSun;uniform vec3 uDaylightCenter;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',`#include <lights_fragment_begin>
    vec3 skyView=geometryPosition;
    vec3 skyPosition=cameraPosition+vec3(dot(viewMatrix[0].xyz,skyView),dot(viewMatrix[1].xyz,skyView),dot(viewMatrix[2].xyz,skyView))-uDaylightCenter;
    vec3 skyUp=normalize(skyPosition);
    float skyDay=smoothstep(-.10,.30,dot(skyUp,uDaylightSun));
    float skyTwilight=smoothstep(-.31,-.035,dot(skyUp,uDaylightSun))*(1.-skyDay);
    float skyAtmosphere=1.-smoothstep(26.,32.,length(skyPosition));
    float skyFacing=.32+.68*max(0.,dot(inverseTransformDirection(geometryNormal,viewMatrix),skyUp));
    irradiance+=(vec3(1.55,1.85,2.25)*skyDay+vec3(.50,.62,.80)*skyTwilight)*uDaylightFill*skyAtmosphere*skyFacing;
   `);
  };m.customProgramCacheKey=()=>previousKey+'|surface-daylight-fill-2';m.needsUpdate=true;
 }
 return materials.size;
}
export class DaylightScene{
 constructor({scene,globe,sun,stars,observer,camera,onPlay=()=>{}}){
  Object.assign(this,{scene,globe,sun,stars,observer,camera,onPlay});this.lastReport=-Infinity;this.solarEvent=null;this.eventMessage='';
  this.fillUniforms={uDaylightFill:{value:0},uDaylightSun:{value:sun.position.clone().normalize()},uDaylightCenter:{value:new THREE.Vector3()}};
  this.fillMaterialCount=installDaylightFill(scene,this.fillUniforms);
  this.sunDisc=new THREE.Mesh(new THREE.SphereGeometry(.9,24,16),new THREE.MeshBasicMaterial({color:0xffecc0,toneMapped:false}));this.sunDisc.name='distant-stellar-disc';this.sunDisc.userData.hideFromSatelliteFeed=true;this.sunDisc.visible=false;scene.add(this.sunDisc);
  this.sunHalo=new THREE.Mesh(new THREE.PlaneGeometry(8.6,8.6),new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,blending:THREE.AdditiveBlending,toneMapped:false,uniforms:{tint:{value:SUN_DAWN.clone()}},vertexShader:'varying vec2 diskUv;void main(){diskUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`
   varying vec2 diskUv;uniform vec3 tint;void main(){float r=length(diskUv-.5)*2.;if(r>1.)discard;float core=1.-smoothstep(.13,.23,r);float alpha=pow(max(0.,1.-r),4.)*.32+core*.30;gl_FragColor=vec4(mix(tint,vec3(1.),core),alpha);
   #include <colorspace_fragment>
   }
  `}));this.sunHalo.name='stellar-atmospheric-glare';this.sunHalo.userData.hideFromSatelliteFeed=true;this.sunHalo.visible=false;scene.add(this.sunHalo);
  this.sky=new THREE.Mesh(new THREE.SphereGeometry(400,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,depthTest:false,uniforms:{up:{value:new THREE.Vector3(0,1,0)},sun:{value:new THREE.Vector3(1,0,0)},horizonAngle:{value:0}},vertexShader:'varying vec3 direction;void main(){direction=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`
   varying vec3 direction;uniform vec3 up;uniform vec3 sun;uniform float horizonAngle;
   void main(){vec3 d=normalize(direction);float h=sin(asin(clamp(dot(d,up),-1.,1.))-horizonAngle),alt=sin(asin(clamp(dot(sun,up),-1.,1.))-horizonAngle);float day=smoothstep(-.14,.09,alt);float horizon=pow(1.-max(0.,h),4.);vec3 night=mix(vec3(.0006,.0012,.004),vec3(.003,.006,.015),horizon);vec3 blue=mix(vec3(.11,.39,.83),vec3(.62,.82,.96),horizon);vec3 color=mix(night,blue,day);float dusk=(1.-smoothstep(.03,.30,abs(alt)))*smoothstep(-.32,-.02,alt);float toward=pow(max(0.,dot(d,sun)),5.);color=mix(color,vec3(.93,.36,.15),dusk*horizon*(.15+.70*toward));gl_FragColor=vec4(color,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   }
  `}));this.sky.name='surface-day-night-sky';this.sky.renderOrder=-1000;this.sky.frustumCulled=false;this.sky.userData.hideFromSatelliteFeed=true;this.sky.visible=false;scene.add(this.sky);
  for(const moment of ['sunrise','noon','sunset','midnight'])$('#sky-'+moment).onclick=()=>['sunrise','sunset'].includes(moment)?this.playSolarEvent(moment):this.showMoment(moment);
  $('#sky-event-stop').onclick=()=>this.stopSolarEvent();
  $('#sky-event-sea').onclick=()=>{observer.selectSite('ocean');this.playSolarEvent(this.lastEventKind||'sunrise')};
  $('#sky-sun-view').onclick=()=>{this.stopSolarEvent();observer.aimAtSun()};
  this.diagramRoots=[];scene.traverse(n=>{if(n.userData.sensorOverlay)this.diagramRoots.push(n)});
 }
 get natural(){return $('#lighting-mode').value==='natural'}
 clearSkyDiagrams(){
  if(!this.sky.visible)return ()=>{};const roots=this.diagramRoots,saved=roots.map(n=>n.visible);for(const n of roots)n.visible=false;return ()=>{roots.forEach((n,i)=>n.visible=saved[i])};
 }
 spinAxis(){return NORTH.clone().applyQuaternion(this.globe.getWorldQuaternion(new THREE.Quaternion())).normalize()}
 showMoment(moment){
  this.stopSolarEvent?.();
  if(!this.natural||!this.observer.enabled||!this.observer.anchor||this.observer.followSubpoint)return false;
  const n=this.observer.anchor.clone().normalize().applyQuaternion(this.globe.getWorldQuaternion(new THREE.Quaternion())),delta=solarMomentDelta(n.toArray(),this.sun.position.toArray(),this.spinAxis().toArray(),moment,this.observer.currentPose?.geometry.horizonElevation||0);if(delta===null)return false;
  this.globe.rotateY(delta);this.observer.lastSightTime=-1;this.lastReport=-Infinity;return true;
 }
 stopSolarEvent(){this.solarEvent=null;this.eventMessage='';$('#sky-event-stop').hidden=true;$('#sky-event-sea').hidden=true;this.lastReport=-Infinity}
 solarEventValid(){
  const p=this.solarEvent,o=this.observer;return p&&this.natural&&o.enabled&&o.viewActive&&!o.followSubpoint&&!o.autoTracking&&o.siteKey===p.site&&o.anchor?.distanceToSquared(p.anchor)<1e-10&&['azimuth','elevation-angle','fov'].every(id=>Number($('#tidal-observer-'+id).value)===p.framing[id]);
 }
 playSunrise(){return this.playSolarEvent('sunrise')}
 playSunset(){return this.playSolarEvent('sunset')}
 playSolarEvent(kind){
  this.stopSolarEvent();this.lastEventKind=kind;const label=kind==='sunset'?'日落':'日出';if(!this.natural||!this.observer.enabled||!this.observer.anchor||this.observer.followSubpoint)return false;
  this.scene.updateMatrixWorld(true);const o=this.observer,pose=o.pose(),axis=this.spinAxis(),sun=this.sun.position.clone().normalize(),ray=new THREE.Raycaster(pose.position,new THREE.Vector3(),.03,160);let rays=0;
  const plan=(kind==='sunset'?sunsetWindow:sunriseWindow)({normal:pose.localVertical.toArray(),sunDirection:sun.toArray(),spinAxis:axis.toArray(),horizonElevation:pose.geometry.horizonElevation,clearAt:angle=>{rays++;ray.ray.direction.copy(sun).applyAxisAngle(axis,-angle);return !o.hitSurface(ray)}});
  if(!plan){this.eventMessage='此地點沒有可見的'+label+'，可能受地形遮蔽或處於極晝／極夜。';this.messageSite=o.siteKey;$('#sky-event-sea').textContent='換到海面看'+label;$('#sky-event-sea').hidden=false;return false}
  const framing=solarEventFraming(pose,sun,axis,plan);
  this.globe.rotateY(plan.start);o.lastSightTime=-1;o.aimAtSky(framing.azimuth,framing.elevation);
  this.solarEvent={...plan,kind,time:0,applied:plan.start,site:o.siteKey,anchor:o.anchor.clone(),framing:Object.fromEntries(['azimuth','elevation-angle','fov'].map(id=>[id,Number($('#tidal-observer-'+id).value)])),rays};$('#sky-event-stop').textContent='停止'+label+'觀賞';$('#sky-event-stop').hidden=false;this.onPlay();return true;
 }
 advance(seconds){
  if(!this.solarEvent)return false;if(!this.solarEventValid()){this.stopSolarEvent();return false}
  const p=this.solarEvent;p.time=Math.min(p.duration,p.time+Math.max(0,seconds));const angle=p.start+(p.end-p.start)*p.time/p.duration;this.globe.rotateY(angle-p.applied);p.applied=angle;
  if(p.time>=p.duration)this.stopSolarEvent();return true;
 }
 update(elapsed,groundActive,guideActive=false){
  const sun=this.sun.position.clone().normalize(),pose=this.observer.currentPose,natural=this.natural,ground=natural&&groundActive&&!!pose;
  if(this.solarEvent&&(!ground||!this.solarEventValid()))this.stopSolarEvent();
  if(this.eventMessage&&(!ground||this.messageSite!==this.observer.siteKey))this.stopSolarEvent();
  this.fillUniforms.uDaylightFill.value=natural?1:0;this.fillUniforms.uDaylightSun.value.copy(sun);this.globe.getWorldPosition(this.fillUniforms.uDaylightCenter.value);
  this.sunDisc.visible=natural&&(ground||!guideActive);this.sunDisc.position.copy(this.camera.position).addScaledVector(sun,120);this.sky.visible=ground;
  let state=null;if(pose)state=solarGeometry(pose.localVertical.toArray(),sun.toArray(),this.spinAxis().toArray(),pose.geometry.horizonElevation);
  const sunColorMix=ground?THREE.MathUtils.smoothstep(state.heightAboveHorizon,0,10):1;this.sunDisc.material.color.copy(ground?SUN_DAWN:SUN_DAY);if(ground)this.sunDisc.material.color.lerp(SUN_DAY,sunColorMix);this.sunDisc.material.color.multiplyScalar(1.6);
  this.sunHalo.visible=ground;this.sunHalo.position.copy(this.camera.position).addScaledVector(sun,119);this.sunHalo.quaternion.copy(this.camera.quaternion);this.sunHalo.material.uniforms.tint.value.copy(SUN_DAWN).lerp(SUN_DAY,sunColorMix*.6);
  if(ground){this.sky.position.copy(this.camera.position);this.sky.material.uniforms.up.value.copy(pose.localVertical);this.sky.material.uniforms.sun.value.copy(sun);this.sky.material.uniforms.horizonAngle.value=state.horizonElevation*Math.PI/180;this.stars.material.opacity=1-THREE.MathUtils.smoothstep(state.heightAboveHorizon,-16,-2)}else this.stars.material.opacity=.65;
  const reportKey=[this.observer.siteKey,this.observer.enabled,this.observer.followSubpoint,state?.elevation.toFixed(5),state?.hours?.toFixed(5)].join(':');
  if(elapsed-this.lastReport<.2&&this.lastMode===natural&&this.lastGround===ground&&(elapsed!==this.lastReport||reportKey===this.lastReportKey))return;this.lastReport=elapsed;this.lastMode=natural;this.lastGround=ground;this.lastReportKey=reportKey;
  const ready=natural&&this.observer.enabled&&!!pose,fixed=ready&&!this.observer.followSubpoint;
  $('#sky-event-sea').hidden=!fixed||!this.eventMessage||this.observer.siteKey==='ocean';
  $('#ground-sky-status').textContent=!natural?'在場景設定選擇「自然晝夜」，可觀看當地天空。':!pose?'選擇觀測地點後，可觀看當地日照與衛星位置。':state.period+' · 當地日照時刻 '+solarClock(state.hours)+' · 恆星仰角 '+state.elevation.toFixed(1)+'°';
  $('#ground-sky-hint').textContent=this.solarEvent?(this.solarEvent.kind==='sunset'?'日落':'日出')+'觀賞 · '+Math.floor(this.solarEvent.time)+' / 24 秒。暫停宇宙可停格；調整視角或切換地點會結束觀賞。':this.eventMessage|| (this.observer.followSubpoint?'目前視點跟隨衛星移動；先取消「自動保持在衛星正下方」，才能比較同一地點的晝夜。':'「看日出／日落」會自動朝向天際線播放；也可選海面觀景點，觀看開闊海平線。');
  for(const moment of ['sunrise','noon','sunset','midnight'])$('#sky-'+moment).disabled=!fixed||solarMomentDelta(pose.localVertical.toArray(),sun.toArray(),this.spinAxis().toArray(),moment,state.horizonElevation)===null;
  $('#sky-sun-view').disabled=!ready||state.heightAboveHorizon<-1e-6;
  document.body.dataset.daylight=JSON.stringify({mode:$('#lighting-mode').value,groundSky:ground,sunDirection:sun.toArray(),spinAxis:this.spinAxis().toArray(),site:this.observer.siteKey||null,followSubpoint:this.observer.followSubpoint,solar:state,starOpacity:this.stars.material.opacity,surfaceSkyFill:natural,solarEvent:this.solarEvent?{kind:this.solarEvent.kind,time:this.solarEvent.time,duration:this.solarEvent.duration,rayTests:this.solarEvent.rays,emergence:this.solarEvent.emergence,start:this.solarEvent.start,applied:this.solarEvent.applied}:null,eventMessage:this.eventMessage,model:'parallel stellar light; local solar geometry; illustrative atmospheric fill, sky and display periods; no eclipse solver'});
 }
}

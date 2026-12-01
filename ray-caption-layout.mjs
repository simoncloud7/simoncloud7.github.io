// Caption placement uses screen pixels, so its clearance survives zoom and pan.
export function segmentCrossesRect(a,b,rect,padding=0){
 const lo=[rect.x-padding,rect.y-padding],hi=[rect.x+rect.width+padding,rect.y+rect.height+padding];let enter=0,leave=1;
 for(let axis=0;axis<2;axis++){
  const delta=b[axis]-a[axis];
  if(Math.abs(delta)<1e-12){if(a[axis]<lo[axis]||a[axis]>hi[axis])return false;continue}
  let t0=(lo[axis]-a[axis])/delta,t1=(hi[axis]-a[axis])/delta;if(t0>t1)[t0,t1]=[t1,t0];enter=Math.max(enter,t0);leave=Math.min(leave,t1);if(enter>leave)return false;
 }
 return true;
}

// Clip in homogeneous coordinates before projecting. This also handles a path
// entering the view from behind the camera without inventing a screen chord.
export function clipRaySegment(a,b,width,height){
 let enter=0,leave=1;
 for(const [axis,sign] of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]){
  const p=a[3]+sign*a[axis],q=b[3]+sign*b[axis];if(p<0&&q<0)return null;if(p>=0&&q>=0)continue;
  const t=p/(p-q);if(p<0)enter=Math.max(enter,t);else leave=Math.min(leave,t);if(enter>leave)return null;
 }
 const project=t=>{const p=a.map((v,i)=>v+(b[i]-v)*t);return [(p[0]/p[3]+1)*width/2,(1-p[1]/p[3])*height/2]};
 return [project(enter),project(leave)];
}

export function rayCaptionPlacement({anchor,segments,width,height,previous=null,labelWidth=170,labelHeight=63.75,markerRadius=0,padding=12}){
 const margin=8,w=labelWidth,h=labelHeight;if(width<w+margin*2||height<h+margin*2)return null;
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),candidates=[];
 const add=(side,x,y)=>candidates.push({side,x:clamp(x,margin,width-margin-w),y:clamp(y,margin,height-margin-h),width:w,height:h});
 for(const extra of [0,24,64,112]){
  const gap=18+markerRadius+extra,x=anchor[0],y=anchor[1];
  add('below-'+extra,x-w/2,y+gap);add('right-'+extra,x+gap,y-h/2);add('left-'+extra,x-gap-w,y-h/2);add('above-'+extra,x-w/2,y-gap-h);
  add('below-right-'+extra,x+gap,y+gap);add('below-left-'+extra,x-gap-w,y+gap);add('above-right-'+extra,x+gap,y-gap-h);add('above-left-'+extra,x-gap-w,y-gap-h);
 }
 add('edge-bottom',anchor[0]-w/2,height-margin-h);add('edge-top',anchor[0]-w/2,margin);add('edge-left',margin,anchor[1]-h/2);add('edge-right',width-margin-w,anchor[1]-h/2);
 const clear=rect=>!segmentCrossesRect(anchor,anchor,rect,markerRadius+8)&&!segments.some(([a,b])=>segmentCrossesRect(a,b,rect,padding));
 // Keep the same side while it remains clear; do not chase the moving photon.
 const retained=candidates.find(c=>c.side===previous?.side);if(retained&&clear(retained))return retained;
 return candidates.find(clear)||null;
}

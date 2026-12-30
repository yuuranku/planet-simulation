import * as THREE from 'three';

// The cloud shell rotates independently; its ground shadow uses the same phase.
export const cloudShadowGLSL=`
uniform sampler2D atlasCloudCover;
uniform float atlasCloudPhase;uniform float atlasCloudOpacity;uniform float atlasCloudReady;
vec2 atlasCloudDensityUv(vec2 uv){
  // Keep longitude continuous so RepeatWrapping preserves mip derivatives.
  return vec2(uv.x-atlasCloudPhase/6.283185307179586,clamp(uv.y,0.0,1.0));
}
float atlasCloudDensity(vec2 uv){
  return texture2D(atlasCloudCover,atlasCloudDensityUv(uv)).r*atlasCloudReady;
}
float atlasCloudTransmission(vec2 uv){
  return mix(1.0,exp(-atlasCloudDensity(uv)*2.8),atlasCloudOpacity);
}`;

export function createCloudCover({gridDigest,anisotropy,maxTextureSize}){
  const maxDim=Number.isInteger(maxTextureSize)&&maxTextureSize>=256?maxTextureSize:4096;
  const texture=new THREE.DataTexture(new Uint8Array(1),1,1,THREE.RedFormat);
  texture.colorSpace=THREE.NoColorSpace;texture.wrapS=THREE.RepeatWrapping;
  texture.wrapT=THREE.ClampToEdgeWrapping;texture.unpackAlignment=1;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;texture.anisotropy=anisotropy;texture.needsUpdate=true;
  const controller=new AbortController();
  let disposed=false,loaded=false,pending=true,loadError=null,decodeMilliseconds=0,actualWidth=0,actualHeight=0,encodedBytes=0;
  function decodeBitmapToTexture(bitmap,started){
    let targetW=bitmap.width,targetH=bitmap.height;
    if(targetW>maxDim||targetH>maxDim){
      const ratio=Math.min(maxDim/targetW,maxDim/targetH);
      targetW=Math.max(4,Math.floor(targetW*ratio));
      targetH=Math.max(2,Math.floor(targetH*ratio));
    }
    let canvas=null,context=null;
    if(typeof OffscreenCanvas==='function'){
      try{canvas=new OffscreenCanvas(targetW,targetH);context=canvas.getContext('2d',{willReadFrequently:true});}catch{canvas=null;context=null;}
    }
    if(!context&&typeof document!=='undefined'){
      canvas=document.createElement('canvas');canvas.width=targetW;canvas.height=targetH;
      context=canvas.getContext('2d',{willReadFrequently:true});
    }
    if(!context)throw new Error('云层画布上下文不可用');
    context.drawImage(bitmap,0,0,targetW,targetH);
    const rgba=context.getImageData(0,0,targetW,targetH).data;
    if(canvas){canvas.width=0;canvas.height=0;}
    const density=new Uint8Array(targetW*targetH);
    for(let index=0;index<density.length;index++)density[index]=rgba[index*4];
    // The ground shadow can upload the empty texture before this fetch
    // finishes. WebGL2 texture storage is immutable: release that GPU
    // allocation before replacing its dimensions, retaining the uniform.
    texture.dispose();
    texture.image={data:density,width:targetW,height:targetH};texture.needsUpdate=true;
    actualWidth=targetW;actualHeight=targetH;
    decodeMilliseconds=performance.now()-started;loaded=true;
  }
  const ready=(async()=>{
    try{
      // 云图独立于世界数据。首帧使用透明占位，解码完成后再刷新云层和地表阴影。
      const response=await fetch('celestial/clouds.jpg',{signal:controller.signal});
      if(!response.ok)throw new Error(`云层图像 HTTP ${response.status}`);
      const blob=await response.blob();
      if(disposed)return;
      encodedBytes=blob.size;
      const started=performance.now();
      const bitmap=await createImageBitmap(blob,{imageOrientation:'flipY',colorSpaceConversion:'none'});
      try{
        if(disposed)return;
        decodeBitmapToTexture(bitmap,started);
      }finally{bitmap.close();}
    }catch(error){if(!disposed&&!controller.signal.aborted)loadError=error.message;}
    finally{pending=false;}
  })();
  return{texture,ready,get loaded(){return loaded&&!disposed;},diagnostics:()=>({loaded,pending,disposed,loadError,
    width:actualWidth,height:actualHeight,channel:'R8-opacity',
    bytes:loaded&&!disposed?actualWidth*actualHeight:0,encodedBytes,
    estimatedMipBytes:loaded&&!disposed?Math.ceil(actualWidth*actualHeight*4/3):0,decodeMilliseconds,
    gridDigest,anisotropy:texture.anisotropy}),
    dispose(){if(disposed)return;disposed=true;controller.abort();texture.dispose();texture.image={data:null,width:0,height:0};}};
}

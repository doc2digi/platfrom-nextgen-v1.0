/** Optimize author uploads locally. Alpha is preserved; SVG and remote image URLs are never accepted. */
export async function prepareLessonImage(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Choose a PNG, JPEG or WebP image smaller than 10 MB.');
 const url=URL.createObjectURL(file);
 try{const img=new Image();await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error('This image could not be opened.'));img.src=url;});if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw new Error('Choose an image smaller than 40 megapixels.');
  let scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
  for(let attempt=0;attempt<8;attempt++){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Image editing is unavailable in this browser.');ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let alpha=false;for(let i=3;i<pixels.length;i+=4)if(pixels[i]<255){alpha=true;break;}
   const png=alpha||file.type==='image/png'?canvas.toDataURL('image/png'):'';const image=png&&(alpha||png.length<=600000)?png:canvas.toDataURL('image/jpeg',.82);if(image.length<=600000)return image;scale*=.75;
  }
  throw new Error('This image is too detailed. Try a smaller image.');
 }finally{URL.revokeObjectURL(url);}
}

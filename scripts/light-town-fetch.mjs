// Downloads the finest PLATEAU tiles in the area, for light-town.py. The URLs and the area are
// src/data/site.ts's: change them together.  node scripts/light-town-fetch.mjs <raw folder>
import fs from 'node:fs'; import path from 'node:path';
const out=process.argv[2]; const P='https://assets.cms.plateau.reearth.io/assets';
const sets={ buildings:`${P}/16/b016d3-42ef-4428-ad99-d229310b39fd/13113_shibuya-ku_pref_2025_citygml_1_op_bldg_3dtiles_13113_shibuya-ku_lod2/tileset.json`,
 bridges:`${P}/37/acee1e-84d2-457d-a6a6-486d52cdb1a1/13113_shibuya-ku_pref_2025_citygml_1_op_brid_3dtiles_lod2/tileset.json` };
const R=Math.PI/180, a=[139.6961,35.6559,139.7049,35.6631].map(x=>x*R);
const hit=r=>r[0]<a[2]&&r[2]>a[0]&&r[1]<a[3]&&r[3]>a[1];
for(const [name,url] of Object.entries(sets)){
  const root=await(await fetch(url)).json(); const leaves=[];
  (function walk(t,m){ if(!hit(t.boundingVolume.region))return; if(t.transform)m=true;
    if(t.content&&!t.children?.length)leaves.push({url:new URL(t.content.uri??t.content.url,url).href,region:t.boundingVolume.region,transform:t.transform,anyTransform:m});
    for(const c of t.children??[])walk(c,m)})(root.root,false);
  for(const [i,l] of leaves.entries()){ l.file=`${i}${path.extname(new URL(l.url).pathname)}`; const f=path.join(out,name,l.file);
    fs.mkdirSync(path.dirname(f),{recursive:true}); if(!fs.existsSync(f)){const r=await fetch(l.url);if(!r.ok)throw new Error(l.url);fs.writeFileSync(f,Buffer.from(await r.arrayBuffer()))}}
  fs.writeFileSync(path.join(out,name,'leaves.json'),JSON.stringify({asset:root.asset,gltfUpAxis:root.asset?.gltfUpAxis,ext:root.extensionsUsed,leaves},null,1));
  console.log(name,leaves.length,'transforms:',leaves.filter(l=>l.anyTransform).length,JSON.stringify(root.asset),root.extensionsUsed);
}

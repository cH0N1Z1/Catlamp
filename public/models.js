import * as THREE from './vendor/three.module.js';

export function disposeModel(root) {
  root.traverse(obj => {
    obj.geometry?.dispose();
    for (const m of [obj.material].flat().filter(Boolean)) {
      for (const value of Object.values(m)) if (value?.isTexture) value.dispose();
      m.dispose();
    }
  });
}

export async function addModel(group, spec, root) {
  try {
    const {GLTFLoader} = await import('./vendor/GLTFLoader.js');
    const manager = new THREE.LoadingManager();
    const path = '/models/'+encodeURIComponent(spec.file);
    manager.setURLModifier(url => {
      if (url===path || /^(blob:|data:)/.test(url)) return url;
      throw Error('请把材质和纹理打包到同一个 GLB');
    });
    const model = (await new GLTFLoader(manager).loadAsync(path)).scene;
    if (!root.parent || group.parent !== root) return disposeModel(model);
    model.traverse(o => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
      if (o.isLight) o.visible=false;
    });
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x,size.y,size.z);
    if (!Number.isFinite(span) || span<=0) throw Error('模型为空');
    const fit = new THREE.Group();
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));
    fit.scale.setScalar(spec.size/span);
    fit.add(model);
    group.add(fit);
    group.userData.loaded = true;
  } catch (error) {
    if (!root.parent) return;
    console.warn(spec.file,error);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(spec.size,0.15,spec.size),
      new THREE.MeshBasicMaterial({color:0xe99974}));
    marker.position.y=0.08;
    group.add(marker);
    window.dispatchEvent(new CustomEvent('model-error',{detail:spec.label+' 加载失败，请检查 GLB 文件'}));
  }
}

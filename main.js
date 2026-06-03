import * as THREE from "three";

// ---------- 常數：iPhone 12 真實比例 ----------
// 實機 146.7 × 71.5 × 7.4 mm；螢幕 1170×2532 (≈9:19.5)
// 用 mm/10 當 three 單位
const W = 6.92;          // 機身寬（比 6.78 略寬，邊框略加粗）
const H = 14.46;         // 機身高（等比）
const T = 0.74;          // 機身厚
const CORNER = 1.09;     // 機身圓角半徑
const BEZEL = 0.05;      // 黑邊框寬度（縮窄，貼近真機極窄邊框）
const SCREEN_CORNER = 1.02;

const FRAME_COLOR = 0x1b1b1f;   // 黑色機身（霧黑鋁框感）
const RAIL_COLOR  = 0x2a2a30;   // 側邊鋁框高光色

// ---------- DOM ----------
const stage   = document.getElementById("stage");
const canvas  = document.getElementById("scene");
const thumb   = document.getElementById("thumb");
const dragHint= document.getElementById("dragHint");

// ---------- Renderer / Scene / Camera ----------
const renderer = new THREE.WebGLRenderer({
  canvas, antialias:true, alpha:true, preserveDrawingBuffer:true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
camera.position.set(0, 0, 46);

// 旋轉用的群組（手機掛在這上面）
const phone = new THREE.Group();
scene.add(phone);

// ---------- 燈光 ----------
scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const key = new THREE.DirectionalLight(0xffffff, 1.15);
key.position.set(-8, 12, 14); scene.add(key);
const fill = new THREE.DirectionalLight(0xbcd0ff, 0.5);
fill.position.set(10, -6, 8); scene.add(fill);
const rim = new THREE.DirectionalLight(0xa78bfa, 0.7);
rim.position.set(6, 8, -12); scene.add(rim);

// 環境反射（讓金屬框有反光），用簡單漸層 env
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = makeEnvScene();
scene.environment = pmrem.fromScene(envScene, 0.04).texture;

function makeEnvScene(){
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 32, 16);
  const cnv = document.createElement("canvas");
  cnv.width = 8; cnv.height = 256;
  const g = cnv.getContext("2d");
  const grad = g.createLinearGradient(0,0,0,256);
  grad.addColorStop(0,"#ffffff");
  grad.addColorStop(0.45,"#c9d2e6");
  grad.addColorStop(0.55,"#6a7088");
  grad.addColorStop(1,"#1a1c24");
  g.fillStyle = grad; g.fillRect(0,0,8,256);
  const tex = new THREE.CanvasTexture(cnv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({map:tex, side:THREE.BackSide});
  s.add(new THREE.Mesh(geo, mat));
  return s;
}

// ---------- 幾何工具：圓角矩形外擠出 ----------
function roundedRectShape(w, h, r){
  const s = new THREE.Shape();
  const x = -w/2, y = -h/2;
  s.moveTo(x+r, y);
  s.lineTo(x+w-r, y);
  s.quadraticCurveTo(x+w, y, x+w, y+r);
  s.lineTo(x+w, y+h-r);
  s.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
  s.lineTo(x+r, y+h);
  s.quadraticCurveTo(x, y+h, x, y+h-r);
  s.lineTo(x, y+r);
  s.quadraticCurveTo(x, y, x+r, y);
  return s;
}

// ---------- 機身（鋁框 + 玻璃背蓋一體擠出）----------
function buildBody(){
  const shape = roundedRectShape(W, H, CORNER);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: T, bevelEnabled:true,
    bevelThickness:0.08, bevelSize:0.07, bevelSegments:3, curveSegments:24,
  });
  geo.center();
  const mat = new THREE.MeshPhysicalMaterial({
    color:FRAME_COLOR, metalness:0.85, roughness:0.35,
    clearcoat:0.6, clearcoatRoughness:0.3,
  });
  return new THREE.Mesh(geo, mat);
}

// ---------- 黑色螢幕底板（截圖未上傳時顯示）----------
function buildScreenBase(){
  const shape = roundedRectShape(W-2*BEZEL, H-2*BEZEL, SCREEN_CORNER);
  const geo = new THREE.ShapeGeometry(shape, 24);
  const mat = new THREE.MeshBasicMaterial({color:0x050507});
  const m = new THREE.Mesh(geo, mat);
  m.position.z = T/2 + 0.05;
  return m;
}

// ---------- 螢幕截圖層（材質貼上去）----------
// 策略：底下永遠有一塊「固定填滿機身內側」的純黑螢幕底板（buildScreenBase），
//       邊框細不細只由 BEZEL 決定、絕不因圖片比例縮水。
//       截圖 mesh 在黑底板上做 contain：依比例置中縮放、多餘處露出黑底，
//       （像真機螢幕的純黑區）—— 零裁切、不撐寬、不影響邊框寬度。
let screenMesh = null;
function buildScreenMesh(texture){
  if(screenMesh){ phone.remove(screenMesh); screenMesh.geometry.dispose(); }
  const img = texture.image;
  const imgAspect = img.width / img.height;

  // 螢幕可用範圍 = 機身內側（固定）
  const maxW = W - 2*BEZEL;
  const maxH = H - 2*BEZEL;
  // 截圖 contain 進這個範圍：較緊的一軸貼滿、另一軸留黑（露出底板）
  let sw = maxW, sh = sw / imgAspect;
  if(sh > maxH){ sh = maxH; sw = sh * imgAspect; }

  const r = Math.min(SCREEN_CORNER, sw*0.14, sh*0.14);
  const shape = roundedRectShape(sw, sh, r);
  const geo = new THREE.ShapeGeometry(shape, 24);
  // 整張圖完整對應到這塊 mesh，不裁切
  fitUVFull(geo, sw, sh);

  const mat = new THREE.MeshBasicMaterial({map:texture, toneMapped:false});
  screenMesh = new THREE.Mesh(geo, mat);
  screenMesh.position.z = T/2 + 0.12;   // 墊在黑底板(0.05)之上、避免 z-fighting
  screenMesh.renderOrder = 1;
  phone.add(screenMesh);
  // 瀏海對齊「固定螢幕底板」的頂緣（不是截圖 mesh，否則窄圖會把島往內擠）
  placeNotch(maxH/2);
}

// 把整張圖完整對應到 mesh（無裁切），重算 0–1 UV
function fitUVFull(geo, sw, sh){
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){
    const x = pos.getX(i), y = pos.getY(i);
    uv[i*2]   = (x + sw/2)/sw;          // 0..1
    uv[i*2+1] = (y + sh/2)/sh;          // 0..1（v=0 在下）
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv,2));
}

// ---------- 動態島（漂浮的黑色膠囊，懸在螢幕頂端下方一點）----------
let notchMesh = null;
let islandH = 0;   // 動態島高度，placeNotch 定位用
function buildNotch(){
  const screenW = W - 2*BEZEL;
  const nw = screenW * 0.34;     // 動態島寬約螢幕寬 0.34
  const nh = nw * 0.27;          // 比瀏海矮、扁長膠囊
  islandH = nh;
  const r  = nh * 0.5;           // 全圓端 → 膠囊
  const shape = roundedRectShape(nw, nh, r);
  const geo = new THREE.ShapeGeometry(shape, 20);
  const mat = new THREE.MeshBasicMaterial({color:0x000000, toneMapped:false});
  notchMesh = new THREE.Mesh(geo, mat);
  notchMesh.position.z = T/2 + 0.14;   // 在截圖層(0.12)之上
  notchMesh.renderOrder = 2;
  return notchMesh;
}
// 動態島懸在「螢幕頂緣往下一小段」處（不貼邊；再往上靠一點）
function placeNotch(screenTopY){
  if(notchMesh) notchMesh.position.y = screenTopY - islandH/2 - (W*0.018);
}

// ---------- 側邊按鈕 ----------
// 真機按鈕：跟中框「同色同材質」，只微微凸起、沿長軸的兩條邊倒圓，
// 靠金屬高光勾出輪廓，而不是用顏色差異。做成膠囊柱貼在側壁。
function buildButtons(){
  const g = new THREE.Group();
  // 與機身同色同材質，read 成「同一塊鋁中框上的按鈕」
  const mat = new THREE.MeshPhysicalMaterial({
    color:0x26262c, metalness:0.92, roughness:0.28,   // 比機身提亮一階，黑側壁上看得見輪廓
    clearcoat:0.65, clearcoatRoughness:0.22,
  });

  // 真機按鈕：薄薄一片貼在中框平面段(flat rail)上、外面是平面、凸出有明確邊界。
  // 截面 = 寬(沿 z 厚度，薄) × 高(凸出方向 x)；只在「外緣」倒小圓角。
  const BTN_Z   = 0.30;        // 沿機身厚度 z 的寬度（薄片）
  const STICK   = 0.10;        // 凸出側壁（加大，讓明暗交界清楚可見）
  const SINK    = 0.10;        // 埋進中框（讓按鈕底座與中框接合）
  const edgeR   = 0.045;       // 外緣小圓角

  // 沿 y 擠出，截面落在 xz 平面：x=凸出方向(STICK+SINK)、z=厚度(BTN_Z)
  const mk = (len, y, side)=>{
    const sec = roundedRectShape(STICK + SINK, BTN_Z, edgeR);
    const geo = new THREE.ExtrudeGeometry(sec, {
      depth: len, bevelEnabled:true,
      bevelThickness:0.025, bevelSize:0.03, bevelSegments:4, curveSegments:10,
    });
    geo.center();
    geo.rotateX(Math.PI/2);   // 擠出方向 z(len) → 轉到 y
    const m = new THREE.Mesh(geo, mat);
    const x0 = side * (W/2 - SINK/2 + STICK/2);
    m.position.set(x0, y, 0);
    g.add(m);
  };

  // 靜音切換鍵：更小更薄的獨立小片（在音量鍵上方）
  const mkMute = (y, side)=>{
    const sec = roundedRectShape(STICK + SINK, BTN_Z*0.7, edgeR);
    const geo = new THREE.ExtrudeGeometry(sec, {
      depth: 0.42, bevelEnabled:true,
      bevelThickness:0.02, bevelSize:0.025, bevelSegments:3, curveSegments:8,
    });
    geo.center(); geo.rotateX(Math.PI/2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(side*(W/2 - SINK/2 + STICK/2), y, 0);
    g.add(m);
  };

  // 右側：電源鍵（明顯較長）
  mk(1.85, 0.35, +1);
  // 左側：靜音切換(上) + 音量＋ + 音量－（兩鍵等長、有明顯間隔）
  mkMute(2.55, -1);
  mk(0.78, 1.45, -1);
  mk(0.78, 0.42, -1);
  return g;
}

// ---------- 組裝 ----------
const screenBase = buildScreenBase();
phone.add(buildBody());
phone.add(screenBase);
const notch = buildNotch();
phone.add(notch);
notch.visible = false; // 沒上傳截圖時先不顯示瀏海

// ---------- 旋轉狀態 ----------
const state = { yaw:0, pitch:0, roll:0, zoom:100 };

function applyState(){
  phone.rotation.set(
    THREE.MathUtils.degToRad(-state.pitch),
    THREE.MathUtils.degToRad(state.yaw),
    THREE.MathUtils.degToRad(state.roll)
  );
  const z = 46 / (state.zoom/100);
  camera.position.z = z;
}

// ---------- UI 綁定 ----------
const sliders = {
  yaw:["yaw","vYaw","°"],
  pitch:["pitch","vPitch","°"],
  roll:["roll","vRoll","°"],
  zoom:["zoom","vZoom","%"],
};
for(const key in sliders){
  const [id,vid,suffix]=sliders[key];
  const el = document.getElementById(id);
  const lab= document.getElementById(vid);
  el.addEventListener("input",()=>{
    state[key]=+el.value;
    lab.textContent = el.value + suffix;
    applyState();
  });
}

function setState(o){
  Object.assign(state,o);
  for(const key in sliders){
    const [id,vid,suffix]=sliders[key];
    document.getElementById(id).value = state[key];
    document.getElementById(vid).textContent = state[key]+suffix;
  }
  applyState();
}

const PRESETS = {
  front:{yaw:0,pitch:0,roll:0,zoom:100},
  left :{yaw:-32,pitch:8,roll:-4,zoom:96},
  right:{yaw:32,pitch:8,roll:4,zoom:96},
  hero :{yaw:-20,pitch:14,roll:-8,zoom:104},
  reset:{yaw:0,pitch:0,roll:0,zoom:100},
};
document.querySelectorAll(".presets button").forEach(b=>{
  b.addEventListener("click",()=>setState(PRESETS[b.dataset.preset]));
});

// ---------- 拖曳旋轉 ----------
let dragging=false, lx=0, ly=0;
canvas.addEventListener("pointerdown",e=>{dragging=true;lx=e.clientX;ly=e.clientY;dragHint.style.opacity=0;});
window.addEventListener("pointerup",()=>dragging=false);
window.addEventListener("pointermove",e=>{
  if(!dragging)return;
  const dx=e.clientX-lx, dy=e.clientY-ly; lx=e.clientX; ly=e.clientY;
  setState({
    yaw: Math.round(clamp(state.yaw + dx*0.4, -60, 60)),
    pitch: Math.round(clamp(state.pitch - dy*0.4, -45, 45)),
  });
});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// ---------- 上傳截圖 ----------
document.getElementById("upload").addEventListener("change",e=>{
  const file = e.target.files[0]; if(!file) return;
  const url = URL.createObjectURL(file);
  const loader = new THREE.TextureLoader();
  loader.load(url,(tex)=>{
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    buildScreenMesh(tex);
    notch.visible = true;
    screenBase.visible = true;
    // 縮圖
    thumb.innerHTML = `<img src="${url}" alt="preview" />`;
  });
});

// ---------- 下載透明 PNG ----------
document.getElementById("download").addEventListener("click",()=>{
  const scale = +document.getElementById("scale").value;
  const wantShadow = document.getElementById("shadow").checked;
  exportPNG(scale, wantShadow);
});

function exportPNG(scale, wantShadow){
  // 用「主 renderer」本身渲染匯出，而不是另開一個離屏 renderer。
  // 原因：scene.environment 的 PMREM 反射貼圖是綁在主 renderer 的 GPU context，
  //       換 renderer 會讀不到 → 金屬框失去環境反射變死黑。
  //       做法：暫時把主 renderer resize 成正方形大畫布，渲染後抓像素，再還原。
  const size = 1200 * scale;

  // 保存目前畫面狀態
  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevPR = renderer.getPixelRatio();
  const prevAspect = camera.aspect;

  // 切到正方形匯出尺寸（pixelRatio=1，size 直接就是輸出像素）
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  camera.aspect = 1;
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);

  // 把渲染結果拷貝到獨立 canvas（接著要還原主畫布，避免被覆蓋）
  const shot = document.createElement("canvas");
  shot.width = size; shot.height = size;
  shot.getContext("2d").drawImage(renderer.domElement, 0, 0);

  // 還原畫面 renderer / camera，並重繪一次回到原本預覽
  renderer.setPixelRatio(prevPR);
  renderer.setSize(prevSize.x, prevSize.y, false);
  camera.aspect = prevAspect;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  let outCanvas = wantShadow ? composeShadow(shot) : shot;

  outCanvas.toBlob ?
    outCanvas.toBlob(b=>triggerDownload(b),"image/png") :
    triggerDownloadDataURL(outCanvas.toDataURL("image/png"));
}

// 在透明背景上，依手機剪影合成一層柔和投影
function composeShadow(srcCanvas){
  const s = srcCanvas.width;
  const out = document.createElement("canvas");
  out.width = s; out.height = s;
  const ctx = out.getContext("2d");

  // 1) 用手機畫面當剪影，做模糊位移的暗影
  const shadow = document.createElement("canvas");
  shadow.width = s; shadow.height = s;
  const sx = shadow.getContext("2d");
  sx.filter = "blur(" + Math.round(s*0.022) + "px)";
  sx.globalAlpha = 0.45;
  sx.drawImage(srcCanvas, 0, s*0.045); // 往下偏移
  // 把剪影壓成深色
  sx.globalCompositeOperation = "source-in";
  sx.globalAlpha = 1;
  sx.fillStyle = "rgba(10,6,30,0.55)";
  sx.fillRect(0,0,s,s);

  ctx.drawImage(shadow,0,0);
  // 2) 疊上原本手機
  ctx.drawImage(srcCanvas,0,0);
  return out;
}

function triggerDownload(blob){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=`iphone12-mockup-${Date.now()}.png`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function triggerDownloadDataURL(url){
  const a=document.createElement("a");
  a.href=url; a.download=`iphone12-mockup-${Date.now()}.png`; a.click();
}

// ---------- resize / render loop ----------
function resize(){
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w,h,false);
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize",resize);
resize();
setState(PRESETS.front);

function loop(){
  renderer.render(scene,camera);
  requestAnimationFrame(loop);
}
loop();

'use strict';

const canvas = document.querySelector('#panorama');
const viewport = document.querySelector('#viewport');
const hotspots = document.querySelector('#hotspots');
const status = document.querySelector('#status');
const sceneName = document.querySelector('#scene-name');
const sceneNav = document.querySelector('#scenes');
const savePhoto = document.querySelector('#save-photo');
const fullscreen = document.querySelector('#fullscreen');
const tour = document.querySelector('#tour');
const sceneById = new Map(scenes.map(scene => [scene.id, scene]));
const readableName = scene => scene.name[0] + scene.name.slice(1).toLocaleLowerCase('pt-BR');
const clamp = (number, minimum, maximum) => Math.max(minimum, Math.min(maximum, number));

const widestFov = 90;

let activeScene;
let requestedScene;
let loading = false;
let renderPending = false;
let hotspotButtons = [];
let yaw = 0;
let pitch = 0;
let fov = widestFov;
let drag;
let renderer;

function createRenderer() {
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false});
  if (!gl) throw new Error('WebGL indisponível');

  function shader(type, source) {
    const compiled = gl.createShader(type);
    gl.shaderSource(compiled, source);
    gl.compileShader(compiled);
    if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(compiled));
    }
    return compiled;
  }

  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec2 point;
    varying vec2 screenPoint;
    void main() {
      screenPoint = point;
      gl_Position = vec4(point, 0.0, 1.0);
    }
  `));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision highp float;
    varying vec2 screenPoint;
    uniform sampler2D image;
    uniform vec3 forward, right, up;
    uniform vec2 spread;
    const float PI = 3.141592653589793;
    void main() {
      vec3 ray = normalize(forward + right * screenPoint.x * spread.x
                                   + up * screenPoint.y * spread.y);
      float longitude = atan(ray.z, ray.x);
      float latitude = asin(clamp(ray.y, -1.0, 1.0));
      vec2 uv = vec2(fract(longitude / (2.0 * PI) + 0.5), 0.5 - latitude / PI);
      gl_FragColor = texture2D(image, uv);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, 'point');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const forwardLocation = gl.getUniformLocation(program, 'forward');
  const rightLocation = gl.getUniformLocation(program, 'right');
  const upLocation = gl.getUniformLocation(program, 'up');
  const spreadLocation = gl.getUniformLocation(program, 'spread');

  return {
    load(image) {
      // The upper half is the full equirectangular view used on a flat screen.
      const eye = document.createElement('canvas');
      eye.width = Math.min(image.naturalWidth, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      eye.height = eye.width / 2;
      eye.getContext('2d').drawImage(
        image, 0, 0, image.naturalWidth, image.naturalHeight / 2, 0, 0, eye.width, eye.height
      );
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, eye);
      eye.width = 1;
      eye.height = 1;
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Textura indisponível');
    },
    draw(camera) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform3fv(forwardLocation, camera.forward);
      gl.uniform3fv(rightLocation, camera.right);
      gl.uniform3fv(upLocation, camera.up);
      gl.uniform2f(spreadLocation, camera.horizontal, camera.vertical);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
}

function cameraFor(width, height) {
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch);
  const cosPitch = Math.cos(pitch);
  const spread = Math.tan(fov * Math.PI / 360);
  return {
    forward: [sinYaw * cosPitch, sinPitch, -cosYaw * cosPitch],
    right: [cosYaw, 0, sinYaw],
    up: [-sinYaw * sinPitch, cosPitch, cosYaw * sinPitch],
    horizontal: spread * Math.max(1, width / height),
    vertical: spread * Math.max(1, height / width)
  };
}

function render() {
  renderPending = false;
  if (!renderer || !activeScene) return;
  const {clientWidth: width, clientHeight: height} = viewport;
  if (!width || !height) return;
  const density = Math.min(window.devicePixelRatio || 1, 1.75);
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  const camera = cameraFor(width, height);
  renderer.draw(camera);
  const top = tour.querySelector('header').getBoundingClientRect().bottom - 8;
  const bottom = tour.querySelector('.controls').getBoundingClientRect().top + 12;
  const origin = viewport.getBoundingClientRect().top;
  for (const {button, spot} of hotspotButtons) {
    const project = vector => spot.x * vector[0] + spot.y * vector[1] + spot.z * vector[2];
    const depth = project(camera.forward);
    const x = width * (0.5 + project(camera.right) / (2 * depth * camera.horizontal));
    const y = height * (0.5 - project(camera.up) / (2 * depth * camera.vertical));
    button.hidden = loading || depth <= 0 || x < 65 || x > width - 65 ||
      y + origin < top || y + origin > bottom;
    if (!button.hidden) {
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
    }
  }
}

function queueRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(render);
}

function resetView() {
  yaw = -(activeScene?.heading ?? Math.PI / 2);
  pitch = 0;
  fov = widestFov;
  queueRender();
}

function move(horizontal, vertical) {
  yaw = (yaw + horizontal) % (2 * Math.PI);
  pitch = clamp(pitch + vertical, -1.52, 1.52);
  queueRender();
}

function zoom(amount) {
  fov = clamp(fov + amount, 24, widestFov);
  queueRender();
}

function loadImage(scene) {
  return new Promise((resolve, reject) => {
    // A classic local script also works when index.html is opened with file://.
    const script = document.createElement('script');
    script.src = scene.path;
    script.onload = () => {
      const source = window.heroPanorama;
      delete window.heroPanorama;
      script.remove();
      if (!source) return reject(new Error('Imagem ausente'));
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = source;
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Arquivo ausente'));
    };
    document.head.append(script);
  });
}

function showHotspots(scene) {
  hotspots.replaceChildren();
  hotspotButtons = scene.spots.map(spot => {
    const target = sceneById.get(spot.target);
    const button = document.createElement('button');
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.textContent = '↑';
    arrow.setAttribute('aria-hidden', 'true');
    button.type = 'button';
    button.className = 'hotspot';
    button.hidden = true;
    button.append(arrow, readableName(target));
    button.addEventListener('click', () => goTo(target));
    hotspots.append(button);
    return {button, spot};
  });
}

async function goTo(scene) {
  requestedScene = scene;
  if (loading || scene === activeScene || !renderer) return;
  loading = true;
  savePhoto.disabled = true;
  status.hidden = false;
  status.textContent = `Abrindo ${readableName(scene).toLocaleLowerCase('pt-BR')}…`;
  queueRender();
  try {
    const image = await loadImage(scene);
    if (requestedScene !== scene) return;
    renderer.load(image);
    activeScene = scene;
    sceneName.textContent = readableName(scene);
    for (const button of sceneNav.children) {
      button.setAttribute('aria-current', String(button.dataset.scene === scene.id));
    }
    const selected = sceneNav.querySelector('[aria-current="true"]');
    sceneNav.scrollLeft = selected.offsetLeft - sceneNav.offsetLeft - (sceneNav.clientWidth - selected.clientWidth) / 2;
    showHotspots(scene);
    resetView();
    status.hidden = true;
  } catch (error) {
    console.error(error);
    status.textContent = 'Não consegui abrir esta cena. Extraia todos os arquivos do ZIP e tente novamente.';
  } finally {
    loading = false;
    savePhoto.disabled = !activeScene || !renderer;
    queueRender();
    if (requestedScene !== scene) {
      status.hidden = true;
      void goTo(requestedScene);
    }
  }
}

const sceneButtonOrder = ['hPdZ7', 'hPdZL', 'hPdxB', 'hPdxr', 'hPZGb', 'hPZGZ', 'hPZG1', 'hPZGM', 'hPdZ4'];
for (const id of sceneButtonOrder) {
  const scene = sceneById.get(id);
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.scene = scene.id;
  button.textContent = readableName(scene);
  button.addEventListener('click', () => goTo(scene));
  sceneNav.append(button);
}
canvas.addEventListener('pointerdown', event => {
  if (drag || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const scale = 0.0035 * fov / 65;
  move((drag.x - event.clientX) * scale, (event.clientY - drag.y) * scale);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  zoom(Math.sign(event.deltaY) * 4);
}, {passive: false});
canvas.addEventListener('keydown', event => {
  const moves = {ArrowLeft: [-0.13, 0], ArrowRight: [0.13, 0], ArrowUp: [0, 0.13], ArrowDown: [0, -0.13]};
  if (moves[event.key]) move(...moves[event.key]);
  else if (event.key === '+' || event.key === '=') zoom(-7);
  else if (event.key === '-') zoom(7);
  else if (event.key === 'Home') resetView();
  else return;
  event.preventDefault();
});
document.querySelector('#zoom-in').addEventListener('click', () => zoom(-7));
document.querySelector('#zoom-out').addEventListener('click', () => zoom(7));
document.querySelector('#reset').addEventListener('click', resetView);
savePhoto.addEventListener('click', async () => {
  if (!renderer || !activeScene || loading) return;

  try {
    // Redraw and read the WebGL buffer in the same task, before it is cleared.
    render();
    const jpeg = canvas.toDataURL('image/jpeg', 0.94);
    const prefix = 'data:image/jpeg;base64,';
    if (!jpeg.startsWith(prefix)) throw new Error('Captura JPG indisponível');

    const bytes = Uint8Array.from(atob(jpeg.slice(prefix.length)), character => character.charCodeAt(0));
    const sceneSlug = activeScene.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const photo = new File([bytes], `maren-${sceneSlug}.jpg`, {type: 'image/jpeg'});
    const shareData = {files: [photo]};

    if (navigator.share && navigator.canShare?.(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }

    const download = document.createElement('a');
    const url = URL.createObjectURL(photo);
    download.href = url;
    download.download = photo.name;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    console.error(error);
    status.textContent = 'Não foi possível gerar a foto. Tente novamente.';
    status.hidden = false;
  }
});
const exitFullscreen = document.querySelector('#exit-fullscreen');

function setImmersiveMode(active) {
  if (tour.classList.contains('is-immersive') === active) return;
  tour.classList.toggle('is-immersive', active);
  exitFullscreen.hidden = !active;
  (active ? canvas : fullscreen).focus({preventScroll: true});
}

fullscreen.addEventListener('click', async () => {
  if (document.fullscreenEnabled && typeof tour.requestFullscreen === 'function') {
    try {
      await tour.requestFullscreen();
      return;
    } catch (error) {
      console.debug('Tela cheia nativa indisponível:', error);
    }
  }
  setImmersiveMode(true);
});

exitFullscreen.addEventListener('click', async () => {
  if (document.fullscreenElement === tour) {
    await document.exitFullscreen();
  } else {
    setImmersiveMode(false);
  }
});

document.addEventListener('fullscreenchange', () => {
  setImmersiveMode(document.fullscreenElement === tour);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.fullscreenElement) setImmersiveMode(false);
});
const videoDialog = document.querySelector('#maren-video-dialog');
const marenVideo = document.querySelector('#maren-video');
const videoTitle = document.querySelector('#maren-video-title');
const panoramicMenu = document.querySelector('#panoramic-menu');
const panoramicFiles = [
  '201 Direito.mp4', '201 Esquerdo.mp4',
  '204 Direito.mp4', '204 Esquerdo.mp4',
  '205 Lado Esquerdo.mp4', '205 Quina.mp4',
  '206 Quina esquerda.mp4', '206 Varanda Suite.mp4',
  '304 Frente.mp4', '304 Lado direito.mp4',
  '305 Lado Esquerdo.mp4', '305 Quina.mp4',
  '306 Varanda Suite.mp4',
  '405 varanda em L centro.mp4', '405 Varanda em L do lado esquerdo-.mp4',
  '406 Varanda da Suite-.mp4', '406 Vista da Sala-.mp4',
  '505 Lado Esquerdo-.mp4', '505 Lado direito.mp4'
];
let selectedPanoramic = 0;

function playVideo(source) {
  marenVideo.pause();
  marenVideo.src = source;
  // Leave the native play control available if playback is blocked.
  marenVideo.play().catch(() => {});
}

function selectPanoramic(index) {
  selectedPanoramic = index;
  const selected = panoramicMenu.children[index];
  videoTitle.textContent = `Vistas Panoramicas! · ${selected.textContent}`;
  for (const [position, button] of [...panoramicMenu.children].entries()) {
    button.setAttribute('aria-current', String(position === index));
  }
  playVideo(`materiais/${encodeURIComponent(panoramicFiles[index])}`);
}

for (const [index, file] of panoramicFiles.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = file.replace(/\.mp4$/i, '').replace(/-$/, '');
  button.addEventListener('click', () => selectPanoramic(index));
  panoramicMenu.append(button);
}

document.querySelector('#open-panoramic-views').addEventListener('click', () => {
  panoramicMenu.hidden = false;
  videoDialog.classList.add('panoramic-dialog');
  videoDialog.showModal();
  selectPanoramic(selectedPanoramic);
  panoramicMenu.children[selectedPanoramic].scrollIntoView({block: 'nearest'});
});

for (const button of document.querySelectorAll('.video-actions [data-video]')) {
  button.addEventListener('click', () => {
    videoTitle.textContent = button.getAttribute('aria-label') ?? button.textContent;
    panoramicMenu.hidden = true;
    videoDialog.classList.remove('panoramic-dialog');
    videoDialog.showModal();
    playVideo(button.dataset.video);
  });
}

videoDialog.addEventListener('close', () => {
  marenVideo.pause();
  marenVideo.removeAttribute('src');
  marenVideo.load();
});

const bookDialog = document.querySelector('#maren-book-dialog');
const bookSlide = document.querySelector('#maren-book-slide');
const bookProgress = document.querySelector('#book-progress');
const previousPage = document.querySelector('#book-prev');
const nextPage = document.querySelector('#book-next');
const bookPageCount = 48;
let bookPage = 1;

function showBookPage(page) {
  bookPage = clamp(page, 1, bookPageCount);
  bookSlide.src = `book/pagina-${String(bookPage).padStart(2, '0')}.webp`;
  bookSlide.alt = `Página ${bookPage} do book do Maren`;
  bookProgress.value = `${bookPage} / ${bookPageCount}`;
  previousPage.disabled = bookPage === 1;
  nextPage.disabled = bookPage === bookPageCount;
}

document.querySelector('#open-book').addEventListener('click', () => {
  showBookPage(bookPage);
  bookDialog.showModal();
});
if (new URLSearchParams(window.location.search).get('material') === 'ebook') {
  document.querySelector('#open-book').click();
}
previousPage.addEventListener('click', () => showBookPage(bookPage - 1));
nextPage.addEventListener('click', () => showBookPage(bookPage + 1));
bookDialog.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  showBookPage(bookPage + (event.key === 'ArrowLeft' ? -1 : 1));
});

for (const button of document.querySelectorAll('[data-info-dialog]')) {
  const dialog = document.getElementById(button.dataset.infoDialog);
  button.addEventListener('click', () => dialog.showModal());
}

new ResizeObserver(queueRender).observe(viewport);
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  renderer = undefined;
  savePhoto.disabled = true;
  status.hidden = false;
  status.textContent = 'O navegador pausou os gráficos 360°. Reabra a página para continuar.';
});

try {
  renderer = createRenderer();
  void goTo(sceneById.get(sceneButtonOrder[0]));
} catch (error) {
  console.error(error);
  status.textContent = 'O visualizador precisa de um navegador com WebGL habilitado.';
}

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.setup = setup;
window.draw = draw;
window.windowResized = windowResized;
window.mousePressed = mousePressed;
window.keyPressed = keyPressed;

// --- VARIABLES CV ---
let video, backgroundImg, movementMask;
let tvScreen; // <--- SEGUNDO LIENZO (Invisible, solo para el TV)
let hasBackground = false;
let thresholdSlider;
let xCount = 0, yCount = 0, tCount = 0;
let debugMode = false;

// --- VARIABLES THREE.JS ---
let scene, camera, renderer, tvModel, controls, screenTexture;
let fpsDisplay, fpsLastUpdate = 0, fpsSum = 0, fpsCount = 0;

const TV_BOUNDS = { x: 1, y: 43, w: 251, h: 196 };

function setup() {
    // 1. CANVAS PRINCIPAL (Para el Panel de Debug)
    let mainCanvas = createCanvas(windowWidth, windowHeight);
    mainCanvas.style('position', 'absolute');
    mainCanvas.style('top', '0');
    mainCanvas.style('left', '0');
    mainCanvas.style('pointer-events', 'none'); // Permite mover la cámara 3D
    mainCanvas.style('z-index', '10');

    // 2. LIENZO DEL TV (Graphics independiente de 256x256)
    tvScreen = createGraphics(256, 256);

    // 3. CAPTURA Y BUFFERS
    video = createCapture(VIDEO);
    video.size(256, 256);
    video.hide();
    backgroundImg = createImage(256, 256);
    movementMask = createImage(256, 256);

    // 4. UI
    thresholdSlider = createSlider(0, 255, 50);
    thresholdSlider.position(windowWidth - 280, 450);
    thresholdSlider.style('pointer-events', 'auto'); 
    thresholdSlider.hide();

    fpsDisplay = createP('FPS: 0');
    fpsDisplay.style('position', 'absolute');
    fpsDisplay.style('top', '10px'); fpsDisplay.style('left', '10px');
    fpsDisplay.style('color', '#00ff00'); fpsDisplay.style('z-index', '1000');

    initThree();
}

function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    camera = new THREE.PerspectiveCamera(10, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 1, 40);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(windowWidth, windowHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    
    // Canvas de Three al fondo
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.top = '0';
    renderer.domElement.style.zIndex = '1'; 
    document.body.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 6));
    const dirLight = new THREE.DirectionalLight(0xffffff, 10);
    dirLight.position.set(5, 5, 5);
    scene.add(dirLight);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const loader = new GLTFLoader();
    loader.load('assets/TV.glb', (gltf) => {
        tvModel = gltf.scene;

        // --- VINCULAMOS LA TEXTURA AL LIENZO "tvScreen" ---
        screenTexture = new THREE.CanvasTexture(tvScreen.elt);
        screenTexture.wrapS = THREE.RepeatWrapping;
        screenTexture.repeat.x = -1; 
        screenTexture.channel = 3;
            screenTexture.flipY = false;

        tvModel.traverse((node) => {
            if (node.isMesh && node.name === "Pantalla_Malla") {
                node.material = node.material.clone();
                let mat = node.material;
                mat.color.set(0x111111); 
                
                mat.map = screenTexture;
                mat.emissiveMap = screenTexture;
                mat.emissive.set(0xffffff); 

                mat.emissiveIntensity = 1;
                if (mat.normalMap) {
                    mat.normalMap.channel = 2; 
                    mat.metalnessMap.channel=2;
                    mat.metalness=1;


                    mat.normalScale.set(1, 1);
                }
                if (mat.roughnessMap) {
                    mat.roughnessMap.channel = 1;
                    mat.roughness = 1;
                }
                mat.needsUpdate = true;
            }
        });

        tvModel.scale.set(0.4, 0.4, 0.4);
        tvModel.rotation.y = -Math.PI / 2;
        scene.add(tvModel);
    });
}

function draw() {
    // A. PROCESAMIENTO CV
    processCV();

    // B. DIBUJAR EN EL LIENZO DEL TV (tvScreen)
    // Esto es lo único que se enviará a la textura del 3D
    tvScreen.background(0);
    tvScreen.push();
    tvScreen.translate(TV_BOUNDS.x, TV_BOUNDS.y);
    if (video.width > 0) {
        tvScreen.push();
        tvScreen.scale(-1, 1);
        tvScreen.image(video, -TV_BOUNDS.w, 0, TV_BOUNDS.w, TV_BOUNDS.h);
        tvScreen.tint(0, 255, 0, 100);
        tvScreen.image(video, -TV_BOUNDS.w + 1, 0, TV_BOUNDS.w, TV_BOUNDS.h);
        tvScreen.noTint();
        tvScreen.pop();
    }
    // HUD REC solo en la tele
    tvScreen.fill(0, 255, 0); tvScreen.noStroke(); tvScreen.circle(20, 20, 10);
    tvScreen.fill(0, 255, 0); tvScreen.textSize(15); tvScreen.text("REC", 32, 25);
    tvScreen.pop();

    // C. DIBUJAR EN EL CANVAS PRINCIPAL (Debug Panel)
    clear(); // Transparente para ver el 3D
    if (debugMode) {
        drawDebugPanel();
    }

    // D. LÓGICA DE CÁMARA E INTERACCIÓN
    if (hasBackground && tCount > 500) {
        let mirrorX = 256 - xCount; 
        let angle = map(mirrorX, 0, 256, -0.7, 0.7); 
        let radius = 40;
        let targetX = Math.sin(angle) * radius;
        let targetZ = Math.cos(angle) * radius;
        camera.position.x = lerp(camera.position.x, targetX, 0.9);
        camera.position.z = lerp(camera.position.z, targetZ, 0.9);
        camera.lookAt(0, 0, 0);
    }

    if (tvModel) {
        let time = millis() * 0.001;
        tvModel.position.y = Math.sin(time * 2) * 0.1;
    }

    // E. ACTUALIZAR RENDER
    if (screenTexture) screenTexture.needsUpdate = true;
    controls.update();
    renderer.render(scene, camera);
    updateFPS();
}

function processCV() {
    video.loadPixels();
    if (video.pixels.length > 0 && hasBackground) {
        backgroundImg.loadPixels();
        movementMask.loadPixels();
        let sumX = 0, sumY = 0; tCount = 0;
        let thresh = thresholdSlider.value();

        for (let i = 0; i < video.pixels.length; i += 4) {
            let diff = (abs(video.pixels[i] - backgroundImg.pixels[i]) + 
                        abs(video.pixels[i+1] - backgroundImg.pixels[i+1]) + 
                        abs(video.pixels[i+2] - backgroundImg.pixels[i+2])) / 3;

            if (diff > thresh) {
                movementMask.pixels[i] = 255;
                movementMask.pixels[i+1] = 255;
                movementMask.pixels[i+2] = 255;
                movementMask.pixels[i+3] = 255;
                let x = (i/4) % 256; let y = floor((i/4) / 256);
                sumX += x; sumY += y; tCount++;
            } else {
                movementMask.pixels[i] = 0;
                movementMask.pixels[i+1] = 0;
                movementMask.pixels[i+2] = 0;
                movementMask.pixels[i+3] = 255;
            }
        }
        movementMask.updatePixels();
        if (tCount > 0) { xCount = sumX / tCount; yCount = sumY / tCount; }
    }
}

function drawDebugPanel() {
    let xP = windowWidth - 300;
    fill(0, 0, 0, 230); noStroke();
    rect(xP, 0, 300, windowHeight);
    
    fill(255); textSize(16); text("DEBUG PANEL", xP + 20, 30);
    textSize(10);
    text("CURRENT VIDEO", xP + 20, 60);
    image(video, xP + 20, 70, 120, 90);
    text("BACKGROUND", xP + 160, 60);
    image(backgroundImg, xP + 160, 70, 120, 90);
    text("MOVEMENT MASK", xP + 20, 180);
    image(movementMask, xP + 20, 190, 260, 190);
    
    fill(0, 255, 0); 
    let dotX = map(xCount, 0, 256, xP + 20, xP + 280);
    let dotY = map(yCount, 0, 256, 190, 380);
    ellipse(dotX, dotY, 10, 10);

    fill(255);
    text(`THRESHOLD: ${thresholdSlider.value()}`, xP + 20, 430);
    text(`X: ${floor(xCount)} | Y: ${floor(yCount)}`, xP + 20, 500);
    text(`PIXELS: ${tCount}`, xP + 20, 520);
    text("C: CAPTURE | R: RESET | V: CLOSE", xP + 20, 560);
}

function keyPressed() {
    if (key === 'c' || key === 'C') {
        backgroundImg.copy(video, 0, 0, 256, 256, 0, 0, 256, 256);
        hasBackground = true;
    }
    if (key === 'r' || key === 'R') hasBackground = false;
    if (key === 'v' || key === 'V') {
        debugMode = !debugMode;
        if (debugMode) {
            renderer.setSize(windowWidth - 300, windowHeight);
            camera.aspect = (windowWidth - 300) / windowHeight;
            thresholdSlider.show();
        } else {
            renderer.setSize(windowWidth, windowHeight);
            camera.aspect = windowWidth / windowHeight;
            thresholdSlider.hide();
        }
        camera.updateProjectionMatrix();
    }
}

function updateFPS() {
    fpsSum += frameRate(); fpsCount++;
    if (millis() - fpsLastUpdate > 500) {
        if (fpsDisplay) fpsDisplay.html('FPS: ' + floor(fpsSum / fpsCount));
        fpsSum = 0; fpsCount = 0; fpsLastUpdate = millis();
    }
}

function windowResized() {
    let w = debugMode ? windowWidth - 300 : windowWidth;
    resizeCanvas(windowWidth, windowHeight);
    renderer.setSize(w, windowHeight);
    camera.aspect = w / windowHeight;
    camera.updateProjectionMatrix();
    thresholdSlider.position(windowWidth - 280, 450);
}

function mousePressed() {}
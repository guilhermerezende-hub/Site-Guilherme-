/* ============================================================
   boneco.js: o boneco 3D do Guilherme e as três cenas do site.
   O boneco é um bonequinho de blocos (cabeça cúbica, boné de copa
   alta e aba curva, cabelo em mechas de desenho), montado com caixas de cantos
   arredondados:
     1. Busto na home: segue o mouse e anda para a esquerda no
        "Sobre" conforme a página rola.
     2. Mesa no "O que eu faço": entra andando, senta e digita.
     3. Dupla no "Em números": dois bonecos puxam os cubos.
   Sem WebGL, o <html> ganha a classe sem-3d e o CSS mostra a
   foto no lugar. Cada cena só desenha quando está na tela.
   ============================================================ */
import * as THREE from "./vendor/three.module.min.js";

const raiz = document.documentElement;
const movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)");

const lerp = (a, b, t) => a + (b - a) * t;
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (t) => { t = limitar(t, 0, 1); return t * t * (3 - 2 * t); };
const amortecer = (atual, alvo, velocidade, dt) => atual + (alvo - atual) * (1 - Math.exp(-velocidade * dt));
const temaClaro = () => raiz.getAttribute("data-theme") === "claro";
const reduzir = () => movimentoReduzido.matches;

function temWebGL() {
    try {
        const c = document.createElement("canvas");
        return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (e) {
        return false;
    }
}

/* ============================================================
   Geometrias
   ============================================================ */
const cacheGeo = new Map();
function geo(chave, fabrica) {
    if (!cacheGeo.has(chave)) cacheGeo.set(chave, fabrica());
    return cacheGeo.get(chave);
}

/* Caixa com cantos arredondados: faces retas e quinas macias, como
   peça de brinquedo. "afinar" estreita a base (0.9 = base 10% menor). */
function caixaArredondada(l, a, p, r, seg = 3, afinar = 1) {
    const s = seg * 2 + 1;
    r = Math.min(r, l / 2, a / 2, p / 2);
    const g = new THREE.BoxGeometry(1, 1, 1, s, s, s).toNonIndexed();
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const meio = 0.5 / s;
    const bx = l / 2 - r, by = a / 2 - r, bz = p / 2 - r;
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        n.set(x - Math.sign(x) * meio, y - Math.sign(y) * meio, z - Math.sign(z) * meio).normalize();
        const py = by * Math.sign(y) + n.y * r;
        const f = afinar === 1 ? 1 : lerp(afinar, 1, (py + a / 2) / a);
        pos[i] = (bx * Math.sign(x) + n.x * r) * f;
        pos[i + 1] = py;
        pos[i + 2] = bz * Math.sign(z) + n.z * r;
        nor[i] = n.x;
        nor[i + 1] = n.y;
        nor[i + 2] = n.z;
    }
    g.deleteAttribute("uv");
    g.computeBoundingSphere();
    return g;
}

/* Aba do boné: placa em "D" (reta atrás, redonda na frente) de borda
   arredondada, que cai nas laterais (curva) e um pouco na ponta (queda) */
function geoAba(l, p, esp, curva = 0.4, queda = 0.04, aneis = 14, raios = 40) {
    const pos = [], idx = [];
    const m = 2.6;
    for (const face of [1, -1]) {
        const base = pos.length / 3;
        for (let i = 0; i <= aneis; i++) {
            const rho = Math.sin((i / aneis) * Math.PI / 2);
            const meia = (esp / 2) * Math.pow(Math.max(0, 1 - Math.pow(rho, 4)), 0.25);
            for (let j = 0; j <= raios; j++) {
                const fi = (j / raios) * Math.PI;
                const x = rho * (l / 2) * potencia(Math.cos(fi), 2 / m);
                const z = rho * p * Math.pow(Math.sin(fi), 2 / m);
                const v = z / p;
                pos.push(x, face * meia - curva * x * x * v - queda * v * v, z);
            }
        }
        for (let i = 0; i < aneis; i++) {
            for (let j = 0; j < raios; j++) {
                const a = base + i * (raios + 1) + j, b = a + raios + 1;
                if (face === 1) idx.push(a, a + 1, b, b, a + 1, b + 1);
                else idx.push(a, b, a + 1, a + 1, b, b + 1);
            }
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

/* Copa do boné: copa alta e redonda, mais alta na frente. É a metade
   de cima de uma superelipsoide, aberta embaixo (borda em y = 0): nh
   arredonda a planta, nv o perfil, e "frente" levanta a frente e
   abaixa a nuca. */
const BONE = { rx: 0.69, ry: 0.53, rz: 0.66, nh: 3, nv: 2.3, frente: 0.14 };

const potencia = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const alturaDaCopa = (B, z) => 1 + B.frente * z / B.rz;

/* Normal da copa no ponto (x, yb, z) da superfície; yb é a altura
   antes de a frente ser levantada */
function normalCupula(B, x, yb, z, destino) {
    const ax = Math.abs(x / B.rx), az = Math.abs(z / B.rz);
    const h = Math.pow(ax, B.nh) + Math.pow(az, B.nh);
    let nx = 0, ny = 1, nz = 0;
    if (h > 1e-8) {
        const k = Math.pow(h, B.nv / B.nh - 1);
        nx = k * Math.pow(ax, B.nh - 1) * Math.sign(x) / B.rx;
        ny = Math.pow(Math.abs(yb / B.ry), B.nv - 1) / B.ry;
        nz = k * Math.pow(az, B.nh - 1) * Math.sign(z) / B.rz;
    }
    const s = alturaDaCopa(B, z);
    return destino.set(nx, ny / s, nz - (B.frente * yb / B.rz) * ny / s).normalize();
}

function cupula(B, seg = 64, aneis = 20) {
    const pos = [], nor = [], idx = [];
    const n = new THREE.Vector3();
    for (let i = 0; i <= aneis; i++) {
        const th = (i / aneis) * Math.PI / 2;
        const s = Math.pow(Math.sin(th), 2 / B.nv);
        const t = Math.pow(Math.cos(th), 2 / B.nv);
        for (let j = 0; j <= seg; j++) {
            const fi = (j / seg) * Math.PI * 2;
            const x = B.rx * potencia(Math.cos(fi), 2 / B.nh) * s;
            const z = B.rz * potencia(Math.sin(fi), 2 / B.nh) * s;
            const yb = B.ry * t;
            normalCupula(B, x, yb, z, n);
            pos.push(x, yb * alturaDaCopa(B, z), z);
            nor.push(n.x, n.y, n.z);
        }
    }
    for (let i = 0; i < aneis; i++) {
        for (let j = 0; j < seg; j++) {
            const a = i * (seg + 1) + j, b = a + seg + 1;
            idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
}

/* Decalque colado na frente da copa (o bordado): uma grade l x a
   centrada em (cx, cy), projetada na superfície */
function decalNaCupula(B, cx, cy, l, a, afasta = 0.004, seg = 12) {
    const pos = [], nor = [], uv = [], idx = [];
    const n = new THREE.Vector3();
    const zDe = (x, yb) => B.rz * Math.pow(Math.max(0,
        Math.pow(Math.max(0, 1 - Math.pow(Math.abs(yb / B.ry), B.nv)), B.nh / B.nv) - Math.pow(Math.abs(x / B.rx), B.nh)), 1 / B.nh);
    for (let i = 0; i <= seg; i++) {
        const y = cy - a / 2 + (a * i) / seg;
        for (let j = 0; j <= seg; j++) {
            const x = cx - l / 2 + (l * j) / seg;
            let yb = y, z = 0;
            for (let k = 0; k < 8; k++) { z = zDe(x, yb); yb = y / alturaDaCopa(B, z); }
            z = zDe(x, yb);
            normalCupula(B, x, yb, z, n);
            pos.push(x + n.x * afasta, yb * alturaDaCopa(B, z) + n.y * afasta, z + n.z * afasta);
            nor.push(n.x, n.y, n.z);
            uv.push(j / seg, i / seg);
        }
    }
    for (let i = 0; i < seg; i++) {
        for (let j = 0; j < seg; j++) {
            const a0 = i * (seg + 1) + j, b0 = a0 + seg + 1;
            idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
}

/* Mecha de cabelo de desenho: um bloco de quinas macias que afina até
   a ponta e se curva para fora (+z). A raiz fica em y = 0 e a ponta
   em y = -a. */
function geoMecha(l, a, p, ponta = 0.3, curva = 0.08) {
    const s = 7, meio = 0.5 / s;
    const r = Math.min(l, p) * 0.45;
    const bx = l / 2 - r, by = a / 2 - r, bz = p / 2 - r;
    const caixa = new THREE.BoxGeometry(1, 1, 1, s, s, s);
    const pos = caixa.attributes.position;
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        n.set(x - Math.sign(x) * meio, y - Math.sign(y) * meio, z - Math.sign(z) * meio).normalize();
        pos.setXYZ(i, bx * Math.sign(x) + n.x * r, by * Math.sign(y) + n.y * r - a / 2, bz * Math.sign(z) + n.z * r);
    }
    const g = fundirVertices(caixa);
    caixa.dispose();
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
        const t = limitar(-v.getY(i) / a, 0, 1);
        v.setX(i, v.getX(i) * lerp(1, ponta, Math.pow(t, 1.2)));
        v.setZ(i, v.getZ(i) * lerp(1, 0.55, t) + curva * t * t);
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

/* Junta vértices na mesma posição (as faces da BoxGeometry repetem os
   das quinas), para as normais saírem lisas */
function fundirVertices(g) {
    const pos = g.attributes.position;
    const mapa = new Map(), novos = [], troca = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
        const chave = Math.round(pos.getX(i) * 1e4) + "," + Math.round(pos.getY(i) * 1e4) + "," + Math.round(pos.getZ(i) * 1e4);
        let k = mapa.get(chave);
        if (k === undefined) {
            k = novos.length / 3;
            mapa.set(chave, k);
            novos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        }
        troca[i] = k;
    }
    const antigo = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    const idx = [];
    for (let i = 0; i < antigo.length; i += 3) {
        const a = troca[antigo[i]], b = troca[antigo[i + 1]], c = troca[antigo[i + 2]];
        if (a !== b && b !== c && a !== c) idx.push(a, b, c);
    }
    const nova = new THREE.BufferGeometry();
    nova.setAttribute("position", new THREE.Float32BufferAttribute(novos, 3));
    nova.setIndex(idx);
    nova.computeVertexNormals();
    return nova;
}

/* Junta todas as malhas de um grupo (já posicionadas) numa geometria
   só: o cabelo inteiro vira um único desenho */
function fundirGrupo(grupoTemp) {
    const pos = [], nor = [], idx = [];
    const v = new THREE.Vector3();
    const mn = new THREE.Matrix3();
    grupoTemp.updateMatrixWorld(true);
    grupoTemp.traverse((m) => {
        if (!m.isMesh) return;
        const g = m.geometry;
        const p = g.attributes.position, n = g.attributes.normal;
        mn.getNormalMatrix(m.matrixWorld);
        const base = pos.length / 3;
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
            pos.push(v.x, v.y, v.z);
            v.fromBufferAttribute(n, i).applyMatrix3(mn).normalize();
            nor.push(v.x, v.y, v.z);
        }
        if (g.index) for (const i of g.index.array) idx.push(base + i);
        else for (let i = 0; i < p.count; i++) idx.push(base + i);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
}

/* ============================================================
   Texturas desenhadas em canvas
   ============================================================ */
function canvas2d(l, a) {
    const c = document.createElement("canvas");
    c.width = l;
    c.height = a;
    return [c, c.getContext("2d")];
}

function retanguloRedondo(g, x, y, l, a, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + l, y, x + l, y + a, r);
    g.arcTo(x + l, y + a, x, y + a, r);
    g.arcTo(x, y + a, x, y, r);
    g.arcTo(x, y, x + l, y, r);
    g.closePath();
}

function texturaDeCanvas(c) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

/* "</>" para o cubo dourado (Projetos) */
function texturaCodigo() {
    const [c, g] = canvas2d(512, 512);
    const desenhar = () => {
        g.clearRect(0, 0, 512, 512);
        g.fillStyle = "#17130c";
        g.font = "700 200px 'Space Mono', Consolas, monospace";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("</>", 256, 268);
    };
    desenhar();
    const t = texturaDeCanvas(c);
    if (document.fonts && document.fonts.load) {
        document.fonts.load("700 200px 'Space Mono'").then(() => { desenhar(); t.needsUpdate = true; }).catch(() => {});
    }
    return t;
}

/* Maleta para o cubo preto (Empresas) */
function texturaMaleta() {
    const [c, g] = canvas2d(512, 512);
    g.strokeStyle = "#f4f4f1";
    g.fillStyle = "#f4f4f1";
    g.lineWidth = 26;
    g.lineJoin = "round";
    g.lineCap = "round";
    retanguloRedondo(g, 196, 120, 120, 90, 22);
    g.stroke();
    retanguloRedondo(g, 100, 186, 312, 220, 36);
    g.stroke();
    g.beginPath();
    g.moveTo(100, 286);
    g.lineTo(412, 286);
    g.stroke();
    retanguloRedondo(g, 230, 262, 52, 48, 10);
    g.fill();
    return texturaDeCanvas(c);
}

/* Tela do monitor: linhas de código coloridas */
function texturaTela() {
    const [c, g] = canvas2d(512, 320);
    g.fillStyle = "#0d0d10";
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = "#17171c";
    g.fillRect(0, 0, 512, 26);
    ["#e0675a", "#e7c15a", "#62c37b"].forEach((cor, i) => {
        g.fillStyle = cor;
        g.beginPath();
        g.arc(18 + i * 18, 13, 5, 0, Math.PI * 2);
        g.fill();
    });
    const cores = ["#c9a961", "#f4f4f1", "#7f7f86", "#c9a961", "#9fb7ff", "#f4f4f1"];
    let y = 52;
    for (let i = 0; i < 11; i++) {
        let x = 28 + (i % 4 === 0 ? 0 : (i % 3) * 22);
        const pedacos = 1 + (i * 7) % 3;
        for (let j = 0; j < pedacos; j++) {
            const largura = 40 + ((i * 37 + j * 53) % 120);
            g.fillStyle = cores[(i + j * 2) % cores.length];
            retanguloRedondo(g, x, y, largura, 10, 5);
            g.fill();
            x += largura + 14;
        }
        y += 24;
    }
    return texturaDeCanvas(c);
}

/* Poça de luz no chão */
function texturaLuz() {
    const [c, g] = canvas2d(256, 256);
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "rgba(255,255,255,0.95)");
    r.addColorStop(0.45, "rgba(255,255,255,0.35)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    return texturaDeCanvas(c);
}

/* ============================================================
   Materiais (divididos entre todas as cenas)
   ============================================================ */
let MAT = null;
function materiais() {
    if (MAT) return MAT;
    const std = (cor, rugosidade, extra) =>
        new THREE.MeshStandardMaterial(Object.assign({ color: cor, roughness: rugosidade, metalness: 0 }, extra || {}));

    const texGR = new THREE.TextureLoader().load("logo-gr.png", () => acordar());
    texGR.colorSpace = THREE.SRGBColorSpace;
    texGR.anisotropy = 8;

    MAT = {
        /* polygonOffset: uma face grande vista quase de lado (a lateral
           da cabeça, quando ela gira) vira uma tira de menos de 1px com
           profundidade imprecisa, e a pele "furava" o boné e o cabelo
           numa linha fina. O offset empurra para trás só essas faces de
           lado; as outras quase não mudam. */
        pele: std("#d29d78", 0.5, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
        cabelo: std("#2b201a", 0.62),
        /* tecido do boné: menos reflexo especular para a aba não ficar
           acinzentada quando vista de cima, de raspão */
        bone: new THREE.MeshPhysicalMaterial({ color: "#1e2946", roughness: 0.75, specularIntensity: 0.5, side: THREE.DoubleSide }),
        boneAba: new THREE.MeshPhysicalMaterial({ color: "#172036", roughness: 0.85, specularIntensity: 0.25 }),
        bordado: std("#d9b96c", 0.42, {
            map: texGR, transparent: true, alphaTest: 0.35, metalness: 0.3,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }),
        camiseta: std("#1c1c20", 0.82),
        gola: std("#2c2c33", 0.8),
        calca: std("#2c3344", 0.74),
        tenis: std("#f3f2ee", 0.46),
        sola: std("#d6d0c4", 0.6),
        olho: new THREE.MeshPhysicalMaterial({ color: "#0b0b0d", roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }),
        brilho: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
        boca: std("#5e3229", 0.6),
        sobrancelha: std("#2b201a", 0.75),
        airpod: std("#f9f9f7", 0.24),

        branco: std("#f2f0ea", 0.48),
        preto: std("#131316", 0.38, { metalness: 0.25 }),
        grafite: std("#1d1d22", 0.5),
        ouro: std("#c9a961", 0.3, { metalness: 0.65 }),
        tecla: std("#ffffff", 0.45),
        assento: std("#26262c", 0.7),
        cromo: std("#b9b9bf", 0.25, { metalness: 0.9 }),
        corda: std("#e6ddc9", 0.92),
        cuboOuro: new THREE.MeshPhysicalMaterial({ color: "#c9a961", metalness: 0.55, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.18 }),
        cuboPreto: new THREE.MeshPhysicalMaterial({ color: "#111114", metalness: 0.1, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 })
    };
    return MAT;
}

/* ============================================================
   O boneco
   Eixos: y para cima, z para a frente (ele olha para +z).
   lado -1 fica à esquerda da tela quando ele olha para a câmera.
   ============================================================ */
function grupo(pai, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    pai.add(g);
    return g;
}

/* Uma peça do bonequinho: caixa arredondada [largura, altura,
   profundidade], raio da quina e posição dentro do pai */
function peca(pai, material, [l, a, p], r, [x, y, z], op = {}) {
    const seg = op.seg || (r >= 0.12 ? 4 : r >= 0.06 ? 3 : 2);
    const afinar = op.afinar || 1;
    const m = new THREE.Mesh(geo(`caixa:${l}:${a}:${p}:${r}:${seg}:${afinar}`, () => caixaArredondada(l, a, p, r, seg, afinar)), material);
    m.position.set(x, y, z);
    if (op.rot) m.rotation.set(op.rot[0], op.rot[1], op.rot[2]);
    pai.add(m);
    return m;
}

/* Cabelo curto, colado na cabeça: uma faixa que contorna a nuca, os
   lados e as têmporas logo abaixo do boné, e entra um pouco na testa.
   A borda de baixo faz ondinhas na nuca, sobe em volta da orelha,
   desce na costeleta, sobe devagar pela quina da têmpora (emoldurando
   o rosto) e some embaixo da aba. Coordenadas da cabeça. */
function geoFaixaCabelo() {
    const hx = 0.35, hz = 0.29, R = 0.24;    // miolo da cabeça e raio das quinas
    const d = 0.03;                           // quanto o cabelo sai da pele
    const topo = 0.24;
    const arco = (Math.PI / 2) * R, ladoReto = 2 * hz, testa = 0.1;
    const L = hx + arco + ladoReto + arco + testa;
    const N = 320, V = 10, PAREDE = 6;

    /* ponto do contorno do lado direito, medido a partir do meio da nuca:
       nuca, quina de trás, lado, quina da frente e um pedaço da testa */
    const contorno = (s, a) => {
        if (s <= hx) return [s, -(hz + R + a)];
        s -= hx;
        if (s <= arco) {
            const ang = -Math.PI / 2 + s / R;
            return [hx + (R + a) * Math.cos(ang), -hz + (R + a) * Math.sin(ang)];
        }
        s -= arco;
        if (s <= ladoReto) return [hx + R + a, -hz + s];
        s -= ladoReto;
        if (s <= arco) {
            const ang = s / R;
            return [hx + (R + a) * Math.cos(ang), hz + (R + a) * Math.sin(ang)];
        }
        s -= arco;
        return [hx - s, hz + R + a];
    };
    /* mechas: gomos largos que terminam numa pontinha redonda */
    const gomo = (s) => Math.pow(Math.abs(Math.sin((Math.PI * s) / 0.2)), 0.7);
    /* altura da borda de baixo; u é o caminho depois da quina da nuca
       (a orelha vai de u = 0,21 a 0,37; a quina da frente começa em 0,58) */
    const borda = (s) => {
        let h = lerp(-0.24, -0.2, suave(s / (hx + arco)));
        const u = s - hx - arco;
        if (u > 0) {
            h = lerp(h, 0.008, suave((u - 0.165) / 0.045)); // sobe colada atrás da orelha
            h = lerp(h, -0.085, suave((u - 0.37) / 0.045)); // desce na costeleta
            h = lerp(h, 0.0, suave((u - 0.5) / 0.45));      // sobe devagar pela têmpora
            h = lerp(h, topo, suave((u - 0.95) / 0.09));    // some embaixo da aba, já na testa
        }
        const nuca = 1 - suave(u / 0.1);
        const tempora = suave((u - 0.42) / 0.06) * (1 - suave((u - 0.88) / 0.06));
        h -= (0.04 * nuca + 0.022 * tempora) * gomo(s);
        return Math.min(h, topo - d - 0.002);
    };

    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
        const s = -L + (2 * L * i) / N;
        const sinal = s < 0 ? -1 : 1;
        const h = borda(Math.abs(s));
        const volume = d + 0.012 * gomo(Math.abs(s));
        for (let j = 0; j <= V; j++) {
            let a, y;
            if (j <= PAREDE) {
                a = lerp(d + 0.4 * (volume - d), volume, j / PAREDE);
                y = lerp(topo, h + volume, j / PAREDE);
            } else {
                /* a borda dobra para dentro até encostar na pele */
                const ang = ((j - PAREDE) / (V - PAREDE)) * Math.PI / 2;
                a = volume * Math.cos(ang);
                y = h + volume - volume * Math.sin(ang);
            }
            const [x, z] = contorno(Math.abs(s), a);
            pos.push(x * sinal, y, z);
        }
    }
    for (let i = 0; i < N; i++) {
        for (let j = 0; j < V; j++) {
            const a = i * (V + 1) + j, b = a + V + 1;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/* Cabelo: a faixa curta e duas mechinhas na testa escapando por baixo
   da aba (como na foto). Montado num grupo temporário, no espaço da
   cabeça, e depois fundido numa geometria só. */
function montarCabelo() {
    const g = new THREE.Group();
    const molde = new THREE.MeshBasicMaterial();
    g.add(new THREE.Mesh(geoFaixaCabelo(), molde));
    /* abre: quanto a ponta sai da pele; torce: varre a ponta para o lado */
    const mecha = ([l, a, p], [x, y, z], abre, torce, ponta, curva) => {
        const m = new THREE.Mesh(geoMecha(l, a, p, ponta, curva), molde);
        m.position.set(x, y, z);
        m.rotation.set(-abre, 0, torce);
        g.add(m);
    };
    mecha([0.1, 0.11, 0.045], [-0.1, 0.2, 0.552], 0.12, 0.28, 0.35, 0.02);
    mecha([0.075, 0.08, 0.04], [0.01, 0.2, 0.55], 0.1, -0.18, 0.35, 0.02);
    return g;
}

class Boneco {
    constructor() {
        const M = materiais();
        this.raiz = new THREE.Group();

        /* quadril e calça */
        const q = this.quadril = grupo(this.raiz, 0, 1.05, 0);
        peca(q, M.calca, [0.84, 0.36, 0.56], 0.1, [0, 0, 0]);

        /* tronco: camiseta preta, um pouco mais estreita embaixo */
        const t = this.tronco = grupo(q, 0, 0.06, 0);
        peca(t, M.camiseta, [0.94, 1.22, 0.6], 0.13, [0, 0.56, 0], { afinar: 0.9 });
        peca(t, M.gola, [0.44, 0.05, 0.34], 0.024, [0, 1.17, 0]);

        const pescoco = this.pescoco = grupo(t, 0, 1.12, 0);
        peca(pescoco, M.pele, [0.3, 0.34, 0.28], 0.08, [0, 0.1, 0]);

        const c = this.cabeca = grupo(pescoco, 0, 0.72, 0);
        c.rotation.order = "YXZ";
        this.montarCabeca(c, M);

        this.bracos = [-1, 1].map((lado) => this.montarBraco(t, lado, M));
        this.pernas = [-1, 1].map((lado) => this.montarPerna(q, lado, M));

        this.raiz.traverse((o) => {
            if (o.isMesh) {
                o.castShadow = o.material !== M.brilho;
                o.receiveShadow = true;
            }
        });

        this.yaw = 0;
        this.pitch = 0;
        this.proximaPiscada = 1.2 + Math.random() * 3;
        this.piscada = 0;
        this._v = new THREE.Vector3();
        this.posePadrao();
    }

    montarCabeca(c, M) {
        /* cabeça: um cubo de quinas macias. A frente fica em z = F */
        peca(c, M.pele, [1.18, 1.12, 1.06], 0.24, [0, 0.03, 0], { seg: 4 });
        const F = 0.53;

        /* orelhas com AirPods brancos (como na foto) */
        for (const lado of [-1, 1]) {
            peca(c, M.pele, [0.09, 0.2, 0.16], 0.04, [lado * 0.6, -0.1, 0]);
            peca(c, M.airpod, [0.07, 0.08, 0.07], 0.028, [lado * 0.65, -0.13, 0.07]);
            peca(c, M.airpod, [0.034, 0.11, 0.034], 0.015, [lado * 0.65, -0.22, 0.09]);
        }

        /* olhos grandes e brilhantes, com dois pontos de luz. Ficam num
           grupo próprio para piscar e acompanhar o olhar. */
        this.olhos = [-1, 1].map((lado) => {
            const g = grupo(c, lado * 0.215, -0.13, F);
            peca(g, M.olho, [0.16, 0.215, 0.05], 0.075, [0, 0, 0]);
            peca(g, M.brilho, [0.056, 0.056, 0.02], 0.024, [0.032, 0.052, 0.023]);
            peca(g, M.brilho, [0.026, 0.026, 0.02], 0.012, [-0.036, -0.056, 0.023]);
            g.userData.base = g.position.clone();
            return g;
        });

        /* sobrancelhas, nariz pequeno e um sorriso */
        for (const lado of [-1, 1]) {
            peca(c, M.sobrancelha, [0.16, 0.04, 0.03], 0.019, [lado * 0.215, 0.035, F + 0.002], { rot: [0, 0, lado * 0.08] });
        }
        peca(c, M.pele, [0.08, 0.06, 0.06], 0.025, [0, -0.225, F + 0.004]);
        const arco = Math.PI * 0.62;
        const boca = new THREE.Mesh(geo("boca", () => new THREE.TorusGeometry(0.075, 0.018, 8, 18, arco)), M.boca);
        boca.position.set(0, -0.285, F + 0.002);
        boca.rotation.z = Math.PI * 1.5 - arco / 2;
        c.add(boca);

        /* cabelo: uma peça só, montada uma vez e usada por todos */
        c.add(new THREE.Mesh(geo("cabelo", () => fundirGrupo(montarCabelo())), M.cabelo));

        this.montarBone(c, M);
    }

    /* Boné azul-marinho no formato de boné de treinador: copa alta e
       redonda que desce até a testa, aba comprida em "D" curvada para
       baixo, botão em cima e o GR bordado em dourado */
    montarBone(c, M) {
        const B = BONE;
        const bone = this.bone = grupo(c, 0, 0.22, -0.03);
        bone.rotation.x = 0.03;
        bone.add(new THREE.Mesh(geo("copa", () => cupula(B)), M.bone));
        peca(bone, M.bone, [0.1, 0.045, 0.1], 0.02, [0, B.ry - 0.006, 0]);
        const aba = new THREE.Mesh(geo("aba", () => geoAba(1.2, 0.62, 0.065, 0.42, 0.035)), M.boneAba);
        aba.position.set(0, 0.012, 0.44);
        aba.rotation.x = 0.03;
        bone.add(aba);
        bone.add(new THREE.Mesh(geo("logo", () => decalNaCupula(B, 0, 0.27, 0.18, 0.2)), M.bordado));
    }

    montarBraco(tronco, lado, M) {
        const ombro = grupo(tronco, lado * 0.58, 1.0, 0);
        peca(ombro, M.camiseta, [0.33, 0.5, 0.37], 0.1, [0, -0.1, 0]);
        peca(ombro, M.pele, [0.25, 0.3, 0.27], 0.07, [0, -0.42, 0]);
        const cotovelo = grupo(ombro, 0, -0.5, 0);
        peca(cotovelo, M.pele, [0.24, 0.36, 0.26], 0.07, [0, -0.15, 0]);
        const mao = peca(cotovelo, M.pele, [0.28, 0.27, 0.28], 0.09, [0, -0.43, 0.01]);
        peca(cotovelo, M.pele, [0.09, 0.14, 0.11], 0.04, [-lado * 0.13, -0.38, 0.08]);
        return { ombro, cotovelo, mao, lado };
    }

    montarPerna(quadril, lado, M) {
        const junta = grupo(quadril, lado * 0.2, -0.04, 0);
        peca(junta, M.calca, [0.36, 0.56, 0.42], 0.1, [0, -0.2, 0]);
        const joelho = grupo(junta, 0, -0.44, 0);
        peca(joelho, M.calca, [0.34, 0.48, 0.38], 0.09, [0, -0.2, 0]);
        const pe = grupo(joelho, 0, -0.44, 0.05);
        peca(pe, M.tenis, [0.37, 0.2, 0.56], 0.08, [0, 0.02, 0.06]);
        peca(pe, M.sola, [0.39, 0.07, 0.58], 0.03, [0, -0.095, 0.06]);
        return { junta, joelho, pe, lado };
    }

    /* ---------- Poses ---------- */
    posePadrao() {
        this.quadril.position.set(0, 1.05, 0);
        this.quadril.rotation.set(0, 0, 0);
        this.tronco.position.y = 0.06;
        this.tronco.rotation.set(0, 0, 0);
        for (const b of this.bracos) {
            b.ombro.rotation.set(0, 0, b.lado * 0.06);
            b.cotovelo.rotation.set(-0.1, 0, 0);
        }
        for (const p of this.pernas) {
            p.junta.rotation.set(0, 0, 0);
            p.joelho.rotation.set(0, 0, 0);
            p.pe.rotation.set(0, 0, 0);
        }
    }

    respirar(t, k = 1) {
        const r = Math.sin(t * 1.7);
        this.tronco.position.y = 0.06 + r * 0.008 * k;
        this.tronco.rotation.x += r * 0.01 * k;
        for (const b of this.bracos) b.ombro.rotation.z += b.lado * (0.01 + r * 0.012) * k;
    }

    andar(fase, k = 1) {
        const s = Math.sin(fase), c = Math.cos(fase);
        const [p1, p2] = this.pernas;
        p1.junta.rotation.x = -0.5 * s * k;
        p2.junta.rotation.x = 0.5 * s * k;
        p1.joelho.rotation.x = Math.max(0, c) * 0.75 * k;
        p2.joelho.rotation.x = Math.max(0, -c) * 0.75 * k;
        const [b1, b2] = this.bracos;
        b1.ombro.rotation.x = 0.45 * s * k;
        b2.ombro.rotation.x = -0.45 * s * k;
        b1.cotovelo.rotation.x = -0.1 - 0.25 * k;
        b2.cotovelo.rotation.x = -0.1 - 0.25 * k;
        this.quadril.position.y = 1.05 - 0.03 * k + Math.abs(c) * 0.05 * k;
        this.tronco.rotation.y = 0.07 * s * k;
    }

    sentar(k) {
        for (const p of this.pernas) {
            p.junta.rotation.x = -Math.PI / 2 * k;
            p.joelho.rotation.x = Math.PI / 2 * k;
            p.junta.rotation.z = p.lado * 0.04 * k;
        }
    }

    digitar(t, k = 1, parado = false) {
        for (const b of this.bracos) {
            const toque = parado ? 0 : Math.sin(t * 15 + (b.lado > 0 ? 2.2 : 0)) * 0.07;
            b.ombro.rotation.set(-0.88 * k, 0, lerp(b.lado * 0.06, -b.lado * 0.2, k));
            b.cotovelo.rotation.set(-0.1 - 0.62 * k + toque * k, 0, 0);
        }
    }

    puxar(k = 1) {
        for (const b of this.bracos) {
            b.ombro.rotation.set(-1.25 * k, 0, lerp(b.lado * 0.06, -b.lado * 0.22, k));
            b.cotovelo.rotation.set(-0.1 - 0.3 * k, 0, 0);
        }
        this.tronco.rotation.x = -0.16 * k;
    }

    segurarCorda(lado, k = 1) {
        const b = this.bracos.find((x) => x.lado === lado);
        b.ombro.rotation.set(-0.25 * k, 0, lado * (0.06 + 0.34 * k));
        b.cotovelo.rotation.set(-0.1 - 0.25 * k, 0, 0);
    }

    /* ---------- Rosto: olhar e piscar ---------- */
    olharPara(alvoMundo, dt, velocidade = 6) {
        if (alvoMundo) {
            this.pescoco.updateWorldMatrix(true, false);
            const local = this.pescoco.worldToLocal(this._v.copy(alvoMundo)).sub(this.cabeca.position);
            const yawAlvo = limitar(Math.atan2(local.x, local.z), -0.8, 0.8);
            const pitchAlvo = limitar(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.42, 0.36);
            this.yaw = amortecer(this.yaw, yawAlvo, velocidade, dt);
            this.pitch = amortecer(this.pitch, pitchAlvo, velocidade, dt);
        }
        this.cabeca.rotation.set(this.pitch, this.yaw, 0);
        this.tronco.rotation.y += this.yaw * 0.12;
        /* os olhos também correm um pouco para o lado do olhar */
        for (const o of this.olhos) {
            o.position.x = o.userData.base.x + this.yaw * 0.03;
            o.position.y = o.userData.base.y - this.pitch * 0.035;
        }
    }

    piscar(dt) {
        if (!reduzir()) {
            this.proximaPiscada -= dt;
            if (this.proximaPiscada <= 0) {
                this.piscada = 0.15;
                this.proximaPiscada = 2.2 + Math.random() * 3.6;
            }
            if (this.piscada > 0) this.piscada = Math.max(0, this.piscada - dt);
        }
        const fechado = this.piscada > 0 ? Math.sin((this.piscada / 0.15) * Math.PI) : 0;
        for (const o of this.olhos) o.scale.y = 1 - fechado * 0.9;
    }

    posicaoDaMao(lado, destino) {
        return this.bracos.find((b) => b.lado === lado).mao.getWorldPosition(destino);
    }
}

/* ============================================================
   Palco: renderizador + cena + câmera de um <canvas>
   ============================================================ */
function criarAmbiente(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const amb = new THREE.Scene();
    const caixa = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: new THREE.Color(0.11, 0.095, 0.08) }));
    caixa.scale.set(12, 8, 12);
    amb.add(caixa);
    const painel = (cor, forca, x, y, z, sx, sy, sz) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(forca) }));
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        amb.add(m);
    };
    painel("#fff4e2", 6, 0, 3.9, 0, 5, 0.1, 5);
    painel("#ffe7c4", 3, -5.9, 1.2, 1.5, 0.1, 3, 4);
    painel("#c9a961", 5, 5.9, 1.8, -1.5, 0.1, 2.5, 4);
    painel("#ffffff", 2.4, 0, 1.5, 5.9, 4, 2, 0.1);
    const textura = pmrem.fromScene(amb, 0.035).texture;
    pmrem.dispose();
    amb.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return textura;
}

class Palco {
    constructor(canvas, op = {}) {
        this.canvas = canvas;
        this.caixa = canvas.parentElement;
        const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
        r.setClearColor(0x000000, 0);
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.toneMappingExposure = 1.0;
        if (op.sombras) {
            r.shadowMap.enabled = true;
            r.shadowMap.type = THREE.PCFShadowMap;
        }
        this.cena = new THREE.Scene();
        this.cena.environment = criarAmbiente(r);
        this.cena.environmentIntensity = 0.5;
        this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
        this.largura = 0;
        this.altura = 0;
        this.visivel = false;
        this.pronto = false;
        this.perdido = false;
        this.desenhou = false;
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.perdido = true; });
        if ("ResizeObserver" in window) new ResizeObserver(() => this.medir()).observe(this.caixa);
    }

    medir() {
        const l = Math.max(1, this.caixa.clientWidth);
        const a = Math.max(1, this.caixa.clientHeight);
        if (l === this.largura && a === this.altura) return;
        this.largura = l;
        this.altura = a;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, l < 760 ? 1.5 : 1.75));
        this.renderer.setSize(l, a, false);
        this.camera.aspect = l / a;
        this.camera.updateProjectionMatrix();
        if (this.aoMedir) this.aoMedir(l, a);
        acordar();
    }

    preparar() {
        this.medir();
        const fim = () => { this.pronto = true; acordar(); };
        if (this.renderer.compileAsync) this.renderer.compileAsync(this.cena, this.camera).then(fim, fim);
        else fim();
    }

    desenhar() {
        if (this.perdido) return;
        this.renderer.render(this.cena, this.camera);
        if (!this.desenhou) {
            this.desenhou = true;
            this.canvas.classList.add("desenhado");
        }
    }
}

/* Luzes: chave quente (com sombra), contraluz dourada que contorna a
   camiseta preta no fundo escuro e preenchimento. O tema claro
   suaviza o dourado. */
function luzes(cena, op = {}) {
    const hemi = new THREE.HemisphereLight("#fff4e6", "#1b1612", 0.8);
    const chave = new THREE.DirectionalLight("#fff1dc", 2.4);
    chave.position.set(-3.5, 6.5, 5.5);
    const borda1 = new THREE.DirectionalLight("#e8c987", 2.8);
    borda1.position.set(-4.5, 3.5, -4.5);
    const borda2 = new THREE.DirectionalLight("#c9a961", 2.4);
    borda2.position.set(4.5, 4, -4);
    const preench = new THREE.DirectionalLight("#ffe9cc", 0.55);
    preench.position.set(4, 1.5, 5);
    cena.add(hemi, chave, borda1, borda2, preench);

    if (op.sombra) {
        const alvo = op.alvo || new THREE.Vector3(0, 1, 0);
        const meio = op.tamanho || 6;
        chave.castShadow = true;
        chave.shadow.mapSize.set(1024, 1024);
        const s = chave.shadow.camera;
        s.left = -meio; s.right = meio; s.top = meio; s.bottom = -meio; s.near = 0.5; s.far = 30;
        chave.shadow.bias = -0.0004;
        chave.shadow.normalBias = 0.02;
        chave.shadow.radius = 4;
        chave.position.add(alvo);
        chave.target.position.copy(alvo);
        cena.add(chave.target);
    }

    return {
        ajustar(claro) {
            hemi.intensity = claro ? 1.35 : 0.8;
            hemi.groundColor.set(claro ? "#d8cfbf" : "#1b1612");
            chave.intensity = claro ? 2.7 : 2.4;
            borda1.intensity = claro ? 1.1 : 2.8;
            borda2.intensity = claro ? 0.9 : 2.4;
            preench.intensity = claro ? 0.9 : 0.55;
        }
    };
}

/* Chão: só a sombra e uma poça de luz (o canvas é transparente,
   então o fundo é o da própria página) */
function chao(cena, raio = 4.2) {
    const sombra = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.45 }));
    sombra.rotation.x = -Math.PI / 2;
    sombra.receiveShadow = true;
    cena.add(sombra);
    const luz = new THREE.Mesh(new THREE.PlaneGeometry(raio * 2, raio * 2),
        new THREE.MeshBasicMaterial({ map: texturaLuz(), transparent: true, depthWrite: false, color: "#d8bf86", opacity: 0.2 }));
    luz.rotation.x = -Math.PI / 2;
    luz.position.y = 0.002;
    luz.renderOrder = -1;
    cena.add(luz);
    return {
        luz,
        ajustar(claro) {
            sombra.material.opacity = claro ? 0.22 : 0.45;
            luz.material.opacity = claro ? 0.0 : 0.2;
        }
    };
}

/* ============================================================
   Laço de desenho: só roda com alguma cena visível
   ============================================================ */
const palcos = [];
let rodando = false;
let anterior = 0;

function laco(agora) {
    const dt = Math.min(0.1, Math.max(0, (agora - anterior) / 1000));
    anterior = agora;
    let algum = false;
    if (!document.hidden) {
        for (const p of palcos) {
            if (p.visivel && p.pronto && !p.perdido) {
                p.quadro(dt, agora / 1000);
                algum = true;
            }
        }
    }
    if (algum) requestAnimationFrame(laco);
    else rodando = false;
}

function acordar() {
    if (rodando) return;
    rodando = true;
    anterior = performance.now();
    requestAnimationFrame(laco);
}

document.addEventListener("visibilitychange", () => { if (!document.hidden) acordar(); });

function observar(elemento, palco, aoMudar) {
    new IntersectionObserver((entradas) => {
        for (const e of entradas) {
            palco.visivel = e.isIntersecting;
            if (aoMudar) aoMudar(e);
        }
        acordar();
    }, { threshold: [0, 0.3, 0.6] }).observe(elemento);
}

/* Mouse: posição na tela. No toque não há mouse; o boneco olha
   para quem está vendo, com um balanço leve. */
const ponteiro = { x: 0, y: 0, ativo: false, quando: -1e9 };
window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    ponteiro.x = e.clientX;
    ponteiro.y = e.clientY;
    ponteiro.ativo = true;
    ponteiro.quando = performance.now();
}, { passive: true });

const raio = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const plano = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

function alvoDoPonteiro(palco, zPlano, destino) {
    if (!ponteiro.ativo) return null;
    const r = palco.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.set(((ponteiro.x - r.left) / r.width) * 2 - 1, -((ponteiro.y - r.top) / r.height) * 2 + 1);
    raio.setFromCamera(ndc, palco.camera);
    plano.constant = -zPlano;
    return raio.ray.intersectPlane(plano, destino);
}

/* ============================================================
   Cena 1: busto na home e no Sobre
   ============================================================ */
function cenaBusto(canvas) {
    const palco = new Palco(canvas, { sombras: true });
    const b = new Boneco();
    palco.cena.add(b.raiz);
    const iluminacao = luzes(palco.cena, { sombra: true, alvo: new THREE.Vector3(0, 2.5, 0), tamanho: 2.4 });
    const alvo = new THREE.Vector3();
    let xCss = -1;

    palco.ajustarTema = (claro) => {
        iluminacao.ajustar(claro);
        palco.renderer.toneMappingExposure = claro ? 1.05 : 1.0;
    };

    palco.quadro = (dt, t) => {
        const aspecto = palco.largura / palco.altura;
        const retrato = aspecto < 0.85;
        const s = suave(window.scrollY / Math.max(1, window.innerHeight));

        /* Enquadramento: na home ele fica no meio; no Sobre vai para
           a esquerda (no celular sobe e diminui) */
        const A = retrato ? { x: 0.5, R: 5.0, topo: 0.47 } : { x: 0.485, R: 3.4, topo: 0.13 };
        const B = retrato ? { x: 0.5, R: 6.0, topo: 0.1 } : { x: 0.26, R: 3.65, topo: 0.19 };
        const x = lerp(A.x, B.x, s);
        const R = lerp(A.R, B.R, s);
        const topo = lerp(A.topo, B.topo, s);
        const d = 9;
        const cam = palco.camera;
        cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(R / 2 / d));
        const cy = 3.8 + topo * R - R / 2;
        const cx = -(x - 0.5) * R * aspecto;
        /* um pouco de cima, para a aba do boné aparecer */
        cam.position.set(cx, cy + 1.3, d);
        cam.lookAt(cx, cy, 0);
        cam.updateProjectionMatrix();

        if (Math.abs(x - xCss) > 0.001) {
            xCss = x;
            palco.caixa.style.setProperty("--busto-x", (x * 100).toFixed(1) + "%");
        }

        b.posePadrao();
        b.raiz.rotation.y = Math.atan2(cx, d) * 0.6 + s * 0.12;
        if (!reduzir()) b.respirar(t);

        let olhar = alvoDoPonteiro(palco, 3, alvo);
        if (!olhar) {
            /* sem mouse: olha para a câmera, e no Sobre para o texto */
            alvo.set(cx + Math.sin(t * 0.45) * 0.7 + s * (retrato ? 0 : 3.2), cy + 0.25 + Math.sin(t * 0.6) * 0.25 - (retrato ? s * 2 : 0), d);
            olhar = alvo;
        }
        b.olharPara(olhar, dt);
        b.piscar(dt);
        palco.desenhar();
    };

    palco.preparar();
    return palco;
}

/* ============================================================
   Cena 2: mesa ("O que eu faço")
   ============================================================ */
/* A = onde fica o banquinho e para onde ele olha sentado */
function montarMesa(cena, A) {
    const M = materiais();
    const g = new THREE.Group();
    cena.add(g);
    const malha = (pai, geometria, material, x, y, z) => {
        const m = new THREE.Mesh(geometria, material);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        pai.add(m);
        return m;
    };

    /* tampo branco, gaveteiro à esquerda e pernas pretas à direita */
    malha(g, caixaArredondada(4.0, 0.09, 1.7, 0.04, 2), M.branco, 0, 1.28, -0.1);
    malha(g, caixaArredondada(0.92, 1.24, 1.54, 0.05, 2), M.branco, -1.48, 0.62, -0.1);
    [0.42, 0.86].forEach((y) => {
        malha(g, new THREE.BoxGeometry(0.82, 0.012, 0.01), M.grafite, -1.48, y, 0.672);
        const puxador = malha(g, new THREE.CapsuleGeometry(0.018, 0.2, 4, 8), M.ouro, -1.48, y + 0.13, 0.69);
        puxador.rotation.z = Math.PI / 2;
    });
    [[1.88, -0.84], [1.88, 0.64]].forEach(([x, z]) => {
        malha(g, caixaArredondada(0.07, 1.24, 0.07, 0.015, 1), M.preto, x, 0.62, z);
    });
    malha(g, caixaArredondada(0.06, 0.06, 1.48, 0.015, 1), M.preto, 1.88, 0.1, -0.1);

    /* monitor na frente dele, um pouco para a direita, virado para ele */
    const monitor = new THREE.Group();
    monitor.position.set(0.5, 1.325, -0.3);
    monitor.rotation.y = Math.atan2(A.x - 0.5, A.z + 0.3);
    g.add(monitor);
    malha(monitor, caixaArredondada(1.3, 0.78, 0.06, 0.035, 2), M.preto, 0, 0.6, 0);
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.68), new THREE.MeshStandardMaterial({
        map: texturaTela(), emissive: "#ffffff", roughness: 0.35
    }));
    tela.material.emissiveMap = tela.material.map;
    tela.material.emissiveIntensity = 0.9;
    tela.position.set(0, 0.6, 0.032);
    monitor.add(tela);
    malha(monitor, caixaArredondada(0.09, 0.26, 0.06, 0.02, 1), M.preto, 0, 0.15, -0.06);
    malha(monitor, caixaArredondada(0.42, 0.035, 0.28, 0.015, 1), M.preto, 0, 0.018, -0.05);
    const brilhoTela = new THREE.PointLight("#ffd79c", 0.9, 3.4, 2);
    brilhoTela.position.set(0, 0.6, 0.4);
    monitor.add(brilhoTela);

    /* teclado (com algumas teclas douradas) bem na frente dele, e o mouse */
    const frente = new THREE.Vector3(Math.sin(A.yaw), 0, Math.cos(A.yaw));
    const lado = new THREE.Vector3(Math.cos(A.yaw), 0, -Math.sin(A.yaw));
    const teclado = new THREE.Group();
    teclado.position.set(A.x + frente.x * 0.68, 1.325, A.z + frente.z * 0.68);
    teclado.rotation.y = A.yaw;
    g.add(teclado);
    malha(teclado, caixaArredondada(0.8, 0.04, 0.28, 0.015, 1), M.grafite, 0, 0, 0);
    const colunas = 14, linhas = 4;
    const teclas = new THREE.InstancedMesh(caixaArredondada(0.042, 0.024, 0.042, 0.008, 1), M.tecla, colunas * linhas);
    const m4 = new THREE.Matrix4();
    const cinza = new THREE.Color("#3a3a42");
    const dourada = new THREE.Color("#c9a961");
    let i = 0;
    for (let l = 0; l < linhas; l++) {
        for (let c = 0; c < colunas; c++) {
            m4.makeTranslation(-0.34 + c * 0.052, 0.026, -0.085 + l * 0.056);
            teclas.setMatrixAt(i, m4);
            teclas.setColorAt(i, (l === 1 && c === 13) || (l === 3 && (c === 0 || c === 13)) ? dourada : cinza);
            i++;
        }
    }
    teclas.castShadow = true;
    teclado.add(teclas);
    const mouse = malha(g, caixaArredondada(0.1, 0.05, 0.16, 0.02, 1), M.grafite,
        teclado.position.x + lado.x * 0.6, 1.345, teclado.position.z + lado.z * 0.6);
    mouse.rotation.y = A.yaw;

    /* caneca dourada */
    const caneca = new THREE.Group();
    caneca.position.set(-1.45, 1.325, 0.32);
    g.add(caneca);
    malha(caneca, new THREE.CylinderGeometry(0.09, 0.085, 0.2, 24), M.ouro, 0, 0.1, 0);
    malha(caneca, new THREE.CylinderGeometry(0.078, 0.078, 0.01, 24), M.grafite, 0, 0.196, 0);
    const alca = malha(caneca, new THREE.TorusGeometry(0.055, 0.017, 8, 18), M.ouro, 0.095, 0.1, 0);
    alca.rotation.y = Math.PI / 2;

    /* banquinho */
    const banco = new THREE.Group();
    banco.position.set(A.x, 0, A.z);
    g.add(banco);
    malha(banco, caixaArredondada(0.6, 0.1, 0.6, 0.04, 2), M.assento, 0, 0.41, 0);
    malha(banco, new THREE.CylinderGeometry(0.035, 0.035, 0.38, 12), M.cromo, 0, 0.2, 0);
    malha(banco, new THREE.CylinderGeometry(0.24, 0.26, 0.03, 28), M.cromo, 0, 0.015, 0);

    g.updateMatrixWorld(true);
    const alvoTela = new THREE.Vector3();
    tela.getWorldPosition(alvoTela);
    return { grupo: g, tela, alvoTela };
}

function cenaMesa(canvas, secao) {
    const palco = new Palco(canvas, { sombras: true });
    const cena = palco.cena;
    const iluminacao = luzes(cena, { sombra: true });
    const piso = chao(cena, 4.8);

    /* sentado no banquinho, de frente para a mesa e um pouco virado
       para o monitor; antes de sentar ele para logo atrás do banco */
    const A = { x: -0.45, z: -1.2, yaw: -0.25 };
    const mesa = montarMesa(cena, A);
    const b = new Boneco();
    cena.add(b.raiz);

    const SENTADO = new THREE.Vector3(A.x, -0.43, A.z);
    const FIM = new THREE.Vector3(A.x - Math.sin(A.yaw) * 0.45, 0, A.z - Math.cos(A.yaw) * 0.45);
    const VELOCIDADE = 2.8;
    /* ele entra andando de lado em relação à câmera (assim não cresce
       nem diminui na tela); "caminho" aponta para a direita da tela */
    const caminho = new THREE.Vector3(1, 0, 0);
    let yawCaminho = Math.PI / 2;
    let distancia = 6;
    let estado = "fora";
    let tempo = 0;
    let fase = 0;
    let andado = 0;
    const alvo = new THREE.Vector3();
    const temp = new THREE.Vector3();
    const paraCamera = new THREE.Vector3();

    function noCaminho(d, destino) {
        return destino.copy(FIM).addScaledVector(caminho, -d);
    }

    function reiniciar() {
        estado = "fora";
        tempo = 0;
        b.posePadrao();
        noCaminho(distancia, b.raiz.position);
        b.raiz.rotation.y = yawCaminho;
    }

    function sentarDeVez() {
        estado = "digitando";
        tempo = 0;
        b.posePadrao();
        b.raiz.position.copy(SENTADO);
        b.raiz.rotation.y = A.yaw;
    }

    palco.ajustarTema = (claro) => {
        iluminacao.ajustar(claro);
        piso.ajustar(claro);
        palco.renderer.toneMappingExposure = claro ? 1.05 : 1.0;
    };

    /* Câmera de cima, de três quartos. No computador o canvas cobre a
       seção inteira, então a mesa vai para a coluna do meio. */
    palco.aoMedir = (l, a) => {
        const aspecto = l / a;
        const largo = l >= 981 && aspecto > 1.2;
        const cam = palco.camera;
        cam.fov = 26;
        const direcao = new THREE.Vector3(-0.34, 0.42, 0.84).normalize();
        const centro = new THREE.Vector3(0, 1.2, -0.5);
        const raioCena = 2.75;
        const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
        const fracV = largo ? 0.64 : 0.86;
        const fracH = largo ? 0.36 : 0.92;
        const dist = Math.max(raioCena / (fracV * tanV), raioCena / (fracH * tanV * aspecto));
        cam.position.copy(centro).addScaledVector(direcao, dist);
        cam.lookAt(centro);
        if (largo) cam.setViewOffset(l, a, (0.5 - 0.465) * l, 0, l, a);
        else cam.clearViewOffset();
        cam.updateProjectionMatrix();
        /* direita da tela no chão, e o ponto de partida fora da tela */
        caminho.set(direcao.z, 0, -direcao.x).normalize();
        yawCaminho = Math.atan2(caminho.x, caminho.z);
        distancia = Math.min(10, dist * tanV * aspecto + 1.4);
        if (estado === "fora") reiniciar();
    };

    observar(secao, palco, (e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.3 && estado === "fora") {
            if (reduzir()) sentarDeVez();
            else { estado = "andando"; tempo = 0; fase = 0; andado = 0; }
        }
        if (!e.isIntersecting && estado !== "fora" && !reduzir()) reiniciar();
    });

    palco.quadro = (dt, t) => {
        tempo += dt;
        b.posePadrao();
        let olhar = null;

        if (estado === "fora") {
            noCaminho(distancia, b.raiz.position);
            b.raiz.rotation.y = yawCaminho;
        } else if (estado === "andando") {
            const duracao = distancia / VELOCIDADE;
            const k = limitar(tempo / duracao, 0, 1);
            const percorrido = distancia * (1 - Math.pow(1 - k, 1.4));
            fase += (percorrido - andado) * 3.6;
            andado = percorrido;
            noCaminho(distancia - percorrido, b.raiz.position);
            b.raiz.rotation.y = yawCaminho;
            b.andar(fase, k > 0.92 ? (1 - k) / 0.08 : 1);
            /* olha para a frente e um pouco para quem está vendo */
            paraCamera.copy(palco.camera.position).sub(b.raiz.position).setY(0).normalize();
            olhar = temp.copy(b.raiz.position).addScaledVector(caminho, 2.5).addScaledVector(paraCamera, 1.5);
            olhar.y = 2.6;
            if (k >= 1) { estado = "virando"; tempo = 0; }
        } else if (estado === "virando") {
            const k = suave(tempo / 0.5);
            b.raiz.rotation.y = lerp(yawCaminho, A.yaw, k);
            b.raiz.position.copy(FIM);
            olhar = temp.copy(mesa.alvoTela).setY(mesa.alvoTela.y + 0.3);
            if (tempo >= 0.5) { estado = "sentando"; tempo = 0; }
        } else if (estado === "sentando") {
            const k = suave(tempo / 0.75);
            b.raiz.position.lerpVectors(FIM, SENTADO, k);
            b.raiz.rotation.y = A.yaw;
            b.sentar(k);
            b.digitar(t, k, true);
            olhar = temp.copy(mesa.alvoTela).setY(mesa.alvoTela.y + 0.3);
            if (tempo >= 0.75) { estado = "digitando"; tempo = 0; }
        }

        if (estado === "digitando") {
            b.raiz.position.copy(SENTADO);
            b.raiz.rotation.y = A.yaw;
            b.sentar(1);
            b.digitar(t, 1, reduzir());
            /* olha para a tela e, de vez em quando, para quem está vendo
               (ou para o mouse, se ele estiver mexendo) */
            const recente = performance.now() - ponteiro.quando < 1800;
            const doMouse = recente ? alvoDoPonteiro(palco, 0.8, alvo) : null;
            if (doMouse) olhar = doMouse;
            else if (tempo % 7 > 4.3) olhar = temp.copy(palco.camera.position);
            else olhar = temp.copy(mesa.alvoTela).setY(mesa.alvoTela.y + 0.3);
        }

        if (!reduzir()) b.respirar(t, estado === "andando" ? 0.3 : 1);
        b.olharPara(olhar || temp.copy(palco.camera.position), dt, 5);
        b.piscar(dt);
        palco.desenhar();
    };

    reiniciar();
    palco.preparar();
    return palco;
}

/* ============================================================
   Cena 3: dupla puxando os cubos ("Em números")
   ============================================================ */
function cenaDuo(canvas, secao) {
    const palco = new Palco(canvas, { sombras: true });
    const cena = palco.cena;
    const M = materiais();
    const iluminacao = luzes(cena, { sombra: true });
    const piso = chao(cena, 6);

    const bonecos = [new Boneco(), new Boneco()];
    bonecos.forEach((b) => cena.add(b.raiz));

    const fazerCubo = (material, textura) => {
        const grupo = new THREE.Group();
        const corpo = new THREE.Mesh(geo("cubo", () => caixaArredondada(2, 2, 2, 0.32, 4)), material);
        corpo.castShadow = true;
        corpo.receiveShadow = true;
        grupo.add(corpo);
        const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35), new THREE.MeshStandardMaterial({
            map: textura, transparent: true, roughness: 0.4, metalness: 0.1,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }));
        decal.position.z = 1.003;
        grupo.add(decal);
        cena.add(grupo);
        return grupo;
    };
    const cubos = [fazerCubo(M.cuboOuro, texturaCodigo()), fazerCubo(M.cuboPreto, texturaMaleta())];

    const cordas = [0, 1].map(() => {
        const m = new THREE.Mesh(new THREE.BufferGeometry(), M.corda);
        m.castShadow = true;
        cena.add(m);
        return m;
    });

    let layout = { s: 1, h: 0.78 };
    let estado = "espera";
    let tempo = 0;
    const DURACAO_PUXAR = 2.6;
    const DURACAO_VIRAR = 0.7;
    const alvo = new THREE.Vector3();
    const temp = new THREE.Vector3();
    const mao = new THREE.Vector3();
    const mao2 = new THREE.Vector3();
    const ponta = new THREE.Vector3();

    function posicoes(k) {
        /* k = 0 no começo (longe), 1 no lugar final */
        const { s, h } = layout;
        const xFinal = 1.6 * s;
        const xInicio = 4.4 * s;
        const cuboFinal = 4.1 * s;
        const x = lerp(xInicio, xFinal, k);
        return { boneco: x, cubo: cuboFinal + (x - xFinal), h };
    }

    function refazerCorda(corda, de, ate, folga) {
        const meio = de.clone().lerp(ate, 0.5);
        meio.y -= folga;
        const curva = new THREE.CatmullRomCurve3([de.clone(), meio, ate.clone()]);
        corda.geometry.dispose();
        corda.geometry = new THREE.TubeGeometry(curva, 24, 0.026, 6, false);
    }

    palco.ajustarTema = (claro) => {
        iluminacao.ajustar(claro);
        piso.ajustar(claro);
        palco.renderer.toneMappingExposure = claro ? 1.05 : 1.0;
    };

    palco.aoMedir = (l, a) => {
        const aspecto = l / a;
        layout = aspecto < 1.6 ? { s: 0.8, h: 0.62 } : { s: 1, h: 0.78 };
        cubos.forEach((c) => c.scale.setScalar(layout.h));
        const cam = palco.camera;
        cam.fov = 24;
        const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
        /* os cubos ficam perto das bordas, em cima dos números */
        const largura = Math.max((4.1 * layout.s) / (aspecto < 1.6 ? 0.36 : 0.31), 4.9 * aspecto);
        const dist = largura / 2 / (tanV * aspecto);
        cam.position.set(0, 1.6 + dist * 0.2, dist);
        cam.lookAt(0, 1.5, 0);
        cam.updateProjectionMatrix();
        piso.luz.scale.setScalar(layout.s);
    };

    observar(secao, palco, (e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.3 && estado === "espera") {
            estado = reduzir() ? "pronto" : "puxando";
            tempo = 0;
        }
    });

    palco.quadro = (dt, t) => {
        tempo += dt;
        let kPuxar = 0;
        let kVirar = 0;
        if (estado === "puxando") {
            kPuxar = suave(tempo / DURACAO_PUXAR);
            if (tempo >= DURACAO_PUXAR) { estado = "virando"; tempo = 0; }
        } else if (estado === "virando") {
            kPuxar = 1;
            kVirar = suave(tempo / DURACAO_VIRAR);
            if (tempo >= DURACAO_VIRAR) { estado = "pronto"; tempo = 0; }
        } else if (estado === "pronto") {
            kPuxar = 1;
            kVirar = 1;
        }

        const p = posicoes(kPuxar);
        const recente = performance.now() - ponteiro.quando < 2500;
        const doMouse = recente ? alvoDoPonteiro(palco, 2.5, alvo) : null;

        bonecos.forEach((b, i) => {
            const lado = i === 0 ? -1 : 1;           // -1 = esquerda da tela
            b.posePadrao();
            b.raiz.position.set(lado * p.boneco, 0, 0);
            const cubo = cubos[i];
            cubo.position.set(lado * p.cubo, p.h, 0);

            const andando = estado === "puxando" && kPuxar < 0.995;
            /* de costas para o centro, olhando para o cubo, depois vira */
            b.raiz.rotation.y = lerp(lado * Math.PI / 2, 0, kVirar);
            if (kVirar < 1) {
                b.puxar(1 - kVirar);
                if (andando) {
                    const fase = -(4.4 - 1.6) * layout.s * kPuxar * 3.6;
                    b.andar(fase, 1);
                    b.puxar(1);
                    cubo.rotation.z = Math.sin(t * 9 + i) * 0.03;
                    cubo.position.y = p.h + Math.abs(Math.sin(t * 9 + i)) * 0.03;
                }
            }
            if (kVirar > 0) b.segurarCorda(lado, kVirar);
            if (kVirar >= 1) cubo.rotation.z = 0;
            if (!reduzir()) b.respirar(t + i * 1.3, kVirar);

            /* corda: das mãos até a face do cubo virada para ele */
            b.raiz.updateMatrixWorld(true);
            if (kVirar < 0.5) {
                b.posicaoDaMao(-1, mao);
                b.posicaoDaMao(1, mao2);
                mao.lerp(mao2, 0.5);
            } else {
                b.posicaoDaMao(lado, mao);
            }
            ponta.set(cubo.position.x - lado * p.h * 0.98, p.h * 0.85, 0.0);
            refazerCorda(cordas[i], mao, ponta, kVirar > 0 ? lerp(0.08, 0.3, kVirar) : 0.06);

            let olhar;
            if (kVirar < 1) olhar = temp.set(cubo.position.x, 2.2, 0.5);
            else if (doMouse) olhar = doMouse;
            else olhar = temp.set(palco.camera.position.x + Math.sin(t * 0.5 + i * 2) * 1.2, palco.camera.position.y - 1, palco.camera.position.z);
            b.olharPara(olhar, dt, kVirar < 1 ? 8 : 5);
            b.piscar(dt);
        });

        palco.desenhar();
    };

    palco.preparar();
    return palco;
}

/* ============================================================
   Início
   ============================================================ */
function iniciar() {
    const canvasBusto = document.getElementById("cena-busto");
    const canvasMesa = document.getElementById("cena-mesa");
    const canvasDuo = document.getElementById("cena-duo");
    const intro = document.querySelector(".intro");
    const secaoFaco = document.getElementById("o-que-eu-faco");
    const secaoNumeros = document.getElementById("numeros");

    const temaAgora = () => palcos.forEach((p) => p.ajustarTema && p.ajustarTema(temaClaro()));
    new MutationObserver(() => { temaAgora(); acordar(); })
        .observe(raiz, { attributes: true, attributeFilter: ["data-theme"] });

    const registrar = (palco) => {
        palcos.push(palco);
        if (palco.ajustarTema) palco.ajustarTema(temaClaro());
        return palco;
    };

    if (canvasBusto && intro) {
        const busto = registrar(cenaBusto(canvasBusto));
        observar(intro, busto);
    }

    /* As outras cenas só são montadas quando a seção chega perto */
    const montarPerto = (elemento, montar) => {
        if (!elemento) return;
        const io = new IntersectionObserver((entradas) => {
            if (!entradas[0].isIntersecting) return;
            io.disconnect();
            try {
                registrar(montar());
            } catch (erro) {
                console.error(erro);
            }
        }, { rootMargin: "120% 0px" });
        io.observe(elemento);
    };

    if (canvasMesa && secaoFaco) montarPerto(secaoFaco, () => cenaMesa(canvasMesa, secaoFaco));
    if (canvasDuo && secaoNumeros) montarPerto(secaoNumeros, () => cenaDuo(canvasDuo, secaoNumeros));
}

if (temWebGL()) {
    try {
        iniciar();
    } catch (erro) {
        console.error(erro);
        raiz.classList.add("sem-3d");
    }
} else {
    raiz.classList.add("sem-3d");
}

/* ============================================================
   Guilherme Rezende de Sá | Portfólio
   Carregado com <script src="java.js" defer>. O boneco 3D fica
   no boneco.js, que é independente deste arquivo.
   ============================================================ */

(function () {
    "use strict";

    var raiz = document.documentElement;
    var movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)");

    function reduzirMovimento() { return movimentoReduzido.matches; }
    function idiomaAtual() { return raiz.lang === "en" || raiz.lang === "es" ? raiz.lang : "pt"; }
    function limitar(v, min, max) { return Math.min(max, Math.max(min, v)); }
    function doisDigitos(n) { return String(n).padStart(2, "0"); }

    /* ========================================================
       Textos que o CSS não alcança: aria-label, meta description
       e o título da aba. O português vem no HTML; o inglês e o
       espanhol ficam em data-en-* e data-es-*. Na primeira troca
       o português é guardado em data-pt-*.
       ======================================================== */
    function traduzirAtributos(idioma) {
        ["aria-label", "content", "alt"].forEach(function (attr) {
            document.querySelectorAll("[data-en-" + attr + "]").forEach(function (el) {
                if (!el.hasAttribute("data-pt-" + attr)) {
                    el.setAttribute("data-pt-" + attr, el.getAttribute(attr) || "");
                }
                el.setAttribute(attr, el.getAttribute("data-" + idioma + "-" + attr));
            });
        });

        var titulo = document.querySelector("title[data-en]");
        if (titulo) {
            if (!titulo.dataset.pt) titulo.dataset.pt = titulo.textContent;
            document.title = titulo.dataset[idioma] || titulo.dataset.pt;
        }
    }

    /* Rótulo que muda com o estado (tema, menu): grava as três
       línguas e aplica a atual */
    function rotular(el, pt, en, es) {
        if (!el) return;
        var textos = { pt: pt, en: en, es: es };
        el.setAttribute("data-pt-aria-label", pt);
        el.setAttribute("data-en-aria-label", en);
        el.setAttribute("data-es-aria-label", es);
        el.setAttribute("aria-label", textos[idiomaAtual()]);
    }

    /* ========================================================
       Totais por empresa (nas abas e na carreira). Incluiu ou
       tirou um projeto no HTML, eles se ajustam sozinhos. Os
       cartões não têm número: a ordem é a do HTML.
       ======================================================== */
    var projetos = Array.prototype.slice.call(document.querySelectorAll(".projeto"));

    document.querySelectorAll("[data-contar-grupo]").forEach(function (el) {
        var total = document.querySelectorAll('.projeto[data-grupo="' + el.dataset.contarGrupo + '"]').length;
        el.textContent = el.hasAttribute("data-dois-digitos") ? doisDigitos(total) : String(total);
    });

    /* ========================================================
       Idioma PT/EN/ES. O idioma inicial é decidido no <head>; os
       textos visíveis trocam pelo CSS (data-lang).
       ======================================================== */
    var botoesIdioma = document.querySelectorAll("[data-set-lang]");
    var aoMudarIdioma = [];

    function aplicarIdioma(idioma) {
        if (idioma !== "en" && idioma !== "es") idioma = "pt";
        raiz.lang = idioma === "pt" ? "pt-br" : idioma;
        traduzirAtributos(idioma);
        botoesIdioma.forEach(function (botao) {
            botao.setAttribute("aria-pressed", String(botao.dataset.setLang === idioma));
        });
        aoMudarIdioma.forEach(function (fn) { fn(idioma); });
    }

    botoesIdioma.forEach(function (botao) {
        botao.addEventListener("click", function () {
            var idioma = botao.dataset.setLang;
            aplicarIdioma(idioma);
            try { localStorage.setItem("idioma", idioma); } catch (e) { /* modo privado */ }

            /* Se chegou por um link com ?lang=, o link passa a refletir
               a escolha (senão um F5 desfaria a troca). */
            var url = new URL(location.href);
            if (url.searchParams.has("lang")) {
                url.searchParams.set("lang", idioma);
                history.replaceState(null, "", url);
            }
        });
    });

    /* ========================================================
       Tema claro/escuro (o <head> já aplicou o salvo)
       ======================================================== */
    var botaoTema = document.querySelector(".tema");
    var corDaBarra = document.querySelector('meta[name="theme-color"]');

    function temaAtual() { return raiz.getAttribute("data-theme") === "claro" ? "claro" : "escuro"; }

    function rotularTema() {
        if (temaAtual() === "claro") {
            rotular(botaoTema, "Mudar para o tema escuro", "Switch to dark theme", "Cambiar al tema oscuro");
        } else {
            rotular(botaoTema, "Mudar para o tema claro", "Switch to light theme", "Cambiar al tema claro");
        }
        if (corDaBarra) corDaBarra.setAttribute("content", temaAtual() === "claro" ? "#f5f3ee" : "#0a0a0b");
    }

    if (botaoTema) {
        botaoTema.addEventListener("click", function () {
            var novo = temaAtual() === "claro" ? "escuro" : "claro";
            raiz.setAttribute("data-theme", novo);
            try { localStorage.setItem("tema", novo); } catch (e) { /* modo privado */ }
            rotularTema();
        });
    }
    aoMudarIdioma.push(rotularTema);

    /* ========================================================
       Menu do celular
       ======================================================== */
    var botaoMenu = document.querySelector(".menu-botao");
    var menu = document.getElementById("menu");

    function rotularMenu(aberto) {
        if (aberto) rotular(botaoMenu, "Fechar menu", "Close menu", "Cerrar menú");
        else rotular(botaoMenu, "Abrir menu", "Open menu", "Abrir menú");
    }

    function abrirMenu(abrir) {
        raiz.classList.toggle("menu-aberto", abrir);
        if (botaoMenu) botaoMenu.setAttribute("aria-expanded", String(abrir));
        rotularMenu(abrir);
    }

    if (botaoMenu && menu) {
        botaoMenu.addEventListener("click", function () {
            abrirMenu(!raiz.classList.contains("menu-aberto"));
        });
        menu.addEventListener("click", function (e) {
            if (e.target.closest("a")) abrirMenu(false);
        });
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && raiz.classList.contains("menu-aberto")) {
                abrirMenu(false);
                botaoMenu.focus();
            }
        });
        window.matchMedia("(min-width: 981px)").addEventListener("change", function (m) {
            if (m.matches) abrirMenu(false);
        });
        aoMudarIdioma.push(function () { rotularMenu(raiz.classList.contains("menu-aberto")); });
    }

    aplicarIdioma(idiomaAtual());

    /* ========================================================
       Sobre: as palavras acendem conforme a rolagem. Cada palavra
       vira um <span class="palavra">; o selo da empresa conta
       como uma palavra só.
       ======================================================== */
    var palavras = [];

    document.querySelectorAll(".palavras").forEach(function (p) {
        var lista = [];
        Array.prototype.slice.call(p.childNodes).forEach(function (no) {
            if (no.nodeType === 3) {
                var partes = no.textContent.split(/(\s+)/);
                var frag = document.createDocumentFragment();
                partes.forEach(function (parte) {
                    if (!parte) return;
                    if (/^\s+$/.test(parte)) {
                        frag.appendChild(document.createTextNode(parte));
                    } else {
                        var span = document.createElement("span");
                        span.className = "palavra";
                        span.textContent = parte;
                        frag.appendChild(span);
                        lista.push(span);
                    }
                });
                p.replaceChild(frag, no);
            } else if (no.nodeType === 1) {
                no.classList.add("palavra");
                lista.push(no);
            }
        });
        palavras.push({ p: p, lista: lista, acesas: -1 });
    });

    var secaoSobre = document.getElementById("sobre");

    function atualizarPalavras(alturaTela) {
        if (!secaoSobre || !palavras.length) return;
        var r = secaoSobre.getBoundingClientRect();
        var progresso = limitar((alturaTela * 0.15 - r.top) / (r.height - alturaTela * 0.85), 0, 1);
        palavras.forEach(function (grupo) {
            var quantas = Math.round(progresso * grupo.lista.length);
            if (quantas === grupo.acesas) return;
            grupo.lista.forEach(function (span, i) { span.classList.toggle("acesa", i < quantas); });
            grupo.acesas = quantas;
        });
    }

    /* ========================================================
       O que eu faço: um item aberto por vez
       ======================================================== */
    var itensSanfona = document.querySelectorAll(".sanfona-item");

    itensSanfona.forEach(function (item) {
        var botao = item.querySelector(".sanfona-botao");
        if (!botao) return;
        botao.addEventListener("click", function () {
            var abrir = !item.classList.contains("aberto");
            itensSanfona.forEach(function (outro) {
                var aberto = outro === item ? abrir : false;
                outro.classList.toggle("aberto", aberto);
                var b = outro.querySelector(".sanfona-botao");
                if (b) b.setAttribute("aria-expanded", String(aberto));
            });
        });
    });

    /* ========================================================
       Carreira: acende o item do meio da tela e o ponto desce
       pela linha dele
       ======================================================== */
    var marcos = Array.prototype.slice.call(document.querySelectorAll(".marco"));

    function atualizarCarreira(alturaTela) {
        if (!marcos.length) return;
        var meio = alturaTela * 0.55;
        var ativo = 0;
        marcos.forEach(function (m, i) {
            if (m.getBoundingClientRect().top < meio) ativo = i;
        });
        marcos.forEach(function (m, i) {
            m.classList.toggle("ativo", i === ativo);
        });
        var r = marcos[ativo].getBoundingClientRect();
        var linha = marcos[ativo].querySelector(".marco-linha");
        if (linha) linha.style.setProperty("--ponto", limitar((meio - r.top) / r.height, 0, 1).toFixed(3));
    }

    /* ========================================================
       Projetos: no computador (tela larga e alta) a página rola
       e a faixa anda para o lado; no celular é um carrossel de
       arrastar. A barra e a empresa ativa seguem os dois.
       ======================================================== */
    var secaoProjetos = document.getElementById("projetos");
    var janela = document.querySelector(".trilha-janela");
    var trilha = document.querySelector(".trilha");
    var barra = document.querySelector(".projetos-barra");
    var setas = document.querySelectorAll(".projetos-seta");
    var chips = document.querySelectorAll(".projetos-grupos a");
    var telaDeFixar = window.matchMedia("(min-width: 900px) and (min-height: 680px)");
    var fixar = false;
    var distancia = 0;
    var atualProjeto = -1;

    function medirProjetos() {
        if (!secaoProjetos || !janela || !trilha) return;
        fixar = telaDeFixar.matches;
        raiz.classList.toggle("fixar-projetos", fixar);

        if (fixar) {
            var estilo = getComputedStyle(janela);
            var util = janela.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
            distancia = Math.max(0, trilha.scrollWidth - util);
            secaoProjetos.style.height = (window.innerHeight + distancia) + "px";
            janela.scrollLeft = 0;
        } else {
            distancia = 0;
            secaoProjetos.style.height = "";
            trilha.style.transform = "";
        }
        atualizarProjetos();
    }

    function progressoProjetos() {
        if (fixar) {
            if (!distancia) return 0;
            return limitar(-secaoProjetos.getBoundingClientRect().top / distancia, 0, 1);
        }
        var max = janela.scrollWidth - janela.clientWidth;
        return max > 0 ? limitar(janela.scrollLeft / max, 0, 1) : 0;
    }

    function atualizarProjetos() {
        if (!secaoProjetos || !janela || !trilha) return;
        var p = progressoProjetos();

        if (fixar) trilha.style.transform = "translate3d(" + (-p * distancia).toFixed(1) + "px,0,0)";
        if (barra) barra.style.setProperty("--p", p.toFixed(4));

        /* Projeto atual: o que está sob um ponto que anda da borda
           esquerda (início) até a direita (fim) da faixa visível */
        var caixa = janela.getBoundingClientRect();
        var estilo = getComputedStyle(janela);
        var esq = caixa.left + parseFloat(estilo.paddingLeft);
        var dir = caixa.right - parseFloat(estilo.paddingRight);
        var ponto = esq + p * (dir - esq);
        var melhor = 0;
        var menor = Infinity;
        projetos.forEach(function (cartao, i) {
            var r = cartao.getBoundingClientRect();
            var d = ponto < r.left ? r.left - ponto : (ponto > r.right ? ponto - r.right : 0);
            if (d < menor - 0.5) { menor = d; melhor = i; }
        });

        if (melhor !== atualProjeto) {
            atualProjeto = melhor;
            var grupo = projetos[melhor] && projetos[melhor].dataset.grupo;
            chips.forEach(function (chip) {
                var ativo = chip.dataset.grupo === grupo;
                chip.classList.toggle("ativo", ativo);
                if (ativo) chip.setAttribute("aria-current", "true");
                else chip.removeAttribute("aria-current");
            });
        }

        if (setas.length === 2) {
            setas[0].disabled = p <= 0.002;
            setas[1].disabled = p >= 0.998;
        }
    }

    /* Leva a faixa até um ponto (em px a partir do início dela) */
    function irParaX(x, suave) {
        var comportamento = suave && !reduzirMovimento() ? "smooth" : "auto";
        if (fixar) {
            var topo = secaoProjetos.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({ top: topo + limitar(x, 0, distancia), behavior: comportamento });
        } else {
            janela.scrollTo({ left: x, behavior: comportamento });
        }
    }

    function posicaoNaTrilha(el) {
        return el.getBoundingClientRect().left - trilha.getBoundingClientRect().left;
    }

    if (secaoProjetos && janela && trilha) {
        setas.forEach(function (seta) {
            seta.addEventListener("click", function () {
                var passo = (projetos[0] ? projetos[0].offsetWidth : 400) + parseFloat(getComputedStyle(trilha).columnGap || 20);
                var atual = fixar ? progressoProjetos() * distancia : janela.scrollLeft;
                irParaX(atual + passo * Number(seta.dataset.passo), true);
            });
        });

        chips.forEach(function (chip) {
            chip.addEventListener("click", function (e) {
                var alvo = document.getElementById(chip.dataset.grupo);
                if (!alvo) return;
                e.preventDefault();
                if (fixar) {
                    irParaX(posicaoNaTrilha(alvo), true);
                } else {
                    var topoSecao = secaoProjetos.getBoundingClientRect().top + window.scrollY;
                    if (Math.abs(secaoProjetos.getBoundingClientRect().top) > window.innerHeight * 0.5) {
                        window.scrollTo({ top: topoSecao, behavior: reduzirMovimento() ? "auto" : "smooth" });
                    }
                    irParaX(posicaoNaTrilha(alvo), true);
                }
            });
        });

        /* Teclado: com a faixa presa, o navegador tentaria rolar a
           janela (overflow: hidden) até o item focado. Em vez disso
           a página rola até a posição em que o cartão aparece. */
        janela.addEventListener("focusin", function (e) {
            if (!fixar) return;
            janela.scrollLeft = 0;
            var cartao = e.target.closest(".projeto, .grupo");
            if (!cartao) return;
            var r = cartao.getBoundingClientRect();
            var caixa = janela.getBoundingClientRect();
            if (r.left < caixa.left || r.right > caixa.right) {
                irParaX(posicaoNaTrilha(cartao) - 24, false);
            }
        });

        janela.addEventListener("scroll", function () {
            if (fixar) { janela.scrollLeft = 0; return; }
            atualizarProjetos();
        }, { passive: true });

        telaDeFixar.addEventListener("change", medirProjetos);
        if ("ResizeObserver" in window) new ResizeObserver(medirProjetos).observe(trilha);
        window.addEventListener("load", medirProjetos);
        medirProjetos();
    }

    /* ========================================================
       Detalhes do projeto: o play do cartão (ou um clique na
       capa) abre a janela com o vídeo grande e o texto todo.
       O cartão mostra só a capa (capas/<nome>.webp, um quadro do
       vídeo); o vídeo só é baixado quando a janela abre. Assim
       nenhum cartão fica preto esperando vídeo, e os 15 vídeos não
       disputam a internet da pessoa. Enquanto o vídeo carrega,
       aparece o primeiro quadro dele (capas/<nome>-inicio.webp).
       ======================================================== */
    var dialogo = document.getElementById("dialogo-projeto");

    if (dialogo && typeof dialogo.showModal === "function") {
        var videoGrande = dialogo.querySelector("video");
        var corpoDialogo = dialogo.querySelector(".dialogo-corpo");
        var midiaDialogo = dialogo.querySelector(".dialogo-midia");

        function tocarGrande() {
            var tentativa = videoGrande.play();
            if (tentativa && tentativa.catch) tentativa.catch(function () { /* fica nos controles */ });
        }

        /* Falhou (rede caiu, servidor demorou): tenta de novo duas
           vezes antes de desistir; o pôster continua na tela */
        if (videoGrande) {
            videoGrande.addEventListener("error", function () {
                var src = videoGrande.getAttribute("src");
                var feitas = Number(videoGrande.dataset.tentativas || 0);
                if (!src || feitas >= 2) return;
                videoGrande.dataset.tentativas = String(feitas + 1);
                setTimeout(function () {
                    if (videoGrande.getAttribute("src") !== src) return;
                    videoGrande.load();
                    tocarGrande();
                }, 900 * (feitas + 1));
            });
            /* Carregando: um aro gira sobre o pôster */
            ["waiting", "loadstart"].forEach(function (ev) {
                videoGrande.addEventListener(ev, function () {
                    if (videoGrande.getAttribute("src")) midiaDialogo.classList.add("carregando");
                });
            });
            ["playing", "canplay", "error", "emptied"].forEach(function (ev) {
                videoGrande.addEventListener(ev, function () { midiaDialogo.classList.remove("carregando"); });
            });
        }

        function abrirProjeto(cartao) {
            var capa = cartao.querySelector(".projeto-capa");
            var corpo = cartao.querySelector(".projeto-corpo");
            if (!corpo) return;

            var copia = corpo.cloneNode(true);
            copia.querySelectorAll("[id]").forEach(function (el) { el.removeAttribute("id"); });
            copia.querySelectorAll("[hidden]").forEach(function (el) { el.hidden = false; });
            var titulo = copia.querySelector("h4");
            if (titulo) titulo.id = "dialogo-titulo";
            corpoDialogo.innerHTML = "";
            while (copia.firstChild) corpoDialogo.appendChild(copia.firstChild);
            corpoDialogo.scrollTop = 0;

            if (capa && videoGrande && capa.dataset.video) {
                /* São demonstrações sem som: mudo e inline deixam o
                   Safari do iPhone tocar sozinho */
                videoGrande.muted = true;
                videoGrande.defaultMuted = true;
                videoGrande.playsInline = true;
                videoGrande.loop = true;
                videoGrande.dataset.tentativas = "0";
                videoGrande.poster = capa.dataset.inicio || capa.currentSrc || capa.src;
                videoGrande.src = capa.dataset.video;
                videoGrande.setAttribute("aria-label", capa.alt || "");
                tocarGrande();
            }

            raiz.classList.add("dialogo-aberto");
            dialogo.showModal();
        }

        projetos.forEach(function (cartao) {
            var botao = cartao.querySelector(".projeto-abrir");
            var midia = cartao.querySelector(".projeto-midia");
            if (botao) {
                botao.addEventListener("click", function (e) {
                    e.stopPropagation();
                    abrirProjeto(cartao);
                });
            }
            if (midia) midia.addEventListener("click", function () { abrirProjeto(cartao); });
        });

        dialogo.querySelector(".dialogo-fechar").addEventListener("click", function () { dialogo.close(); });

        /* Clique no fundo escuro (fora da caixa) fecha */
        dialogo.addEventListener("click", function (e) {
            if (e.target === dialogo) dialogo.close();
        });

        dialogo.addEventListener("close", function () {
            raiz.classList.remove("dialogo-aberto");
            if (videoGrande) {
                videoGrande.pause();
                videoGrande.removeAttribute("src");
                videoGrande.removeAttribute("poster");
                videoGrande.load();
            }
        });
    }

    /* ========================================================
       Menu: marca a seção em que a pessoa está
       ======================================================== */
    var linksMenu = document.querySelectorAll(".menu a[data-secao]");
    var mapaSecoes = [
        ["sobre", "sobre"],
        ["o-que-eu-faco", "o-que-eu-faco"],
        ["carreira", "o-que-eu-faco"],
        ["projetos", "projetos"],
        ["processo", "projetos"],
        ["tecnologias", "projetos"],
        ["contato", "contato"]
    ].map(function (par) {
        return { el: document.getElementById(par[0]), link: par[1] };
    }).filter(function (s) { return s.el; });
    var secaoAtiva = null;

    function atualizarMenu(alturaTela) {
        var atual = null;
        mapaSecoes.forEach(function (s) {
            if (s.el.getBoundingClientRect().top < alturaTela * 0.45) atual = s.link;
        });
        /* No fim da página o Contato pode não chegar no meio da tela */
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) atual = "contato";
        if (atual === secaoAtiva) return;
        secaoAtiva = atual;
        linksMenu.forEach(function (link) {
            var ativo = link.dataset.secao === atual;
            link.classList.toggle("ativo", ativo);
            if (ativo) link.setAttribute("aria-current", "true");
            else link.removeAttribute("aria-current");
        });
    }

    /* ========================================================
       Rolagem: tudo que depende dela, uma vez por quadro
       ======================================================== */
    var topo = document.querySelector(".topo");
    var agendado = false;

    function aoRolar() {
        agendado = false;
        var alturaTela = window.innerHeight;
        if (topo) topo.classList.toggle("rolou", window.scrollY > 12);
        atualizarPalavras(alturaTela);
        atualizarCarreira(alturaTela);
        if (fixar) atualizarProjetos();
        atualizarMenu(alturaTela);
    }

    function agendar() {
        if (agendado) return;
        agendado = true;
        requestAnimationFrame(aoRolar);
    }

    window.addEventListener("scroll", agendar, { passive: true });
    window.addEventListener("resize", function () {
        if (fixar && secaoProjetos) medirProjetos();
        agendar();
    });
    aoRolar();

    /* ========================================================
       Carrossel de logos: anda sozinho, e a barra de rolagem
       (ou o dedo, no celular) deixa a pessoa avançar ou voltar
       mais rápido. Para o loop não ter fim há três cópias da
       faixa, e a posição fica sempre na cópia do meio: passou
       dela, volta uma cópia inteira, o que não se vê porque o
       conteúdo se repete igualzinho.
       ======================================================== */
    var carrossel = document.querySelector(".logos");

    if (carrossel && !reduzirMovimento()) {
        var faixa = carrossel.querySelector(".logos-faixa");
        var terceira = faixa.cloneNode(true);
        terceira.setAttribute("aria-hidden", "true");
        terceira.querySelectorAll("img").forEach(function (img) { img.alt = ""; });
        carrossel.appendChild(terceira);

        var VELOCIDADE = 0.037;            // px por milissegundo, ~37px/s
        var largura = faixa.offsetWidth;   // uma cópia, já com o vão do fim
        var pos = largura;
        var definido = -1;                 // último scrollLeft posto pelo script
        var mexeuEm = -Infinity;           // última rolagem feita pela pessoa
        var mouseSobre = false;
        var segurando = false;
        var visivel = true;
        var rodando = false;
        var anterior = 0;

        carrossel.scrollLeft = pos;
        definido = carrossel.scrollLeft;

        /* Rolagem que não veio do script foi a pessoa (barra, trackpad,
           dedo ou setas do teclado): o carrossel continua de onde ela parar. */
        carrossel.addEventListener("scroll", function () {
            if (Math.abs(carrossel.scrollLeft - definido) > 1) {
                mexeuEm = performance.now();
                pos = carrossel.scrollLeft;
            }
        }, { passive: true });

        carrossel.addEventListener("mouseenter", function () { mouseSobre = true; });
        carrossel.addEventListener("mouseleave", function () { mouseSobre = false; });
        carrossel.addEventListener("pointerdown", function () { segurando = true; });
        window.addEventListener("pointerup", function () { segurando = false; });
        window.addEventListener("pointercancel", function () { segurando = false; });
        window.addEventListener("resize", function () { largura = faixa.offsetWidth; });

        function quadro(agora) {
            if (!visivel) { rodando = false; return; }
            var dt = Math.min(agora - anterior, 50);
            anterior = agora;

            /* Parado enquanto a pessoa mexe, até 1,5s depois de soltar,
               e com o mouse em cima (para dar tempo de ler ou pegar a barra) */
            if (segurando || mouseSobre || agora - mexeuEm < 1500) {
                pos = carrossel.scrollLeft;
            } else {
                pos += VELOCIDADE * dt;
            }

            /* Só reposiciona com a pessoa parada: no meio de um arraste
               da barra, mexer no scroll faria ela pular sob o cursor. */
            if (!segurando && agora - mexeuEm > 300) {
                if (pos >= largura * 2) pos -= largura;
                else if (pos < largura) pos += largura;
            }

            if (Math.abs(carrossel.scrollLeft - pos) > 0.5) {
                carrossel.scrollLeft = pos;
                definido = carrossel.scrollLeft;
            }
            requestAnimationFrame(quadro);
        }

        function iniciar() {
            if (rodando) return;
            rodando = true;
            requestAnimationFrame(function (t) { anterior = t; quadro(t); });
        }

        /* Fora da tela o carrossel para e não gasta bateria */
        if ("IntersectionObserver" in window) {
            new IntersectionObserver(function (entries) {
                visivel = entries[0].isIntersecting;
                if (visivel) iniciar();
            }).observe(carrossel);
        } else {
            iniciar();
        }
    }

    /* ========================================================
       Elementos surgem conforme entram na tela
       ======================================================== */
    var reveals = document.querySelectorAll(".reveal");

    if (reduzirMovimento() || !("IntersectionObserver" in window)) {
        reveals.forEach(function (el) { el.classList.add("visivel"); });
    } else {
        /* threshold 0: no celular alguns blocos são altos, e esperar uma
           fração deles entrar deixava um buraco vazio na tela. */
        var revelador = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("visivel");
                revelador.unobserve(entry.target);
            });
        }, { threshold: 0, rootMargin: "0px 0px -40px 0px" });

        reveals.forEach(function (el) { revelador.observe(el); });
    }

    /* ========================================================
       Capas dos cartões: a imagem é leve, mas se ainda assim não
       carregar (rede ruim), tenta de novo uma vez; o fundo do
       cartão segura a aparência enquanto isso
       ======================================================== */
    var capas = document.querySelectorAll(".projeto-capa");

    capas.forEach(function (capa) {
        capa.addEventListener("error", function () {
            if (capa.dataset.tentou) return;
            capa.dataset.tentou = "1";
            setTimeout(function () { capa.src = capa.getAttribute("src"); }, 1200);
        });
    });

    /* As capas são "lazy" para não pesar na abertura do site, mas
       na faixa que anda para o lado o navegador só as veria em cima
       da hora. Quando a seção de projetos chega perto, todas são
       pedidas de uma vez (são ~560 KB no total). */
    function carregarCapas() {
        capas.forEach(function (capa) { capa.loading = "eager"; });
    }
    if (secaoProjetos && "IntersectionObserver" in window) {
        var vigiaCapas = new IntersectionObserver(function (entradas) {
            if (!entradas[0].isIntersecting) return;
            vigiaCapas.disconnect();
            carregarCapas();
        }, { rootMargin: "150% 0px" });
        vigiaCapas.observe(secaoProjetos);
    } else {
        carregarCapas();
    }
})();

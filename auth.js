// Voz Limpa · Web Rádio Avivamento — acesso só para locutores.
// Usa o mesmo projeto Firebase da Dinamus, mas uma lista separada: a coleção "locutores".
// Locutor NÃO entra na área da Dinamus (não está em "autorizados"); o Diogo (admin) entra nos dois.
// A chave abaixo é pública por natureza: quem protege os dados são as regras do Firestore.
(function () {
  var CFG = {
    apiKey: "AIzaSyC_qyLd__2kd5s-f_U3DiSF9z_CzM29eOY",
    authDomain: "dinamus-sistema.firebaseapp.com",
    projectId: "dinamus-sistema",
    storageBucket: "dinamus-sistema.firebasestorage.app",
    messagingSenderId: "395113470344",
    appId: "1:395113470344:web:9190ce089c2b0f00d0c23d"
  };
  var V = "10.12.2";

  function carrega(src) {
    return new Promise(function (ok, no) {
      var s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = no;
      document.head.appendChild(s);
    });
  }

  var pronto = carrega("https://www.gstatic.com/firebasejs/" + V + "/firebase-app-compat.js")
    .then(function () {
      return Promise.all([
        carrega("https://www.gstatic.com/firebasejs/" + V + "/firebase-auth-compat.js"),
        carrega("https://www.gstatic.com/firebasejs/" + V + "/firebase-firestore-compat.js")
      ]);
    })
    .then(function () {
      if (!firebase.apps.length) firebase.initializeApp(CFG);
      return firebase;
    });

  function ler(caminho) {
    return firebase.firestore().doc(caminho).get()
      .then(function (s) { return s.exists ? (s.data() || {}) : null; })
      .catch(function () { return null; });
  }

  // Devolve o perfil: {nome, papel:'admin'|'locutor'} ou null se não tiver acesso.
  function perfilDe(user) {
    var email = (user.email || "").toLowerCase();
    return Promise.all([ler("locutores/" + email), ler("autorizados/" + email)]).then(function (r) {
      var loc = r[0], dn = r[1];
      if (dn && dn.papel === "admin") return { nome: dn.nome || (loc && loc.nome) || "", papel: "admin" };
      if (loc && loc.ativo !== false) return { nome: loc.nome || "", papel: "locutor" };
      return null;
    });
  }

  // ---------- Tela de login (aparece por cima da página) ----------
  var CSS = "body.vl-trava>*:not(#vl-login){display:none!important}" +
    "#vl-login{min-height:100vh;display:grid;place-items:center;padding:24px;background:#f4f5f7;color:#3c3c3c;font:16px/1.5 Manrope,system-ui,sans-serif;border-top:56px solid #177ee5}" +
    "#vl-login form{width:min(380px,100%);background:#fff;border:1px solid #e3e5e8;border-radius:12px;padding:26px 22px;box-shadow:0 6px 24px rgba(30,36,88,.08)}" +
    "#vl-login .vl-marca{display:flex;align-items:center;gap:10px;font-weight:800;color:#1e2458;margin-bottom:6px}" +
    "#vl-login h1{font-weight:800;font-size:28px;line-height:1.1;margin:10px 0 6px;color:#1e2458}" +
    "#vl-login p{color:#757575;margin:0 0 18px;font-size:15px}" +
    "#vl-login label{display:block;font-size:14px;font-weight:700;color:#1e2458;margin:12px 0 6px}" +
    "#vl-login input{width:100%;min-height:46px;border-radius:8px;border:1px solid #cfd5dc;background:#fff;color:#3c3c3c;padding:0 14px;font:inherit}" +
    "#vl-login button{width:100%;min-height:46px;border-radius:8px;border:0;font:inherit;font-weight:700;cursor:pointer;margin-top:18px;background:#177ee5;color:#fff}" +
    "#vl-login .vl-link{background:none;color:#177ee5;margin-top:8px;font-weight:400}" +
    "#vl-login .vl-msg{min-height:22px;margin-top:12px;font-size:14px;color:#d93025}" +
    "#vl-login .vl-msg.ok{color:#13937c}" +
    "#vl-login input:focus-visible,#vl-login button:focus-visible{outline:3px solid #177ee5;outline-offset:2px}";

  function telaLogin(aviso) {
    var box = document.getElementById("vl-login");
    if (!box) {
      var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
      box = document.createElement("div"); box.id = "vl-login";
      box.innerHTML =
        '<form novalidate>' +
        '<div class="vl-marca"><svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#177ee5"/><path d="M6 14h2M10 10v8M14 6v16M18 10v8M22 13v2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>Voz Limpa · Web Rádio Avivamento</div>' +
        '<h1>Acesso dos locutores</h1>' +
        '<p>Entre com o e-mail e a senha cadastrados pela rádio.</p>' +
        '<label for="vl-email">E-mail</label><input id="vl-email" type="email" autocomplete="username" required>' +
        '<label for="vl-senha">Senha</label><input id="vl-senha" type="password" autocomplete="current-password" required>' +
        '<button type="submit" id="vl-entrar">Entrar</button>' +
        '<button type="button" class="vl-link" id="vl-esqueci">Esqueci minha senha / primeiro acesso</button>' +
        '<div class="vl-msg" role="status" id="vl-msg"></div>' +
        '</form>';
      document.body.appendChild(box);
      var msg = function (t, ok) { var m = document.getElementById("vl-msg"); m.textContent = t || ""; m.className = "vl-msg" + (ok ? " ok" : ""); };
      box.querySelector("form").addEventListener("submit", function (e) {
        e.preventDefault();
        var b = document.getElementById("vl-entrar"); b.disabled = true; msg("");
        pronto.then(function () {
          return firebase.auth().signInWithEmailAndPassword(document.getElementById("vl-email").value.trim(), document.getElementById("vl-senha").value);
        }).catch(function (err) {
          var c = (err && err.code) || "";
          msg(/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? "E-mail ou senha incorretos." :
              /too-many-requests/.test(c) ? "Muitas tentativas. Aguarde alguns minutos." : "Não foi possível entrar. Verifique a internet.");
        }).then(function () { b.disabled = false; });
      });
      document.getElementById("vl-esqueci").addEventListener("click", function () {
        var em = document.getElementById("vl-email").value.trim();
        if (!em) { msg("Digite seu e-mail acima e toque de novo aqui."); return; }
        pronto.then(function () { return firebase.auth().sendPasswordResetEmail(em); })
          .then(function () { msg("Se este e-mail for de um locutor, chegará um link para criar a senha.", true); })
          .catch(function () { msg("Não foi possível enviar agora. Tente de novo."); });
      });
    }
    document.body.classList.add("vl-trava");
    box.style.display = "";
    var m = document.getElementById("vl-msg");
    if (aviso) { m.textContent = aviso; m.className = "vl-msg"; }
  }

  function esconderLogin() {
    document.body.classList.remove("vl-trava");
    var box = document.getElementById("vl-login"); if (box) box.style.display = "none";
  }

  // Esconde o conteúdo até confirmar o acesso.
  var guarda = document.createElement("style");
  guarda.textContent = "body{visibility:hidden}";
  document.head.appendChild(guarda);

  window.VL = {
    pronto: pronto,
    perfilDe: perfilDe,
    // Chame nas páginas protegidas. "soAdmin" = só o administrador entra.
    exigirLogin: function (soAdmin) {
      return new Promise(function (ok) {
        var iniciar = function () {
          pronto.then(function () {
            firebase.auth().onAuthStateChanged(function (user) {
              guarda.remove();
              if (!user) { telaLogin(); return; }
              perfilDe(user).then(function (p) {
                if (!p || (soAdmin && p.papel !== "admin")) {
                  firebase.auth().signOut();
                  telaLogin(soAdmin ? "Esta página é só do administrador da rádio." : "Este e-mail não está cadastrado como locutor. Fale com o Diogo.");
                  return;
                }
                esconderLogin();
                ok({ user: user, perfil: p });
              });
            });
          }).catch(function () {
            guarda.remove();
            telaLogin("Não foi possível carregar o login. Verifique a internet.");
          });
        };
        if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
      });
    },
    sair: function () {
      return pronto.then(function () { return firebase.auth().signOut(); });
    }
  };
})();

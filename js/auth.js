// Écrans de connexion : configuration du projet Supabase, connexion, création de compte, mot de passe oublié.
import { $, esc, toast } from './utils.js';
import { saveConfig, testConfig } from './cloud.js';

const ERRORS = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect'],
  [/email not confirmed/i, 'Confirmez d’abord votre adresse e-mail avec le lien reçu'],
  [/already registered|already been registered|user already exists/i, 'Un compte existe déjà avec cet e-mail'],
  [/password should be at least|weak password/i, 'Mot de passe trop court : 8 caractères au moins'],
  [/rate limit|too many/i, 'Trop de tentatives : réessayez dans quelques minutes'],
  [/signups? not allowed|signup is disabled/i, 'La création de comptes est fermée sur ce projet'],
  [/failed to fetch|network|load failed/i, 'Pas de connexion à Internet ou adresse introuvable'],
  [/timed? ?out|abort/i, 'Le serveur ne répond pas'],
  [/same password|different from the old/i, 'Choisissez un mot de passe différent de l’ancien'],
];
export const frError = (e) => {
  const m = e?.message || String(e);
  return (ERRORS.find(([re]) => re.test(m)) || [null, m])[1];
};

function screen(html) {
  const el = document.createElement('div');
  el.className = 'lock auth';
  el.innerHTML = `<div class="card">${html}</div>`;
  document.body.appendChild(el);
  return el;
}
const brand = (title, sub = '') => `<div class="brand-logo" aria-hidden="true">G</div><h2>${title}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}`;
const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = label; };

/** Premier lancement : relier l'application à un projet Supabase, ou continuer sur cet appareil. */
export function setupScreen() {
  return new Promise((resolve) => {
    const el = screen(`${brand('Connecter votre base de données', 'Vos données seront enregistrées dans votre projet Supabase, accessibles depuis tous vos appareils')}
      <form class="auth-form" autocomplete="off">
        <div class="field"><label>URL du projet</label><input name="url" type="url" required placeholder="https://xxxx.supabase.co"></div>
        <div class="field"><label>Clé publique (anon ou publishable)</label><input name="key" required placeholder="eyJhbGciOi… ou sb_publishable_…"></div>
        <p class="hint">Dans Supabase : Project Settings → API. Exécutez d’abord <code>supabase/schema.sql</code> dans l’éditeur SQL (voir le README).</p>
        <button class="btn primary block">Connecter</button>
      </form>
      <button class="btn ghost block" data-local>Continuer sans compte, sur cet appareil</button>`);
    const f = $('form', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button.primary', f);
      busy(btn, true, 'Vérification…');
      try {
        await testConfig(f.url.value, f.key.value);
        saveConfig(f.url.value, f.key.value);
        el.remove();
        resolve('configured');
      } catch (err) {
        toast(`Projet injoignable : ${frError(err)}. Vérifiez l’URL et la clé.`, 'error');
        busy(btn, false, 'Connecter');
      }
    });
    $('[data-local]', el).addEventListener('click', () => {
      localStorage.setItem('gc_local_mode', '1');
      el.remove();
      resolve('local');
    });
  });
}

/** Connexion, création de compte et mot de passe oublié. Résout avec l'utilisateur connecté. */
export function loginScreen(sb, { businessName = 'Gestion Commandes' } = {}) {
  return new Promise((resolve) => {
    const el = screen('');
    const card = $('.card', el);
    const redirect = location.origin + location.pathname;

    const views = {
      login: () => `${brand(esc(businessName), 'Connectez-vous pour retrouver vos commandes')}
        <form class="auth-form" data-mode="login">
          <div class="field"><label>E-mail</label><input name="email" type="email" autocomplete="username" required></div>
          <div class="field"><label>Mot de passe</label><input name="password" type="password" autocomplete="current-password" required></div>
          <button class="btn primary block">Se connecter</button>
        </form>
        <div class="auth-links"><button class="btn ghost sm" data-go="forgot">Mot de passe oublié</button><button class="btn ghost sm" data-go="signup">Créer un compte</button></div>`,
      signup: () => `${brand('Créer un compte', 'Un compte par entreprise : vos données ne sont visibles que par vous')}
        <form class="auth-form" data-mode="signup">
          <div class="field"><label>E-mail</label><input name="email" type="email" autocomplete="username" required></div>
          <div class="field"><label>Mot de passe</label><input name="password" type="password" autocomplete="new-password" minlength="8" required></div>
          <div class="field"><label>Confirmer le mot de passe</label><input name="password2" type="password" autocomplete="new-password" minlength="8" required></div>
          <button class="btn primary block">Créer le compte</button>
        </form>
        <div class="auth-links"><button class="btn ghost sm" data-go="login">J’ai déjà un compte</button></div>`,
      forgot: () => `${brand('Mot de passe oublié', 'Vous recevrez un lien pour en choisir un nouveau')}
        <form class="auth-form" data-mode="forgot">
          <div class="field"><label>E-mail</label><input name="email" type="email" autocomplete="username" required></div>
          <button class="btn primary block">Envoyer le lien</button>
        </form>
        <div class="auth-links"><button class="btn ghost sm" data-go="login">Retour à la connexion</button></div>`,
    };
    const show = (v) => { card.innerHTML = views[v](); card.querySelector('input')?.focus(); };
    show('login');

    card.addEventListener('click', (e) => { const go = e.target.closest('[data-go]'); if (go) show(go.dataset.go); });
    card.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = $('button.primary', f);
      const label = btn.textContent;
      const email = f.email.value.trim();
      busy(btn, true, 'Un instant…');
      try {
        if (f.dataset.mode === 'login') {
          const { data, error } = await sb.auth.signInWithPassword({ email, password: f.password.value });
          if (error) throw error;
          el.remove();
          return resolve(data.user);
        }
        if (f.dataset.mode === 'signup') {
          if (f.password.value !== f.password2.value) throw new Error('Les deux mots de passe sont différents');
          const { data, error } = await sb.auth.signUp({ email, password: f.password.value, options: { emailRedirectTo: redirect } });
          if (error) throw error;
          if (data.session) { el.remove(); return resolve(data.user); }
          card.innerHTML = `${brand('Vérifiez votre boîte mail', `Un lien de confirmation a été envoyé à <strong>${esc(email)}</strong>. Ouvrez-le, puis revenez vous connecter.`)}
            <button class="btn primary block" data-go="login">Se connecter</button>`;
          return;
        }
        if (f.dataset.mode === 'forgot') {
          const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
          if (error) throw error;
          card.innerHTML = `${brand('Lien envoyé', `Si un compte existe pour <strong>${esc(email)}</strong>, un e-mail vient de partir. Le lien ouvre cette application pour choisir un nouveau mot de passe.`)}
            <button class="btn block" data-go="login">Retour à la connexion</button>`;
        }
      } catch (err) {
        toast(frError(err), 'error');
        busy(btn, false, label);
      }
    });
  });
}

/** Après un lien « mot de passe oublié » : choisir le nouveau mot de passe. */
export function newPasswordScreen(sb) {
  return new Promise((resolve) => {
    const el = screen(`${brand('Nouveau mot de passe')}
      <form class="auth-form">
        <div class="field"><label>Nouveau mot de passe</label><input name="password" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field"><label>Confirmer</label><input name="password2" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn primary block">Enregistrer</button>
      </form>`);
    const f = $('form', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (f.password.value !== f.password2.value) return toast('Les deux mots de passe sont différents', 'error');
      const btn = $('button.primary', f);
      busy(btn, true, 'Enregistrement…');
      const { data, error } = await sb.auth.updateUser({ password: f.password.value });
      if (error) { toast(frError(error), 'error'); return busy(btn, false, 'Enregistrer'); }
      toast('Mot de passe modifié', 'success');
      el.remove();
      resolve(data.user);
    });
  });
}

/** Écran d'attente pendant le premier téléchargement. */
export function loadingScreen(text) {
  const el = screen(`${brand(esc(text))}<div class="progress" style="margin-top:16px"><span class="indeterminate"></span></div>`);
  return () => el.remove();
}

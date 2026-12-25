/* ============================================================
   "I'm not a robot" check (Cloudflare Turnstile) on the staff login
   forms: admin.html and quote.html. Each page has <div id="login-check">
   above its login button.

   The box gives a one-time token that is sent along with the password.
   Supabase checks the token (Authentication > Attack Protection holds the
   secret key), so a bot can't skip the box by calling Supabase directly.
   The site key below is public and safe to publish; the secret key is NOT here.
   ============================================================ */
const TURNSTILE_SITE_KEY = '0x4AAAAAAHA7FqO-aw6rVpzA';
const TURNSTILE_JS = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loginCheckId = null;     // widget id once the box is drawn
let loginCheckLoading = null;

// Call when the login form becomes visible. Safe to call again.
function showLoginCheck() {
  if (loginCheckLoading) return loginCheckLoading;
  loginCheckLoading = new Promise(resolve => {
    const s = document.createElement('script');
    s.src = TURNSTILE_JS;
    s.onload = () => {
      loginCheckId = turnstile.render('#login-check', {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        size: 'flexible',
        language: typeof getLang === 'function' ? getLang() : 'th',
      });
      resolve(true);
    };
    // blocked or offline: let staff try again on the next click
    s.onerror = () => { s.remove(); loginCheckLoading = null; resolve(false); };
    document.head.appendChild(s);
  });
  return loginCheckLoading;
}

// The token to send with the password. Waits up to 10 s while the box is still
// checking; undefined when it could not finish.
async function getLoginToken() {
  if (!await showLoginCheck()) return undefined;
  for (let i = 0; i < 40; i++) {
    const token = turnstile.getResponse(loginCheckId);
    if (token) return token;
    await new Promise(r => setTimeout(r, 250));
  }
  return undefined;
}

// Every token works once only: get a new one after each login attempt.
function resetLoginCheck() {
  if (loginCheckId !== null) turnstile.reset(loginCheckId);
}

// true when the login failed because of the robot check, not the password
const isLoginCheckError = error => !!error && (error.code === 'captcha_failed' || /captcha/i.test(error.message || ''));

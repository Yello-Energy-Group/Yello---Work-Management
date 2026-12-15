import {createHash} from 'node:crypto';

const styles=`
  * { box-sizing: border-box }
  body {
    margin: 0; min-height: 100vh; min-height: 100svh; display: grid; grid-template-rows: auto 1fr;
    color: #291d38; background: #f5f4f7; font: 16px/1.5 Bahnschrift, "Segoe UI", Arial, sans-serif;
  }
  header { min-height: 76px; display: flex; align-items: center; padding: 12px clamp(16px, 5vw, 64px); background: #291d38; color: white }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 16px; font-weight: 700; line-height: 1.35 }
  .brand small { display: block; color: #c9bfd3; font-size: 9px; font-weight: 500; letter-spacing: 1.8px; margin-top: 7px }
  .brand-symbol { color: white; font-size: 30px; letter-spacing: -3px }
  .brand-symbol span { color: #6cc5c7 }
  main {
    align-self: center; width: min(calc(100% - 32px), 28rem); margin: clamp(24px, 6vh, 64px) auto;
    padding: clamp(16px, 5vw, 24px); border: 1px solid #e5e1e9; border-top: 4px solid #087b83;
    border-radius: 16px; background: white; box-shadow: 0 12px 32px #291d3810;
  }
  h1 { font-size: clamp(30px, 4vw, 36px); line-height: 1.15; letter-spacing: -1px; margin: 0 0 28px }
  label { display: block; font-size: 11px; font-weight: 650 }
  input, button { width: 100%; min-height: 48px; border-radius: 10px; font: inherit }
  input { margin: 8px 0 20px; padding: 10px 12px; color: inherit; background: white; border: 1px solid #837b8b }
  button { margin-top: 4px; padding: 10px 18px; border: 0; background: #087b83; color: white; font-weight: 650; cursor: pointer }
  button:hover { background: #06666d }
  :focus-visible { outline: 3px solid #087b83; outline-offset: 3px }
`;

export const hostedSignInStyleSource=`'sha256-${createHash('sha256').update(styles).digest('base64')}'`;
export const hostedSignInPage=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Work Management sign-in</title><style>${styles}</style></head><body>
<header><div class="brand"><span class="brand-symbol" aria-hidden="true">W<span>·</span></span><span>Work Management<small>YELLO ENERGY GROUP</small></span></div></header>
<main><h1>Sign in</h1><form method="post" action="/auth/login">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required>
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Sign in</button></form></main></body></html>`;

# Kushner Battle of the Bands 2027

The sign-up and message site for the Kushner Battle of the Bands, Thursday, April 1, 2027. Instagram: [@rkyhs_botb](https://www.instagram.com/rkyhs_botb/).

Bands sign in with Google, submit a request to perform, request changes and message the organizer. The organizer approves bands and sees everything on the Organizer dashboard.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page and its look |
| `app.js` | Everything the page does |
| `firebase-config.js` | Which Firebase project the site uses (public values) |
| `firestore.rules` | Who can see and change what. Paste into Firebase when it changes. |

## One-time setup

1. **Rules:** Firebase console → Firestore Database → Rules. Replace everything with `firestore.rules` and click **Publish**.
2. **Sign-in:** Firebase console → Authentication → Sign-in method → turn on **Google**.
3. **Allow the site's address:** Authentication → Settings → Authorized domains → **Add domain** → `mgreenstein1826.github.io`.
4. **Turn the site on:** GitHub → this repository → Settings → Pages → Source **Deploy from a branch**, branch **main**, folder **/ (root)** → Save.
5. **Make yourself the organizer:** open the site, sign in, click **Organizer setup** at the bottom and follow the steps.

The site lives at https://mgreenstein1826.github.io/kushner-botb/

## Changing the site

Open a Claude Code session with this repository and describe the change. When it's saved to `main`, GitHub Pages updates the site in a minute or two. If `firestore.rules` changes, paste it into Firebase again.

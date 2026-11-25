# UI/UX and feature plan

## Design direction

The product is about **captions**, so the interface borrows from them: subtitle yellow as a highlighter, a dark "screen" that carries live text, and a faint wall of giant fingerspelling letters as the background. Colour and type are tokens, so every screen shares one look.

| Decision | Choice | Why |
|---|---|---|
| Base colours | Cool paper `#F1F3FB`, ink `#12143A`, ultramarine `#2B22C4` for actions | Calm, high contrast, not a default warm-cream look |
| Accent | Subtitle yellow `#FFD93D`, used only as a highlighter and for "live" | Matches how captions look; one accent only |
| Headlines | Bricolage Grotesque (variable) | Expressive without hurting readability |
| Body | Atkinson Hyperlegible Next | Designed by the Braille Institute for low-vision readers |
| Background | Giant faint A–Z letters, fading downward | Specific to the subject; replaces generic gradients |
| Motion | One orchestrated moment: the home-page lecture captioning itself. Elsewhere only responses to a click | Motion with a purpose; fully off with reduced-motion |
| Themes | Light, dark, high contrast (user-selectable, saved) | Accessibility is the product |
| Layout | Rules and whitespace instead of a grid of identical cards | Content leads, chrome follows |

Contrast: every text/background pairing in all three themes passes WCAG AA, and body text passes AAA in light and contrast themes (checked with a script).

## Done in this round

- Design system: tokens, fonts (self-hosted, no external requests), 3 themes with no flash on load, sticky nav, footer, consistent page headers
- Home page rebuilt around the captioning hero; auth screens on the letter-wall background; dashboard with real numbers and quick links
- **Learn signing** page: alphabet guide with a hand drawing for every letter, animated movement lines for J and Z, a "watch a word" fingerspelling player, camera coach (ring fills when the handshape is right), word-spelling challenge, saved progress, everyday signs, tips, links to reference charts
- **Typed questions**: anyone in a class can type a question into the live feed (throttled)
- **Big captions**: one-tap large text for projectors, with full-screen and text-size controls
- **Transcript search and copy** on lecture pages
- Hand skeleton overlay and live "what the model sees" readout on the demo page

## Done in the accounts round

- **Accounts:** registration with email confirmation (Brevo), sign-in, forgot/reset password, change email and password, sign out everywhere, delete account. Sessions are checked against the database, so changing a password or a role takes effect immediately.
- **Class running:** scheduled lectures with reminder emails, waiting room, rename, new join code, remove students, leave class, "while you were away" catch-up.
- **Summaries and key terms** for each lecture, **email me the transcript**, **save for offline reading**, and an installable app (PWA).
- **Translation** of live captions (browser translator or a self-hosted LibreTranslate server).
- **Whole-word signs** the person teaches the app (time-warping matcher), usable in live classes.
- **Animated 3D hands** for all 26 letters, rendered from an open-source hand model.
- **Admin activity log**, rate limiting on sign-in and email endpoints, keyboard shortcuts.

## Next, in rough priority order

1. **Test with real users**, especially Deaf and hard-of-hearing students and screen-reader users. Nothing here replaces that.
2. **Teaching video.** Hand drawings and an animated fingerspelling player are in. Real video of a signer (ideally a Deaf instructor, filmed or licensed with permission) would still teach movement and facial expression better; the Learn page currently links to YouTube searches instead.
3. **Email sign-in and password reset**, then retire the shared dev admin password.
4. **Whole-word sign recognition** (beyond the alphabet). Words like "thank you" need models that read movement over time (for example, ones trained on the WLASL dataset), plus hand, face and body tracking. This is a research-grade problem, and accuracy on a small vocabulary is realistic while a full dictionary is not. A 3D hand viewer driven by pose data (the open-source Sema project has one) could also animate every letter, but it needs WebGL testing in real browsers.
5. **Caption translation** so a class can read in more than one language.
6. **Lecture summaries and key-term lists** generated from the saved transcript.
7. **Scheduled lectures** with reminders, and a student "catch-up" view of what they missed.
8. **PWA / offline reading** of saved transcripts.
9. **Audit log and rate limiting** for the admin panel and API before any public deployment.

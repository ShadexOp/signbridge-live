# ASL letter drawings

The 26 hand drawings in this folder (`a.svg` … `z.svg`, plus `dark/` copies for dark backgrounds) come from the
Wikimedia Commons category "ASL letters" (https://commons.wikimedia.org/wiki/Category:ASL_letters).

- **Author:** WPClipart (wpclipart.com). Original source: wpclipart.com/sign_language/American_ABCs
- **Licence:** public domain (each Commons page is tagged `PD-author|wpclipart.com`, and the metadata inside every
  file points to CC0 1.0). No attribution is required; it is given here as good practice.
- **Changes:** only the line colour. The originals are black; these copies use `#1A75A3` (and `#36A7D9` in `dark/`) so
  they stay readable on light and dark pages. The shapes are unchanged. The J and Z drawings include the movement arrow
  that is part of the original artwork.
- **Where we got the recoloured copies:** the open-source project Sema (https://github.com/lanixiligan/sema, MIT licence),
  whose attribution notes record the checks it made on each file. We scanned the files for scripts and external
  references (none) and checked every handshape against the standard manual alphabet.

The animated yellow movement lines for J and Z, and everything else in this app, are original to this project.

## Animated 3D hand GIFs (`gif/a.gif` … `gif/z.gif`)

Rendered for this project from the open-source Sema 3D hand rig and its per-letter poses
(https://github.com/lanixiligan/sema, MIT licence), which builds on the WebXR Input Profiles generic hand model (MIT).
Static letters sway about 29 degrees so the shape can be seen from several angles; J and Z play their movement.
`tools/asl-gifs/` contains the scripts that produced them, so they can be regenerated.

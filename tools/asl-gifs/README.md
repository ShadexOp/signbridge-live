# Regenerating the animated 3D hand GIFs

The 26 GIFs in `public/asl/gif/` were rendered from an open-source posable 3D hand
([Sema](https://github.com/lanixiligan/sema), MIT licence) using a headless Chrome. You only need this folder if you
want to change them (a different look, speed, or size). The app itself never runs it.

```bash
WORK=/tmp/asl-gifs bash tools/asl-gifs/setup.sh              # clones Sema, builds the render page, installs a headless Chrome from npm
cd /tmp/asl-gifs
WORK=/tmp/asl-gifs node gen.mjs A,B,C,D,E,F,G,H,I,J,K,L,M     # renders frames; re-run to resume if it stops
WORK=/tmp/asl-gifs node gen.mjs N,O,P,Q,R,S,T,U,V,W,X,Y,Z
WORK=/tmp/asl-gifs python3 mkgif.py                           # crops and writes /tmp/asl-gifs/gifs/a.gif ... z.gif (needs ffmpeg and Pillow)
cp /tmp/asl-gifs/gifs/*.gif public/asl/gif/
```

Static letters sway about 29 degrees so the shape is visible from several angles. J and Z play their real movement.
Rendering uses a virtual clock, so every frame is exact even on a slow computer with no graphics card.
